import type {
  AudioSettings,
  OutputRole,
  ProjectionAudio,
  ReactionSettings,
  TempoInfo,
} from "./types";

/**
 * Áudio reativo e sincronização musical (Fase 9 da evolução, D18) —
 * lógica pura, separada da Web Audio API.
 *
 * O hook (hooks/useBeat.ts) só captura: entrega o espectro do
 * AnalyserNode e recebe batidas. Aqui mora a decisão: energia por
 * faixas (graves do bumbo, médios, agudos), limiar adaptativo ao
 * ambiente, dominância de graves para rejeitar voz/ruído, tempo
 * mínimo entre batidas, estimativa de BPM com suavização e confiança,
 * tap tempo, calibração assistida e resolução dos modos de reação
 * (tema × operador × saída). Tudo testável com sinais sintéticos em
 * tests/beat-detector.test.ts — a homologação com microfone/mesa de
 * verdade continua sendo no culto (limite declarado).
 */

// ------------------------------------------------------------------ faixas

/** Energia média normalizada (0–1) por faixa do espectro. */
export interface BandLevels {
  /** Graves ~40–150 Hz: a faixa do bumbo. */
  bass: number;
  /** Médios ~150–2000 Hz: voz, caixa, guitarras. */
  mid: number;
  /** Agudos ~2000–8000 Hz: pratos, chiado, sibilância. */
  high: number;
}

export const BAND_RANGES = {
  bass: { fromHz: 40, toHz: 150 },
  mid: { fromHz: 150, toHz: 2000 },
  high: { fromHz: 2000, toHz: 8000 },
} as const;

/**
 * Média por faixa de um espectro de bytes (getByteFrequencyData).
 * Sem alocação além do objeto de retorno: o chamador reutiliza o
 * buffer do AnalyserNode a cada frame.
 */
export function bandLevelsFromSpectrum(
  data: ArrayLike<number>,
  sampleRate: number,
  fftSize: number,
): BandLevels {
  const binHz = sampleRate > 0 && fftSize > 0 ? sampleRate / fftSize : 0;
  const average = (fromHz: number, toHz: number): number => {
    if (binHz <= 0 || data.length === 0) return 0;
    const from = Math.max(1, Math.floor(fromHz / binHz));
    const to = Math.min(data.length - 1, Math.ceil(toHz / binHz));
    if (to < from) return 0;
    let sum = 0;
    for (let i = from; i <= to; i += 1) sum += data[i];
    return sum / (to - from + 1) / 255;
  };
  return {
    bass: average(BAND_RANGES.bass.fromHz, BAND_RANGES.bass.toHz),
    mid: average(BAND_RANGES.mid.fromHz, BAND_RANGES.mid.toHz),
    high: average(BAND_RANGES.high.fromHz, BAND_RANGES.high.toHz),
  };
}

/** Fração da energia total que está nos graves (0–1). */
export function bassDominance(bands: BandLevels): number {
  const total = bands.bass + bands.mid + bands.high;
  return total <= 0 ? 0 : bands.bass / total;
}

// ------------------------------------------------------- configuração/padrões

export const AUDIO_LIMITS = {
  gain: { min: 0.2, max: 3 },
  minIntervalMs: { min: 100, max: 500 },
  bassDominance: { min: 0, max: 0.9 },
  beatsPerBar: { min: 2, max: 12 },
  reaction: { min: 0, max: 1.5 },
  outputIntensity: { min: 0, max: 1 },
  autoAdvanceBars: { min: 1, max: 16 },
  sensitivity: { min: 0.1, max: 5 },
  bpm: { min: 30, max: 240 },
} as const;

/** Reação aprovada: todos os modos em 1 (visual de sempre). */
export const DEFAULT_REACTION: ReactionSettings = {
  light: 1,
  halo: 1,
  particles: 1,
  beams: 1,
  wordGlow: 1,
};

/**
 * Padrões da Fase 9: reação plena só no telão, retorno discreto,
 * transmissão/celular desligados, avanço automático desligado.
 */
