"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  BeatDetector,
  bandLevelsFromSpectrum,
  detectorConfigFromSettings,
  type BandLevels,
} from "@/lib/beat-detector";
import type {
  AudioSettings,
  PulseMode,
  TempoInfo,
} from "@/lib/types";

export interface AudioDeviceOption {
  deviceId: string;
  label: string;
}

export interface BeatPulse {
  strength: number;
  tempo: TempoInfo;
}

interface UseBeatOptions {
  mode: PulseMode;
  /** BPM de referência já resolvido (música ou manual). */
  bpm: number;
  sensitivity: number;
  /** Configuração da Fase 9 (dispositivo, ganho, limiar, compasso). */
  audio: AudioSettings;
  /** Compasso da música atual manda sobre o configurado. */
  beatsPerBar: number;
  onPulse: (pulse: BeatPulse) => void;
}

export interface BeatState {
  micError: string | null;
  micActive: boolean;
  clearMicError: () => void;
  /** Nível geral 0–1 para o medidor do operador. */
  audioLevel: number;
  bands: BandLevels;
  /** Linha de base do ambiente e limiar atual (calibração). */
  baseline: number;
  threshold: number;
  dominance: number;
  beatCount: number;
  estimatedBpm: number | null;
  confidence: number;
  tempo: TempoInfo | null;
  devices: AudioDeviceOption[];
  devicesSupported: boolean;
  refreshDevices: () => void;
  /** Picos de grave recentes para a calibração assistida. */
  recentPeaks: number[];
  clearPeaks: () => void;
}

const EMPTY_BANDS: BandLevels = { bass: 0, mid: 0, high: 0 };

function micErrorMessage(error: unknown, inputKind: "mic" | "line"): string {
  const source = inputKind === "line" ? "a entrada de linha da mesa" : "o microfone";
  const name =
    error && typeof error === "object" && "name" in error
      ? String((error as { name: unknown }).name)
      : "";
  switch (name) {
    case "NotAllowedError":
    case "SecurityError":
      return `Permissão negada para ${source}. Libere o acesso no navegador (ícone de cadeado/microfone na barra de endereço) e tente de novo — sem áudio, a projeção continua normalmente.`;
    case "NotFoundError":
    case "DevicesNotFoundError":
      return `Nenhum dispositivo de entrada encontrado para ${source}. Confira o cabo/interface e tente de novo.`;
    case "NotReadableError":
    case "TrackStartError":
      return `Não consegui abrir ${source} — outro programa pode estar usando o dispositivo. Feche-o e tente de novo.`;
    case "OverconstrainedError":
      return `O dispositivo escolhido não está disponível; usando a entrada padrão do navegador.`;
    default:
      return `Não consegui acessar ${source}. Verifique a permissão do navegador e tente de novo — sem áudio, a projeção continua normalmente.`;
  }
}

/**
 * Fonte da batida que faz o fundo pulsar (Fase 9).
 *
 * - "demo": metrônomo interno no BPM de referência (da música ou
 *   manual), com acento no tempo 1 — para testar sem microfone.
 * - "mic": microfone ou entrada de linha/mesa via Web Audio API. A
 *   decisão é do detector puro (lib/beat-detector.ts): faixas,
 *   limiar adaptativo, dominância de graves, BPM com confiança.
 *   Aqui só captura: AnalyserNode com buffer reutilizado (sem
 *   alocação por frame), seleção de dispositivo com fallback,
 *   limpeza de tracks ao desligar/trocar e queda do microfone
 *   voltando a estado calmo com aviso — a projeção nunca cai junto.
 */
