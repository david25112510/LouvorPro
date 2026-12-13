"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { PulseMode } from "@/lib/types";

interface UseBeatOptions {
  mode: PulseMode;
  bpm: number;
  sensitivity: number;
  onPulse: (strength: number) => void;
}

/**
 * Fonte da batida que faz o fundo pulsar.
 *
 * - "demo": pulsa no BPM escolhido, com acento no tempo 1 (para testar
 *   sem microfone).
 * - "mic": ouve o microfone/entrada da mesa via Web Audio API e detecta
 *   a energia grave (~40–150 Hz, faixa do bumbo) acima de uma linha de
 *   base móvel.
 */
export function useBeat({ mode, bpm, sensitivity, onPulse }: UseBeatOptions) {
  const [micError, setMicError] = useState<string | null>(null);
  const [micReady, setMicReady] = useState(false);
  // Nível de áudio 0–1 para o indicador do operador (Fase 4), atualizado
  // com throttle para não re-renderizar a cada frame.
  const [audioLevel, setAudioLevel] = useState(0);
  const micActive = mode === "mic" && micReady;
  const pulseRef = useRef(onPulse);
  const sensitivityRef = useRef(sensitivity);
  useEffect(() => {
    pulseRef.current = onPulse;
    sensitivityRef.current = sensitivity;
  }, [onPulse, sensitivity]);

  // Batida demo
  useEffect(() => {
    if (mode !== "demo") return;
    let beat = 0;
    let decay = 0;
    const tick = () => {
      const strength = beat % 4 === 0 ? 1 : 0.55;
      pulseRef.current(strength);
      setAudioLevel(strength);
      window.clearTimeout(decay);
      decay = window.setTimeout(() => setAudioLevel(0.12), 160);
      beat += 1;
    };
    tick();
    const timer = window.setInterval(tick, 60000 / Math.max(30, bpm));
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(decay);
      setAudioLevel(0);
    };
  }, [mode, bpm]);

  // Microfone
  useEffect(() => {
    if (mode !== "mic") return;
    let stream: MediaStream | null = null;
    let context: AudioContext | null = null;
    let frame = 0;
    let cancelled = false;

    async function start() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
          },
        });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        context = new AudioContext();
        const source = context.createMediaStreamSource(stream);
        const analyser = context.createAnalyser();
        analyser.fftSize = 1024;
        source.connect(analyser);
        const data = new Uint8Array(analyser.frequencyBinCount);
        let baseline = 0;
        let lastHit = 0;
        let lastLevelAt = 0;
        setMicError(null);
        setMicReady(true);

        const listen = () => {
          if (cancelled || !context) return;
          analyser.getByteFrequencyData(data);
          const binHz = context.sampleRate / analyser.fftSize;
          const from = Math.max(1, Math.floor(40 / binHz));
          const to = Math.min(data.length - 1, Math.ceil(150 / binHz));
          let sum = 0;
          for (let i = from; i <= to; i += 1) sum += data[i];
          const energy = sum / Math.max(1, to - from + 1) / 255;
          baseline = baseline * 0.96 + energy * 0.04;
          const now = performance.now();
          if (now - lastLevelAt > 120) {
            lastLevelAt = now;
            setAudioLevel(Math.min(1, energy * 1.6));
          }
          const threshold = (baseline * 1.45 + 0.06) / Math.max(0.2, sensitivityRef.current);
          if (energy > threshold && now - lastHit > 180) {
            pulseRef.current(Math.min(1, energy * 1.6));
            lastHit = now;
          }
          frame = window.requestAnimationFrame(listen);
        };
        listen();
      } catch {
        if (!cancelled) {
          setMicReady(false);
          setMicError(
            "Não consegui acessar o microfone. Verifique a permissão do navegador e tente de novo.",
          );
        }
      }
    }

    void start();
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(frame);
      stream?.getTracks().forEach((track) => track.stop());
      void context?.close().catch(() => undefined);
      setMicReady(false);
      setAudioLevel(0);
    };
  }, [mode]);

  const clearMicError = useCallback(() => setMicError(null), []);

  return { micError, micActive, clearMicError, audioLevel };
}