export const DEFAULT_AUDIO_SETTINGS: AudioSettings = {
  inputKind: "mic",
  gain: 1,
  minIntervalMs: 180,
  bassDominance: 0.34,
  adaptiveThreshold: true,
  beatsPerBar: 4,
  reaction: { ...DEFAULT_REACTION },
  outputIntensity: { main: 1, stage: 0.3, stream: 0, mobile: 0 },
  showStageTempo: true,
  showStageBar: false,
  useSongBpm: true,
  autoAdvanceEnabled: false,
  autoAdvanceBars: 2,
};

function clampNumber(
  value: unknown,
  fallback: number,
  min: number,
  max: number,
  integer = false,
): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  const clamped = Math.min(max, Math.max(min, value));
  return integer ? Math.round(clamped) : clamped;
}

const REACTION_KEYS = ["light", "halo", "particles", "beams", "wordGlow"] as const;

/** Modos de reação vindos de fora, campo a campo com clamp. */
export function normalizeReactionSettings(
  value: unknown,
  fallback: ReactionSettings = DEFAULT_REACTION,
): ReactionSettings {
  const raw =
    value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const result = { ...fallback };
  for (const key of REACTION_KEYS) {
    result[key] = clampNumber(
      raw[key],
      fallback[key],
      AUDIO_LIMITS.reaction.min,
      AUDIO_LIMITS.reaction.max,
    );
  }
  return result;
}

const OUTPUT_ROLES: readonly OutputRole[] = ["main", "stage", "stream", "mobile"];

/**
 * Configuração de áudio vinda de fora (local, backup, nuvem, estado):
 * campo errado volta ao padrão daquele campo; dado antigo sem o
 * campo `audio` ganha os padrões inteiros (migração sem perda — o
 * pulseMode/bpm/sensitivity legados continuam valendo).
 */
export function normalizeAudioSettings(
  value: unknown,
  fallback: AudioSettings = DEFAULT_AUDIO_SETTINGS,
): AudioSettings {
  const raw =
    value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const rawOutputs =
    raw.outputIntensity && typeof raw.outputIntensity === "object"
      ? (raw.outputIntensity as Record<string, unknown>)
      : {};
  const outputIntensity = { ...fallback.outputIntensity };
  for (const role of OUTPUT_ROLES) {
    outputIntensity[role] = clampNumber(
      rawOutputs[role],
      fallback.outputIntensity[role],
      AUDIO_LIMITS.outputIntensity.min,
      AUDIO_LIMITS.outputIntensity.max,
    );
  }
  const deviceId =
    typeof raw.deviceId === "string" && raw.deviceId.trim()
      ? raw.deviceId.trim().slice(0, 300)
      : undefined;
  const bool = (candidate: unknown, defaultValue: boolean) =>
    typeof candidate === "boolean" ? candidate : defaultValue;
  return {
    inputKind: raw.inputKind === "line" ? "line" : "mic",
    ...(deviceId ? { deviceId } : {}),
    gain: clampNumber(raw.gain, fallback.gain, AUDIO_LIMITS.gain.min, AUDIO_LIMITS.gain.max),
    minIntervalMs: clampNumber(
      raw.minIntervalMs,
      fallback.minIntervalMs,
      AUDIO_LIMITS.minIntervalMs.min,
      AUDIO_LIMITS.minIntervalMs.max,
      true,
    ),
    bassDominance: clampNumber(
      raw.bassDominance,
      fallback.bassDominance,
      AUDIO_LIMITS.bassDominance.min,
      AUDIO_LIMITS.bassDominance.max,
    ),
    adaptiveThreshold: bool(raw.adaptiveThreshold, fallback.adaptiveThreshold),
    beatsPerBar: clampNumber(
      raw.beatsPerBar,
      fallback.beatsPerBar,
      AUDIO_LIMITS.beatsPerBar.min,
      AUDIO_LIMITS.beatsPerBar.max,
      true,
    ),
    reaction: normalizeReactionSettings(raw.reaction, fallback.reaction),
    outputIntensity,
    showStageTempo: bool(raw.showStageTempo, fallback.showStageTempo),
    showStageBar: bool(raw.showStageBar, fallback.showStageBar),
    useSongBpm: bool(raw.useSongBpm, fallback.useSongBpm),
    autoAdvanceEnabled: bool(raw.autoAdvanceEnabled, fallback.autoAdvanceEnabled),
    autoAdvanceBars: clampNumber(
      raw.autoAdvanceBars,
      fallback.autoAdvanceBars,
      AUDIO_LIMITS.autoAdvanceBars.min,
      AUDIO_LIMITS.autoAdvanceBars.max,
      true,
    ),
  };
}