export function useBeat({
  mode,
  bpm,
  sensitivity,
  audio,
  beatsPerBar,
  onPulse,
}: UseBeatOptions): BeatState {
  const [micError, setMicError] = useState<string | null>(null);
  const [micReady, setMicReady] = useState(false);
  const [audioLevel, setAudioLevel] = useState(0);
  const [bands, setBands] = useState<BandLevels>(EMPTY_BANDS);
  const [baseline, setBaseline] = useState(0);
  const [threshold, setThreshold] = useState(0);
  const [dominance, setDominance] = useState(0);
  const [beatCount, setBeatCount] = useState(0);
  const [estimatedBpm, setEstimatedBpm] = useState<number | null>(null);
  const [confidence, setConfidence] = useState(0);
  const [tempo, setTempo] = useState<TempoInfo | null>(null);
  const [devices, setDevices] = useState<AudioDeviceOption[]>([]);
  const [devicesSupported, setDevicesSupported] = useState(true);
  const [recentPeaks, setRecentPeaks] = useState<number[]>([]);
  const micActive = mode === "mic" && micReady;

  const pulseRef = useRef(onPulse);
  const configRef = useRef(
    detectorConfigFromSettings({ sensitivity, audio, beatsPerBar }),
  );
  useEffect(() => {
    pulseRef.current = onPulse;
    configRef.current = detectorConfigFromSettings({
      sensitivity,
      audio,
      beatsPerBar,
    });
  }, [onPulse, sensitivity, audio, beatsPerBar]);

  const refreshDevices = useCallback(() => {
    const mediaDevices = navigator.mediaDevices;
    if (!mediaDevices?.enumerateDevices) {
      setDevicesSupported(false);
      return;
    }
    void mediaDevices
      .enumerateDevices()
      .then((list) => {
        setDevicesSupported(true);
        setDevices(
          list
            .filter((device) => device.kind === "audioinput")
            .map((device, index) => ({
              deviceId: device.deviceId,
              label:
                device.label ||
                `Entrada de áudio ${index + 1} (libere o microfone para ver o nome)`,
            })),
        );
      })
      .catch(() => setDevicesSupported(false));
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(refreshDevices, 0);
    const mediaDevices = navigator.mediaDevices;
    if (!mediaDevices?.addEventListener) {
      return () => window.clearTimeout(timer);
    }
    mediaDevices.addEventListener("devicechange", refreshDevices);
    return () => {
      window.clearTimeout(timer);
      mediaDevices.removeEventListener("devicechange", refreshDevices);
    };
  }, [refreshDevices]);

  const clearPeaks = useCallback(() => setRecentPeaks([]), []);
  const clearMicError = useCallback(() => setMicError(null), []);

  const resetMeters = useCallback(() => {
    setAudioLevel(0);
    setBands(EMPTY_BANDS);
    setDominance(0);
    setEstimatedBpm(null);
    setConfidence(0);
    setTempo(null);
  }, []);

  // Metrônomo/demo: agenda pela hora alvo (sem deriva de setInterval).
  useEffect(() => {
    if (mode !== "demo") return;
    const safeBpm = Math.min(240, Math.max(30, bpm));
    const intervalMs = 60000 / safeBpm;
    const barBeats = Math.min(12, Math.max(2, beatsPerBar));
    let beat = 0;
    let timer = 0;
    let decay = 0;
    let nextAt = performance.now();
    const tick = () => {
      const beatInBar = beat % barBeats;
      const accent = beatInBar === 0;
      const strength = accent ? 1 : 0.55;
      const info: TempoInfo = {
        bpm: safeBpm,
        confidence: 1,
        beatInBar,
        beatsPerBar: barBeats,
        bar: Math.floor(beat / barBeats) + 1,
        accent,
      };
      pulseRef.current({ strength, tempo: info });
      setTempo(info);
      setBeatCount(beat + 1);
      setEstimatedBpm(safeBpm);
      setConfidence(1);
      setAudioLevel(strength);
      setBands({ bass: strength, mid: strength * 0.3, high: strength * 0.15 });
      window.clearTimeout(decay);
      decay = window.setTimeout(() => setAudioLevel(0.12), 160);
      beat += 1;
      nextAt += intervalMs;
      timer = window.setTimeout(tick, Math.max(0, nextAt - performance.now()));
    };
    tick();
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(decay);
      resetMeters();
      setBeatCount(0);
    };
  }, [mode, bpm, beatsPerBar, resetMeters]);

  // Microfone / linha da mesa.
  const { deviceId, inputKind } = audio;
  useEffect(() => {
    if (mode !== "mic") return;
    let stream: MediaStream | null = null;
    let context: AudioContext | null = null;
    let frame = 0;
    let cancelled = false;
    const detector = new BeatDetector(configRef.current);

    async function openStream(): Promise<MediaStream> {
      const base: MediaTrackConstraints = {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      };
      try {
        return await navigator.mediaDevices.getUserMedia({
          audio: deviceId ? { ...base, deviceId: { exact: deviceId } } : base,
        });
      } catch (error) {
        // Dispositivo escolhido sumiu (outro computador, cabo fora):
        // cai para a entrada padrão com aviso, sem travar o culto.
        const name =
          error && typeof error === "object" && "name" in error
            ? String((error as { name: unknown }).name)
            : "";
        if (deviceId && (name === "OverconstrainedError" || name === "NotFoundError")) {
          if (!cancelled) setMicError(micErrorMessage(error, inputKind));
          return navigator.mediaDevices.getUserMedia({ audio: base });
        }
        throw error;
      }
    }

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setMicReady(false);
        setMicError(
          "Este navegador não oferece acesso ao microfone (ou a página não está em conexão segura). A projeção continua normalmente sem áudio reativo.",
        );
        return;
      }
      try {
        stream = await openStream();
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        // Queda do microfone no meio do culto: estado calmo + aviso.
        stream.getAudioTracks().forEach((track) => {
          track.addEventListener("ended", () => {
            if (cancelled) return;
            setMicReady(false);
            resetMeters();
            setMicError(
              inputKind === "line"
                ? "A entrada de linha caiu (cabo/interface). A projeção continua; confira a conexão e religue a fonte."
                : "O microfone foi desconectado. A projeção continua; reconecte e religue a fonte.",
            );
          });
        });
        context = new AudioContext();
        if (context.state === "suspended") {
          await context.resume().catch(() => undefined);
        }
        const source = context.createMediaStreamSource(stream);
        const analyser = context.createAnalyser();
        analyser.fftSize = 2048;
        analyser.smoothingTimeConstant = 0.55;
        source.connect(analyser);
        // Buffer único reutilizado a cada frame (sem alocação).
        const data = new Uint8Array(analyser.frequencyBinCount);
        setMicReady(true);
        refreshDevices();

        let lastMeterAt = 0;
        let peakCandidate = 0;
        let peakCandidateAt = 0;
        let lastPeakAt = 0;
        const listen = () => {
          if (cancelled || !context) return;
          analyser.getByteFrequencyData(data);
          const levels = bandLevelsFromSpectrum(
            data,
            context.sampleRate,
            analyser.fftSize,
          );
          detector.updateConfig(configRef.current);
          const now = performance.now();
          const beat = detector.push(levels, now);
          if (beat) {
            pulseRef.current({ strength: beat.strength, tempo: beat.tempo });
            setTempo(beat.tempo);
            setBeatCount(detector.snapshot().beatCount);
          }
          // Picos de grave para a calibração: máximo local espaçado,
          // mesmo abaixo do limiar (é assim que ela aprende).
          const bass = levels.bass * configRef.current.gain;
          if (bass > peakCandidate) {
            peakCandidate = bass;
            peakCandidateAt = now;
          }
          if (
            peakCandidate > 0.05 &&
            now - peakCandidateAt > 90 &&
            now - lastPeakAt > 260
          ) {
            const peak = peakCandidate;
            lastPeakAt = now;
            peakCandidate = 0;
            setRecentPeaks((current) => [...current, peak].slice(-12));
          } else if (now - peakCandidateAt > 400) {
            peakCandidate = 0;
          }
          // Medidores com throttle: não re-renderizar a cada frame.
          if (now - lastMeterAt > 120) {
            lastMeterAt = now;
            const snapshot = detector.snapshot();
            setAudioLevel(snapshot.level);
            setBands(snapshot.bands);
            setBaseline(snapshot.baseline);
            setThreshold(snapshot.threshold);
            setDominance(snapshot.dominance);
            setEstimatedBpm(snapshot.bpm);
            setConfidence(snapshot.confidence);
          }
          frame = window.requestAnimationFrame(listen);
        };
        listen();
      } catch (error) {
        if (!cancelled) {
          setMicReady(false);
          resetMeters();
          setMicError(micErrorMessage(error, inputKind));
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
      resetMeters();
      setBeatCount(0);
    };
  }, [mode, deviceId, inputKind, refreshDevices, resetMeters]);

  // Desligado: a limpeza da fonte anterior já acalmou os medidores
  // (sem microfone, tudo continua funcionando).

  return {
    micError,
    micActive,
    clearMicError,
    audioLevel,
    bands,
    baseline,
    threshold,
    dominance,
    beatCount,
    estimatedBpm,
    confidence,
    tempo,
    devices,
    devicesSupported,
    refreshDevices,
    recentPeaks,
    clearPeaks,
  };
}
