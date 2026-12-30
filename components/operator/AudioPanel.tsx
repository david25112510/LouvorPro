"use client";

import {
  useMemo,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import { Alert, Button, Card, CardTitle, Select, Tooltip } from "@/components/ui";
import type { BeatState } from "@/hooks/useBeat";
import {
  calibrateFromPeaks,
  pruneTaps,
  tapTempoBpm,
} from "@/lib/beat-detector";
import type { ReactionSettings, Settings } from "@/lib/types";

/**
 * Painel de áudio reativo e sincronização musical (Fase 9): fonte
 * (desligado/metrônomo/microfone/linha da mesa), dispositivo,
 * medidor por faixas, batidas/BPM/confiança, calibração assistida,
 * tap tempo, modos de reação, intensidade por saída e avanço
 * automático opcional. Só apresentação — detecção é lógica pura
 * (lib/beat-detector.ts) e captura é hooks/useBeat.ts.
 */

const REACTION_LABELS: { key: keyof ReactionSettings; label: string }[] = [
  { key: "light", label: "Pulso de luz" },
  { key: "halo", label: "Expansão do halo" },
  { key: "particles", label: "Partículas" },
  { key: "beams", label: "Feixes de luz" },
  { key: "wordGlow", label: "Brilho da frase inteira" },
];

function SliderRow({
  id,
  label,
  value,
  min,
  max,
  step,
  display,
  onChange,
}: {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  onChange: (value: number) => void;
}) {
  return (
    <label htmlFor={id} className="flex flex-wrap items-center gap-3 font-semibold">
      <span className="min-w-44">{label}</span>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="w-40 accent-dourado"
      />
      <span className="text-sm text-texto-suave">{display}</span>
    </label>
  );
}

function CheckRow({
  id,
  label,
  checked,
  onChange,
}: {
  id: string;
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label htmlFor={id} className="flex items-center gap-2 font-semibold">
      <input
        id={id}
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="h-4 w-4 accent-dourado"
      />
      {label}
    </label>
  );
}

function BandMeter({ label, value }: { label: string; value: number }) {
  const percent = Math.round(Math.min(1, value) * 100);
  return (
    <div
      className="flex items-center gap-2 text-sm"
      role="meter"
      aria-label={`Nível de ${label}`}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
    >
      <span className="w-16 font-semibold text-texto-secundario">{label}</span>
      <span className="h-2 flex-1 overflow-hidden rounded-pilula bg-superficie-fundo">
        <span
          className="block h-full rounded-pilula bg-dourado transition-[width] duration-150"
          style={{ width: `${percent}%` }}
        />
      </span>
      <span className="w-10 text-texto-suave">{percent}%</span>
    </div>
  );
}

export function AudioPanel({
  settings,
  setSettings,
  beat,
  beatFlash,
  emergency,
  referenceBpm,
  bpmFromSong,
  songTitle,
  effectiveBeatsPerBar,
  beatsFromSong,
  autoAdvanceProgress,
  autoAdvanceEnabled,
  onAutoAdvanceChange,
}: {
  settings: Settings;
  setSettings: Dispatch<SetStateAction<Settings>>;
  beat: BeatState;
  beatFlash: boolean;
  emergency: boolean;
  referenceBpm: number;
  bpmFromSong: boolean;
  songTitle: string | null;
  effectiveBeatsPerBar: number;
  beatsFromSong: boolean;
  autoAdvanceProgress: { bars: number; target: number } | null;
  autoAdvanceEnabled: boolean;
  onAutoAdvanceChange: (enabled: boolean) => void;
}) {
  const audio = settings.audio;
  const source =
    settings.pulseMode === "mic"
      ? audio.inputKind === "line"
        ? "line"
        : "mic"
      : settings.pulseMode;
  const [calibrating, setCalibrating] = useState(false);
  const [calibrationMessage, setCalibrationMessage] = useState<string | null>(null);
  const [taps, setTaps] = useState<number[]>([]);

  const setAudio = (patch: Partial<Settings["audio"]>) =>
    setSettings((s) => ({ ...s, audio: { ...s.audio, ...patch } }));

  const calibration = useMemo(
    () =>
      calibrating
        ? calibrateFromPeaks({
            // Picos/linha de base chegam com o ganho aplicado; a
            // calibração trabalha no sinal cru e sugere o ganho novo.
            peaks: beat.recentPeaks.map((peak) => peak / Math.max(0.2, audio.gain)),
            noiseFloor: beat.baseline / Math.max(0.2, audio.gain),
          })
        : null,
    [audio.gain, beat.baseline, beat.recentPeaks, calibrating],
  );

  const handleTap = () => {
    const now = performance.now();
    const next = [...pruneTaps(taps, now), now];
    setTaps(next);
    const bpm = tapTempoBpm(next);
    if (bpm !== null) {
      setSettings((s) => ({ ...s, bpm }));
    }
  };

  return (
    <Card>
      <CardTitle className="mb-3">
        Áudio reativo e sincronização
        <Tooltip text="Acende a cada batida detectada">
          <span
            role="img"
            aria-label={
              beatFlash && !emergency
                ? "Batida detectada agora"
                : "Indicador de batida"
            }
            className={`inline-block h-3.5 w-3.5 rounded-full transition ${
              beatFlash && !emergency
                ? "scale-150 bg-dourado shadow-brilho"
                : "bg-linha-forte"
            }`}
          />
        </Tooltip>
      </CardTitle>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Fonte de áudio">
        {(
          [
            ["off", "Desligado"],
            ["demo", "Metrônomo (demo)"],
            ["mic", "Microfone"],
            ["line", "Linha da mesa"],
          ] as const
        ).map(([value, label]) => (
          <Button
            key={value}
            size="sm"
            variant={source === value ? "primary" : "secondary"}
            aria-pressed={source === value}
            onClick={() => {
              setCalibrationMessage(null);
              if (value === "off" || value === "demo") {
                setSettings((s) => ({ ...s, pulseMode: value }));
              } else {
                setSettings((s) => ({
                  ...s,
                  pulseMode: "mic",
                  audio: { ...s.audio, inputKind: value },
                }));
              }
            }}
          >
            {label}
          </Button>
        ))}
      </div>
      <p className="mt-2 text-sm leading-relaxed text-texto-suave">
        Sem microfone, tudo continua funcionando: o tema anima sozinho e
        o metrônomo serve para testar. Emergência nunca pulsa.
      </p>

      {/* Medidor e leitura da detecção */}
      <div className="mt-4 space-y-1.5">
        <BandMeter label="Graves" value={beat.bands.bass} />
        <BandMeter label="Médios" value={beat.bands.mid} />
        <BandMeter label="Agudos" value={beat.bands.high} />
      </div>
      <p className="mt-2 text-sm text-texto-suave" aria-live="polite">
        Batidas detectadas: <strong className="text-texto">{beat.beatCount}</strong>
        {" · "}
        {beat.estimatedBpm
          ? `BPM estimado: ${beat.estimatedBpm} (confiança ${Math.round(beat.confidence * 100)}%)`
          : "BPM ainda sem estimativa"}
        {beat.tempo
          ? ` · compasso ${beat.tempo.bar}, tempo ${beat.tempo.beatInBar + 1}/${beat.tempo.beatsPerBar}`
          : ""}
        {source === "mic" || source === "line"
          ? ` · dominância de graves ${Math.round(beat.dominance * 100)}% · limiar ${beat.threshold.toFixed(2)}`
          : ""}
      </p>

      {(source === "mic" || source === "line") && (
        <div className="mt-4 space-y-3">
          <div className="flex flex-wrap items-end gap-2">
            <Select
              label={
                source === "line"
                  ? "Entrada de linha/mesa (interface de áudio)"
                  : "Microfone"
              }
              value={audio.deviceId ?? ""}
              onChange={(event) =>
                setAudio({ deviceId: event.target.value || undefined })
              }
              wrapperClassName="min-w-64 flex-1"
            >
              <option value="">Padrão do navegador</option>
              {beat.devices.map((device) => (
                <option key={device.deviceId} value={device.deviceId}>
                  {device.label}
                </option>
              ))}
            </Select>
            <Button size="sm" onClick={beat.refreshDevices}>
              Atualizar dispositivos
            </Button>
          </div>
          {!beat.devicesSupported && (
            <p className="text-sm text-texto-suave">
              Este navegador não lista dispositivos de entrada; a entrada
              padrão será usada.
            </p>
          )}
          <p className="text-sm font-semibold text-texto-secundario">
            {beat.micActive
              ? source === "line"
                ? "Ouvindo a linha da mesa…"
                : "Ouvindo o microfone…"
              : "Aguardando a fonte de áudio…"}
          </p>
          {beat.micError && (
            <Alert tone="alerta" onDismiss={beat.clearMicError}>
              {beat.micError}
            </Alert>
          )}
          <SliderRow
            id="sensibilidade-bumbo"
            label="Sensibilidade do bumbo"
            value={settings.sensitivity}
            min={0.5}
            max={2}
            step={0.1}
            display={`${settings.sensitivity.toFixed(1)}×`}
            onChange={(sensitivity) =>
              setSettings((s) => ({ ...s, sensitivity }))
            }
          />
          <SliderRow
            id="ganho-audio"
            label="Ganho de entrada"
            value={audio.gain}
            min={0.2}
            max={3}
            step={0.1}
            display={`${audio.gain.toFixed(1)}×`}
            onChange={(gain) => setAudio({ gain })}
          />
          <SliderRow
            id="intervalo-batidas"
            label="Tempo mínimo entre batidas"
            value={audio.minIntervalMs}
            min={100}
            max={500}
            step={10}
            display={`${audio.minIntervalMs} ms`}
            onChange={(minIntervalMs) => setAudio({ minIntervalMs })}
          />
          <SliderRow
            id="dominancia-graves"
            label="Exigência de graves (rejeita voz)"
            value={audio.bassDominance}
            min={0}
            max={0.9}
            step={0.02}
            display={`${Math.round(audio.bassDominance * 100)}%`}
            onChange={(bassDominance) => setAudio({ bassDominance })}
          />
          <CheckRow
            id="limiar-adaptativo"
            label="Limiar adaptativo ao ambiente"
            checked={audio.adaptiveThreshold}
            onChange={(adaptiveThreshold) => setAudio({ adaptiveThreshold })}
          />

          {/* Calibração assistida */}
          <div className="rounded-campo bg-superficie-fundo p-3">
            <p className="font-bold text-texto">Calibração assistida</p>
            {!calibrating ? (
              <>
                <p className="mt-1 text-sm leading-relaxed text-texto-suave">
                  Com a fonte ligada, toque o bumbo algumas vezes e o
                  LouvorPro ajusta sensibilidade e ganho para o ambiente.
                </p>
                <Button
                  className="mt-2"
                  size="sm"
                  disabled={!beat.micActive}
                  onClick={() => {
                    beat.clearPeaks();
                    setCalibrationMessage(null);
                    setCalibrating(true);
                  }}
                >
                  Começar calibração
                </Button>
                {!beat.micActive && (
                  <span className="ml-2 text-sm text-texto-suave">
                    Ligue o microfone/linha primeiro.
                  </span>
                )}
              </>
            ) : (
              <>
                <p className="mt-1 text-sm leading-relaxed text-texto-suave" aria-live="polite">
                  Toque o bumbo algumas vezes (4 a 8 batidas, no volume do
                  culto). Batidas captadas:{" "}
                  <strong className="text-texto">{beat.recentPeaks.length}</strong>
                  {calibration
                    ? ` · sugestão: sensibilidade ${calibration.sensitivity.toFixed(1)}×, ganho ${calibration.gain.toFixed(1)}×`
                    : " · aguardando batidas…"}
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={!calibration}
                    onClick={() => {
                      if (!calibration) return;
                      setSettings((s) => ({
                        ...s,
                        sensitivity: calibration.sensitivity,
                        audio: { ...s.audio, gain: calibration.gain },
                      }));
                      setCalibrationMessage(calibration.message);
                      setCalibrating(false);
                    }}
                  >
                    Aplicar calibração
                  </Button>
                  <Button size="sm" onClick={() => setCalibrating(false)}>
                    Cancelar
                  </Button>
                </div>
              </>
            )}
            {calibrationMessage && (
              <p className="mt-2 text-sm text-texto-secundario" role="status">
                {calibrationMessage}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Metrônomo, BPM da música e tap tempo */}
      <div className="mt-5 space-y-3">
        <p className="font-bold text-texto">Sincronização musical</p>
        <SliderRow
          id="bpm-demo"
          label="BPM manual do metrônomo"
          value={settings.bpm}
          min={40}
          max={200}
          step={1}
          display={`${settings.bpm} BPM`}
          onChange={(bpm) => setSettings((s) => ({ ...s, bpm }))}
        />
        <CheckRow
          id="bpm-da-musica"
          label="Usar o BPM cadastrado da música atual como referência"
          checked={audio.useSongBpm}
          onChange={(useSongBpm) => setAudio({ useSongBpm })}
        />
        <p className="text-sm text-texto-suave">
          {bpmFromSong
            ? `Referência atual: ${referenceBpm} BPM da música${songTitle ? ` “${songTitle}”` : ""}.`
            : `Referência atual: ${referenceBpm} BPM manual${songTitle ? ` (a música “${songTitle}” não tem BPM cadastrado ou a opção está desligada)` : ""}.`}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" onClick={handleTap}>
            Tap tempo — toque no ritmo
          </Button>
          <span className="text-sm text-texto-suave">
            {taps.length > 0
              ? `${taps.length} toque(s)${tapTempoBpm(taps) ? ` · ${tapTempoBpm(taps)} BPM` : ""}`
              : "Toque algumas vezes para medir o BPM."}
          </span>
          {taps.length > 0 && (
            <Button size="sm" variant="ghost" onClick={() => setTaps([])}>
              Zerar toques
            </Button>
          )}
        </div>
        <SliderRow
          id="tempos-compasso"
          label="Tempos por compasso"
          value={audio.beatsPerBar}
          min={2}
          max={12}
          step={1}
          display={
            beatsFromSong
              ? `${effectiveBeatsPerBar} (compasso da música)`
              : `${audio.beatsPerBar}`
          }
          onChange={(beatsPerBar) => setAudio({ beatsPerBar })}
        />
      </div>

      {/* Modos de reação */}
      <div className="mt-5 space-y-3">
        <p className="font-bold text-texto">Reação do fundo (combinável)</p>
        {REACTION_LABELS.map(({ key, label }) => (
          <SliderRow
            key={key}
            id={`reacao-${key}`}
            label={label}
            value={audio.reaction[key]}
            min={0}
            max={1.5}
            step={0.1}
            display={`${Math.round(audio.reaction[key] * 100)}%`}
            onChange={(value) =>
              setAudio({ reaction: { ...audio.reaction, [key]: value } })
            }
          />
        ))}
        <p className="text-sm text-texto-suave">
          Multiplica a reação do tema (estúdio de temas). 100% é o visual
          aprovado; 0 desliga o modo.
        </p>
      </div>

      {/* Intensidade por saída */}
      <div className="mt-5 space-y-3">
        <p className="font-bold text-texto">Intensidade por saída</p>
        <p className="text-sm text-texto-suave">
          Telão principal: reação plena. As outras nascem discretas ou
          desligadas para não distrair banda e transmissão.
        </p>
        <SliderRow
          id="reacao-palco"
          label="Retorno do palco"
          value={audio.outputIntensity.stage}
          min={0}
          max={1}
          step={0.05}
          display={`${Math.round(audio.outputIntensity.stage * 100)}%`}
          onChange={(stage) =>
            setAudio({
              outputIntensity: { ...audio.outputIntensity, stage },
            })
          }
        />
        <SliderRow
          id="reacao-transmissao"
          label="Transmissão"
          value={audio.outputIntensity.stream}
          min={0}
          max={1}
          step={0.05}
          display={`${Math.round(audio.outputIntensity.stream * 100)}%`}
          onChange={(stream) =>
            setAudio({
              outputIntensity: { ...audio.outputIntensity, stream },
            })
          }
        />
        <SliderRow
          id="reacao-celular"
          label="Celular"
          value={audio.outputIntensity.mobile}
          min={0}
          max={1}
          step={0.05}
          display={`${Math.round(audio.outputIntensity.mobile * 100)}%`}
          onChange={(mobile) =>
            setAudio({
              outputIntensity: { ...audio.outputIntensity, mobile },
            })
          }
        />
        <CheckRow
          id="palco-bpm"
          label="Retorno do palco mostra o BPM"
          checked={audio.showStageTempo}
          onChange={(showStageTempo) => setAudio({ showStageTempo })}
        />
        <CheckRow
          id="palco-compasso"
          label="Retorno do palco mostra compasso e tempo"
          checked={audio.showStageBar}
          onChange={(showStageBar) => setAudio({ showStageBar })}
        />
      </div>

      {/* Avanço automático opcional */}
      <div className="mt-5 space-y-3 rounded-campo bg-superficie-fundo p-3">
        <p className="font-bold text-texto">Avanço automático de frases</p>
        <CheckRow
          id="avanco-automatico"
          label="Ativar avanço automático por compassos somente nesta sessão"
          checked={autoAdvanceEnabled}
          onChange={onAutoAdvanceChange}
        />
        <SliderRow
          id="avanco-compassos"
          label="Compassos por frase"
          value={audio.autoAdvanceBars}
          min={1}
          max={16}
          step={1}
          display={`${audio.autoAdvanceBars}`}
          onChange={(autoAdvanceBars) => setAudio({ autoAdvanceBars })}
        />
        <p className="text-sm leading-relaxed text-texto-suave">
          O padrão é manual. Esta opção nunca é ativada ao abrir o app, nem
          restaurada de um backup. Se ativada aqui, só anda dentro da música
          atual, no modo direto e com a fonte de áudio ligada; nunca troca de
          música sozinho. Qualquer ação
          manual (avançar, voltar, selecionar, comando do telão) cancela
          na hora — o operador manda sempre.
          {autoAdvanceEnabled && autoAdvanceProgress
            ? ` Progresso: ${autoAdvanceProgress.bars}/${autoAdvanceProgress.target} compassos nesta frase.`
            : ""}
        </p>
      </div>
    </Card>
  );
}