/** Recorte da configuração que viaja no estado da projeção (v6). */
export function projectionAudioFromSettings(
  audio: AudioSettings,
): ProjectionAudio {
  return {
    reaction: { ...audio.reaction },
    outputIntensity: { ...audio.outputIntensity },
    showStageTempo: audio.showStageTempo,
    showStageBar: audio.showStageBar,
  };
}

/** Configuração de reação do estado, saneada (estado antigo = padrões). */
export function normalizeProjectionAudio(value: unknown): ProjectionAudio {
  const raw =
    value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const normalized = normalizeAudioSettings(raw);
  return projectionAudioFromSettings(normalized);
}

// ---------------------------------------------------------------- detector

export interface BeatDetectorConfig {
  /** Sensibilidade legada (0,1–5; maior = limiar menor). */
  sensitivity: number;
  gain: number;
  minIntervalMs: number;
  bassDominance: number;
  adaptiveThreshold: boolean;
  beatsPerBar: number;
}

export function detectorConfigFromSettings(input: {
  sensitivity: number;
  audio: AudioSettings;
  beatsPerBar?: number;
}): BeatDetectorConfig {
  return {
    sensitivity: clampNumber(
      input.sensitivity,
      1,
      AUDIO_LIMITS.sensitivity.min,
      AUDIO_LIMITS.sensitivity.max,
    ),
    gain: input.audio.gain,
    minIntervalMs: input.audio.minIntervalMs,
    bassDominance: input.audio.bassDominance,
    adaptiveThreshold: input.audio.adaptiveThreshold,
    beatsPerBar: clampNumber(
      input.beatsPerBar ?? input.audio.beatsPerBar,
      input.audio.beatsPerBar,
      AUDIO_LIMITS.beatsPerBar.min,
      AUDIO_LIMITS.beatsPerBar.max,
      true,
    ),
  };
}

export interface BeatEvent {
  /** Força do pulso (0–1) para o telão. */
  strength: number;
  /** Energia de graves (com ganho) no instante da batida. */
  bass: number;
  dominance: number;
  tempo: TempoInfo;
}

export interface DetectorSnapshot {
  /** Nível geral para o medidor (0–1). */
  level: number;
  bands: BandLevels;
  /** Linha de base do ambiente (graves) e limiar atual. */
  baseline: number;
  threshold: number;
  dominance: number;
  beatCount: number;
  bpm: number | null;
  confidence: number;
}

const BPM_MIN_INTERVAL_MS = 250; // 240 BPM
const BPM_MAX_INTERVAL_MS = 2000; // 30 BPM
const BPM_HISTORY = 8;

/** BPM a partir de intervalos entre batidas (mediana, robusta a erro). */
export function bpmFromIntervals(intervalsMs: readonly number[]): {
  bpm: number | null;
  confidence: number;
} {
  const valid = intervalsMs.filter(
    (interval) =>
      Number.isFinite(interval) &&
      interval >= BPM_MIN_INTERVAL_MS &&
      interval <= BPM_MAX_INTERVAL_MS,
  );
  if (valid.length === 0) return { bpm: null, confidence: 0 };
  const sorted = [...valid].sort((a, b) => a - b);
  const median =
    sorted.length % 2 === 1
      ? sorted[(sorted.length - 1) / 2]
      : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2;
  const mean = valid.reduce((sum, value) => sum + value, 0) / valid.length;
  const variance =
    valid.reduce((sum, value) => sum + (value - mean) ** 2, 0) / valid.length;
  const variation = mean > 0 ? Math.sqrt(variance) / mean : 1;
  // Regular = confiança alta; poucos intervalos = confiança parcial.
  const regularity = Math.max(0, Math.min(1, 1 - variation * 2.5));
  const amount = Math.min(1, valid.length / 4);
  return {
    bpm: Math.round(60000 / median),
    confidence: Math.round(regularity * amount * 100) / 100,
  };
}

/**
 * Detector de bumbo com estado (linha de base, última batida, BPM).
 * `push` recebe faixas + instante (ms monotônico) e devolve a batida
 * ou null. Sem Web Audio, sem timers: o relógio é de quem chama.
 */
export class BeatDetector {
  private config: BeatDetectorConfig;
  private baseline = 0.02;
  private previousBass = 0;
  private lastBeatAt: number | null = null;
  private intervals: number[] = [];
  private smoothedBpm: number | null = null;
  private confidence = 0;
  private beatCount = 0;
  private lastBands: BandLevels = { bass: 0, mid: 0, high: 0 };

  constructor(config: BeatDetectorConfig) {
    this.config = { ...config };
  }

  /** Ajustes ao vivo (sensibilidade/ganho/compasso) sem perder o estado. */
  updateConfig(config: BeatDetectorConfig): void {
    this.config = { ...config };
  }

  reset(): void {
    this.baseline = 0.02;
    this.previousBass = 0;
    this.lastBeatAt = null;
    this.intervals = [];
    this.smoothedBpm = null;
    this.confidence = 0;
    this.beatCount = 0;
    this.lastBands = { bass: 0, mid: 0, high: 0 };
  }

  /** Limiar atual: linha de base do ambiente, dividida pela sensibilidade. */
  threshold(): number {
    return (
      (this.baseline * 1.45 + 0.06) / Math.max(0.2, this.config.sensitivity)
    );
  }

  snapshot(): DetectorSnapshot {
    const bands = this.lastBands;
    return {
      level: Math.min(1, Math.max(bands.bass, bands.mid * 0.8, bands.high * 0.6) * 1.4),
      bands: { ...bands },
      baseline: this.baseline,
      threshold: this.threshold(),
      dominance: bassDominance(bands),
      beatCount: this.beatCount,
      bpm: this.smoothedBpm,
      confidence: this.confidence,
    };
  }

  push(bands: BandLevels, atMs: number): BeatEvent | null {
    const gain = this.config.gain;
    const scaled: BandLevels = {
      bass: Math.min(1.5, Math.max(0, bands.bass) * gain),
      mid: Math.min(1.5, Math.max(0, bands.mid) * gain),
      high: Math.min(1.5, Math.max(0, bands.high) * gain),
    };
    this.lastBands = scaled;

    // Linha de base adaptativa: desce rápido no silêncio, sobe devagar
    // com som contínuo — o bumbo (transiente) não infla o próprio limiar.
    if (this.config.adaptiveThreshold) {
      const rate = scaled.bass < this.baseline ? 0.08 : 0.015;
      this.baseline = this.baseline * (1 - rate) + scaled.bass * rate;
    }

    const threshold = this.threshold();
    const dominance = bassDominance(scaled);
    // Borda de subida: grave sustentado (baixo contínuo) não redispara;
    // precisa estar subindo ou ter voltado para baixo do limiar.
    const rising =
      this.previousBass < threshold * 0.92 ||
      scaled.bass > this.previousBass + 0.03;
    const spaced =
      this.lastBeatAt === null ||
      atMs - this.lastBeatAt >= this.config.minIntervalMs;
    const isBeat =
      scaled.bass > threshold &&
      dominance >= this.config.bassDominance &&
      rising &&
      spaced;
    this.previousBass = scaled.bass;
    if (!isBeat) return null;

    if (this.lastBeatAt !== null) {
      const interval = atMs - this.lastBeatAt;
      if (interval >= BPM_MIN_INTERVAL_MS && interval <= BPM_MAX_INTERVAL_MS) {
        this.intervals = [...this.intervals, interval].slice(-BPM_HISTORY);
        const estimate = bpmFromIntervals(this.intervals);
        if (estimate.bpm !== null) {
          // Suavização: o BPM mostrado não pula a cada batida.
          this.smoothedBpm =
            this.smoothedBpm === null
              ? estimate.bpm
              : Math.round(this.smoothedBpm * 0.7 + estimate.bpm * 0.3);
          this.confidence = estimate.confidence;
        }
      } else if (interval > BPM_MAX_INTERVAL_MS) {
        // Pausa longa entre músicas: a estimativa antiga não vale mais.
        this.intervals = [];
        this.smoothedBpm = null;
        this.confidence = 0;
      }
    }
    this.lastBeatAt = atMs;
    this.beatCount += 1;
    const beatsPerBar = Math.max(1, this.config.beatsPerBar);
    const beatInBar = (this.beatCount - 1) % beatsPerBar;
    return {
      strength: Math.min(1, Math.max(0.25, scaled.bass * 1.35)),
      bass: scaled.bass,
      dominance,
      tempo: {
        bpm: this.smoothedBpm,
        confidence: this.confidence,
        beatInBar,
        beatsPerBar,
        bar: Math.floor((this.beatCount - 1) / beatsPerBar) + 1,
        accent: beatInBar === 0,
      },
    };
  }
}

// ------------------------------------------------------------- tap tempo

/** Janela do tap tempo: pausa maior que isto recomeça a contagem. */
export const TAP_RESET_MS = 2000;

/** Toques válidos (descarta os de antes de uma pausa longa). */
export function pruneTaps(taps: readonly number[], nowMs: number): number[] {
  const recent = taps.filter((tap) => nowMs - tap <= TAP_RESET_MS * 4);
  const last = recent[recent.length - 1];
  if (last !== undefined && nowMs - last > TAP_RESET_MS) return [];
  // Só os toques desde a última pausa longa contam.
  let start = 0;
  for (let i = 1; i < recent.length; i += 1) {
    if (recent[i] - recent[i - 1] > TAP_RESET_MS) start = i;
  }
  return recent.slice(start).slice(-8);
}

/** BPM do tap tempo (null com menos de 2 toques úteis). */
export function tapTempoBpm(taps: readonly number[]): number | null {
  if (taps.length < 2) return null;
  const intervals: number[] = [];
  for (let i = 1; i < taps.length; i += 1) intervals.push(taps[i] - taps[i - 1]);
  const { bpm } = bpmFromIntervals(intervals);
  if (bpm === null) return null;
  return Math.min(AUDIO_LIMITS.bpm.max, Math.max(AUDIO_LIMITS.bpm.min, bpm));
}

// -------------------------------------------------------------- calibração

export interface CalibrationResult {
  sensitivity: number;
  gain: number;
  /** Limiar que a calibração mira (energia de graves). */
  targetThreshold: number;
  /** Pico mediano das batidas captadas. */
  medianPeak: number;
  /** Qualidade da amostra: "boa" com picos claros acima do ruído. */
  quality: "boa" | "fraca" | "ruidosa";
  message: string;
}

/**
 * Calibração assistida: a partir dos picos de grave captados enquanto
 * o operador toca o bumbo e do ruído de fundo, sugere sensibilidade
 * (e ganho, se o sinal chega fraco) para o limiar ficar entre o ruído
 * e o bumbo — nem disparo falso, nem batida perdida.
 */
export function calibrateFromPeaks(input: {
  peaks: readonly number[];
  noiseFloor: number;
}): CalibrationResult | null {
  const peaks = input.peaks
    .filter((peak) => Number.isFinite(peak) && peak > 0)
    .sort((a, b) => a - b);
  if (peaks.length < 3) return null;
  const medianPeak = peaks[Math.floor(peaks.length / 2)];
  const noise = Math.max(0, Math.min(1, input.noiseFloor));
  // Sinal fraco: sobe o ganho para o bumbo chegar perto de 0,55.
  const gain =
    medianPeak < 0.3
      ? Math.min(AUDIO_LIMITS.gain.max, Math.max(1, 0.55 / medianPeak))
      : 1;
  const scaledPeak = medianPeak * gain;
  const scaledNoise = noise * gain;
  // Limiar a 45% do caminho entre ruído e bumbo.
  const targetThreshold = scaledNoise + (scaledPeak - scaledNoise) * 0.45;
  const sensitivity = Math.min(
    2.5,
    Math.max(
      0.5,
      (scaledNoise * 1.45 + 0.06) / Math.max(0.02, targetThreshold),
    ),
  );
  const separation = medianPeak > 0 ? noise / medianPeak : 1;
  const quality: CalibrationResult["quality"] =
    separation > 0.6 ? "ruidosa" : medianPeak < 0.18 ? "fraca" : "boa";
  const message =
    quality === "boa"
      ? "Calibração boa: o bumbo se destaca do ruído de fundo."
      : quality === "fraca"
        ? "Sinal fraco: aproxime o microfone do bumbo ou suba o ganho da mesa; o ganho foi ajustado para compensar."
        : "Muito ruído de fundo em relação ao bumbo: aproxime o microfone do bumbo ou use a entrada de linha da mesa.";
  return {
    sensitivity: Math.round(sensitivity * 10) / 10,
    gain: Math.round(gain * 10) / 10,
    targetThreshold,
    medianPeak,
    quality,
    message,
  };
}

// ------------------------------------------------- reação e sincronização

/**
 * Intensidade final de cada modo de reação numa saída:
 * tema × operador × intensidade do pulso do tema × fator da saída.
 * Padrões (tudo 1, telão) reproduzem o visual aprovado; transmissão/
 * celular nascem em 0 e só reagem se o operador subir.
 */
export function resolveReaction(input: {
  themeReaction?: ReactionSettings | null;
  audio: ProjectionAudio;
  role: OutputRole;
  pulseIntensity: number;
}): ReactionSettings {
  const theme = normalizeReactionSettings(input.themeReaction ?? undefined);
  const operator = normalizeReactionSettings(input.audio.reaction);
  const outputFactor = clampNumber(
    input.audio.outputIntensity[input.role],
    DEFAULT_AUDIO_SETTINGS.outputIntensity[input.role],
    AUDIO_LIMITS.outputIntensity.min,
    AUDIO_LIMITS.outputIntensity.max,
  );
  const base =
    clampNumber(input.pulseIntensity, 1, 0, 1.5) * outputFactor;
  const result = { ...DEFAULT_REACTION };
  for (const key of REACTION_KEYS) {
    result[key] = Math.min(2, theme[key] * operator[key] * base);
  }
  return result;
}

/** Tempos por compasso de um compasso cadastrado ("6/8" → 6). */
export function beatsPerBarFromTimeSignature(
  timeSignature: string | undefined,
  fallback: number,
): number {
  const match = /^(\d{1,2})\s*\/\s*\d{1,2}$/.exec(timeSignature?.trim() ?? "");
  if (!match) return fallback;
  return clampNumber(
    Number(match[1]),
    fallback,
    AUDIO_LIMITS.beatsPerBar.min,
    AUDIO_LIMITS.beatsPerBar.max,
    true,
  );
}

/**
 * BPM de referência do metrônomo/demo: o da música atual quando
 * cadastrado e a opção está ligada; senão o BPM manual do operador.
 */
export function referenceBpm(input: {
  songBpm?: number;
  manualBpm: number;
  useSongBpm: boolean;
}): { bpm: number; fromSong: boolean } {
  const manual = clampNumber(
    input.manualBpm,
    96,
    AUDIO_LIMITS.bpm.min,
    AUDIO_LIMITS.bpm.max,
    true,
  );
  if (
    input.useSongBpm &&
    typeof input.songBpm === "number" &&
    Number.isFinite(input.songBpm) &&
    input.songBpm >= AUDIO_LIMITS.bpm.min &&
    input.songBpm <= AUDIO_LIMITS.bpm.max
  ) {
    return { bpm: Math.round(input.songBpm), fromSong: true };
  }
  return { bpm: manual, fromSong: false };
}

/**
 * Avanço automático pode andar agora? Só ligado pelo operador, só
 * dentro da música (nunca troca de música/item sozinho), nunca com o
 * telão calado/congelado e só ao fechar os compassos da frase.
 */
export function shouldAutoAdvance(input: {
  enabled: boolean;
  barsElapsed: number;
  barsPerPhrase: number;
  isLastPhrase: boolean;
  suppressed: boolean;
  directMode: boolean;
}): boolean {
  return (
    input.enabled &&
    input.directMode &&
    !input.suppressed &&
    !input.isLastPhrase &&
    input.barsElapsed >= Math.max(1, input.barsPerPhrase)
  );
}

/** Rótulo curto do tempo para o retorno do palco ("72 BPM · compasso 3 · tempo 2/4"). */
export function tempoLabel(
  tempo: TempoInfo | null | undefined,
  options: { showTempo: boolean; showBar: boolean },
): string | null {
  if (!tempo) return null;
  const parts: string[] = [];
  if (options.showTempo && tempo.bpm !== null) parts.push(`${tempo.bpm} BPM`);
  if (options.showBar) {
    parts.push(`compasso ${tempo.bar} · tempo ${tempo.beatInBar + 1}/${tempo.beatsPerBar}`);
  }
  return parts.length > 0 ? parts.join(" · ") : null;
}
