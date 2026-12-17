import assert from "node:assert/strict";
import test from "node:test";
import { createBackup, parseBackup, serializeBackup } from "../lib/backup";
import {
  BeatDetector,
  DEFAULT_AUDIO_SETTINGS,
  bandLevelsFromSpectrum,
  bassDominance,
  beatsPerBarFromTimeSignature,
  bpmFromIntervals,
  calibrateFromPeaks,
  detectorConfigFromSettings,
  normalizeAudioSettings,
  normalizeProjectionAudio,
  projectionAudioFromSettings,
  pruneTaps,
  referenceBpm,
  resolveReaction,
  shouldAutoAdvance,
  tapTempoBpm,
  tempoLabel,
  type BandLevels,
  type BeatDetectorConfig,
} from "../lib/beat-detector";
import { DEFAULT_LIVE_COMMANDS, audioStatusLabel, resolveLiveState } from "../lib/operator";
import {
  DEFAULT_SETTINGS,
  clampSettings,
  parseLocalStateMessage,
  parseProjectionMessage,
  parseProjectionState,
  settingsSchema,
} from "../lib/schemas";
import { BUILTIN_THEMES, normalizeResolvedTheme } from "../lib/theme-studio";
import type { ProjectionState } from "../lib/types";

/**
 * Áudio reativo e sincronização musical (Fase 9): detector puro com
 * sinais sintéticos, limiar adaptativo, BPM/confiança, tap tempo,
 * calibração, reação por modo/saída, migração de configurações e
 * estado v6 retrocompatível. Áudio real só homologa no culto.
 */

const CONFIG: BeatDetectorConfig = {
  sensitivity: 1,
  gain: 1,
  minIntervalMs: 180,
  bassDominance: 0.34,
  adaptiveThreshold: true,
  beatsPerBar: 4,
};

const SILENCE: BandLevels = { bass: 0.03, mid: 0.02, high: 0.01 };
const KICK: BandLevels = { bass: 0.85, mid: 0.25, high: 0.1 };

/** Alimenta o detector a cada 25 ms; `signal(t)` decide as faixas. */
function feed(
  detector: BeatDetector,
  durationMs: number,
  signal: (atMs: number) => BandLevels,
) {
  const beats = [];
  for (let at = 0; at <= durationMs; at += 25) {
    const beat = detector.push(signal(at), at);
    if (beat) beats.push({ at, ...beat });
  }
  return beats;
}

function kicksEvery(intervalMs: number, count: number, startMs = 500) {
  const times = new Set(
    Array.from({ length: count }, (_, i) => startMs + i * intervalMs),
  );
  return (at: number) => (times.has(at) ? KICK : SILENCE);
}

// ---------------------------------------------------------------- detector

test("detector: batidas regulares viram pulso com BPM e acento no tempo 1", () => {
  const detector = new BeatDetector(CONFIG);
  const beats = feed(detector, 5000, kicksEvery(500, 9));
  assert.equal(beats.length, 9);
  const last = beats[beats.length - 1];
  assert.equal(last.tempo.bpm, 120);
  assert.ok(last.tempo.confidence > 0.7, `confiança ${last.tempo.confidence}`);
  assert.deepEqual(
    beats.slice(0, 5).map((beat) => beat.tempo.accent),
    [true, false, false, false, true],
  );
  assert.equal(beats[4].tempo.bar, 2);
  assert.ok(beats.every((beat) => beat.strength > 0 && beat.strength <= 1));
});

test("detector: silêncio e ruído de fundo não disparam", () => {
  const detector = new BeatDetector(CONFIG);
  assert.equal(feed(detector, 3000, () => SILENCE).length, 0);
  const room = new BeatDetector(CONFIG);
  const beats = feed(room, 3000, () => ({ bass: 0.06, mid: 0.05, high: 0.04 }));
  assert.equal(beats.length, 0);
});

test("detector: voz sem graves é rejeitada pela dominância", () => {
  const detector = new BeatDetector(CONFIG);
  // Voz forte nos médios/agudos, grave fraco: nada de pulso.
  const voice = (at: number) =>
    at % 400 === 0
      ? { bass: 0.12, mid: 0.85, high: 0.45 }
      : { bass: 0.04, mid: 0.3, high: 0.15 };
  assert.equal(feed(detector, 4000, voice).length, 0);
  // Mesmo com grave acima do limiar, sem dominância não é bumbo.
  const loudVoice = new BeatDetector(CONFIG);
  const beats = feed(loudVoice, 4000, (at) =>
    at % 500 === 0
      ? { bass: 0.35, mid: 0.9, high: 0.5 }
      : SILENCE,
  );
  assert.equal(beats.length, 0);
  assert.ok(bassDominance(KICK) > 0.6);
  assert.ok(bassDominance({ bass: 0.12, mid: 0.85, high: 0.45 }) < 0.1);
});

test("detector: tempo mínimo entre batidas segura batidas rápidas demais", () => {
  const detector = new BeatDetector(CONFIG);
  const beats = feed(detector, 3000, kicksEvery(100, 25));
  for (let i = 1; i < beats.length; i += 1) {
    assert.ok(beats[i].at - beats[i - 1].at >= 180);
  }
  assert.ok(beats.length < 25);
});

test("detector: grave sustentado não redispara (borda de subida)", () => {
  const detector = new BeatDetector(CONFIG);
  const beats = feed(detector, 3000, (at) =>
    at < 250 ? SILENCE : { bass: 0.8, mid: 0.2, high: 0.05 },
  );
  assert.equal(beats.length, 1);
});

test("detector: limiar adaptativo acompanha ambiente ruidoso e ainda ouve o bumbo", () => {
  const detector = new BeatDetector(CONFIG);
  const ambient: BandLevels = { bass: 0.25, mid: 0.1, high: 0.05 };
  const ambientBeats = feed(detector, 6000, () => ambient);
  // No máximo o disparo inicial, até a linha de base subir.
  assert.ok(ambientBeats.length <= 1, `disparos no ambiente: ${ambientBeats.length}`);
  assert.ok(detector.snapshot().baseline > 0.15);
  assert.ok(detector.threshold() > 0.25);
  // Bumbo forte sobre o ambiente continua detectado.
  const kick = detector.push({ bass: 0.95, mid: 0.3, high: 0.1 }, 6500);
  assert.ok(kick);
});

test("detector: sensibilidade e ganho ajustáveis resgatam bumbo fraco", () => {
  const weak = (at: number) =>
    at % 500 === 0 && at > 0
      ? { bass: 0.07, mid: 0.03, high: 0.01 }
      : SILENCE;
  assert.equal(feed(new BeatDetector(CONFIG), 3000, weak).length, 0);
  const sensitive = new BeatDetector({ ...CONFIG, sensitivity: 2 });
  assert.ok(feed(sensitive, 3000, weak).length >= 4);
  const gained = new BeatDetector({ ...CONFIG, gain: 2.5 });
  assert.ok(feed(gained, 3000, weak).length >= 4);
});

test("detector: pausa longa zera a estimativa de BPM", () => {
  const detector = new BeatDetector(CONFIG);
  feed(detector, 3000, kicksEvery(500, 5));
  assert.equal(detector.snapshot().bpm, 120);
  feed(detector, 9000, () => SILENCE);
  const beat = detector.push(KICK, 9500);
  assert.ok(beat);
  assert.equal(beat.tempo.bpm, null);
});

test("faixas: espectro sintético separa graves, médios e agudos", () => {
  const data = new Uint8Array(1024);
  // 48 kHz / 2048 ≈ 23,4 Hz por bin: graves ≈ bins 2–6.
  for (let i = 1; i <= 7; i += 1) data[i] = 255;
  const bands = bandLevelsFromSpectrum(data, 48000, 2048);
  assert.ok(bands.bass > 0.8);
  assert.ok(bands.mid < 0.05); // bin de borda entre as faixas
  assert.equal(bands.high, 0);
  assert.deepEqual(bandLevelsFromSpectrum(data, 0, 0), {
    bass: 0,
    mid: 0,
    high: 0,
  });
});

// --------------------------------------------------------------------- BPM

test("BPM: mediana dos intervalos com confiança por regularidade", () => {
  assert.deepEqual(bpmFromIntervals([]), { bpm: null, confidence: 0 });
  const regular = bpmFromIntervals([500, 500, 500, 500]);
  assert.equal(regular.bpm, 120);
  assert.ok(regular.confidence > 0.9);
  const irregular = bpmFromIntervals([400, 700, 450, 650]);
  assert.ok(irregular.confidence < regular.confidence);
  // Intervalos absurdos são ignorados.
  assert.equal(bpmFromIntervals([50, 5000]).bpm, null);
});

test("tap tempo: toques regulares medem o BPM e pausa recomeça", () => {
  assert.equal(tapTempoBpm([0]), null);
  assert.equal(tapTempoBpm([0, 600, 1200, 1800]), 100);
  assert.deepEqual(pruneTaps([0, 600, 1200], 5000), []);
  assert.deepEqual(pruneTaps([0, 600, 5000, 5600], 5600), [5000, 5600]);
});

// -------------------------------------------------------------- calibração

test("calibração: picos claros sugerem sensibilidade entre ruído e bumbo", () => {
  const result = calibrateFromPeaks({
    peaks: [0.55, 0.62, 0.58, 0.66, 0.6],
    noiseFloor: 0.05,
  });
  assert.ok(result);
  assert.equal(result.quality, "boa");
  assert.equal(result.gain, 1);
  // Limiar resultante fica acima do ruído e abaixo do bumbo.
  const threshold = (0.05 * 1.45 + 0.06) / result.sensitivity;
  assert.ok(threshold > 0.05 && threshold < 0.55);
});

test("calibração: sinal fraco sobe o ganho; ruído alto avisa; pouco pico não calibra", () => {
  const weak = calibrateFromPeaks({ peaks: [0.1, 0.12, 0.11, 0.13], noiseFloor: 0.02 });
  assert.ok(weak);
  assert.ok(weak.gain > 2);
  assert.equal(weak.quality, "fraca");
  const noisy = calibrateFromPeaks({ peaks: [0.5, 0.55, 0.52], noiseFloor: 0.4 });
  assert.ok(noisy);
  assert.equal(noisy.quality, "ruidosa");
  assert.equal(calibrateFromPeaks({ peaks: [0.6, 0.6], noiseFloor: 0.05 }), null);
});

// ------------------------------------------------------- reação e saídas

test("reação: padrões preservam o visual (telão pleno, transmissão/celular desligados)", () => {
  const audio = projectionAudioFromSettings(DEFAULT_AUDIO_SETTINGS);
  assert.deepEqual(
    resolveReaction({ themeReaction: undefined, audio, role: "main", pulseIntensity: 1 }),
    { light: 1, halo: 1, particles: 1, beams: 1, wordGlow: 1 },
  );
  const stream = resolveReaction({ audio, role: "stream", pulseIntensity: 1 });
  assert.ok(Object.values(stream).every((value) => value === 0));
  const mobile = resolveReaction({ audio, role: "mobile", pulseIntensity: 1 });
  assert.ok(Object.values(mobile).every((value) => value === 0));
  const stage = resolveReaction({ audio, role: "stage", pulseIntensity: 1 });
  assert.equal(stage.light, 0.3);
});

test("reação: tema × operador × pulso do tema combinam por modo", () => {
  const audio = normalizeProjectionAudio({
    reaction: { light: 0.5, halo: 1, particles: 0, beams: 1.5, wordGlow: 1 },
    outputIntensity: { main: 1, stage: 0.5, stream: 0.2, mobile: 0 },
  });
  const resolved = resolveReaction({
    themeReaction: { light: 1, halo: 0.5, particles: 1, beams: 1, wordGlow: 2 },
    audio,
    role: "stage",
    pulseIntensity: 1.2,
  });
  assert.equal(resolved.light, 0.5 * 1 * 1.2 * 0.5);
  assert.equal(resolved.halo, 1 * 0.5 * 1.2 * 0.5);
  assert.equal(resolved.particles, 0);
  assert.ok(resolved.wordGlow <= 2); // teto de segurança
});

test("tema: embutidos reagem 100% e tema antigo sem reação ganha padrão", () => {
  assert.ok(
    BUILTIN_THEMES.every(
      (theme) =>
        theme.reaction?.light === 1 &&
        theme.reaction?.halo === 1 &&
        theme.reaction?.particles === 1 &&
        theme.reaction?.beams === 1 &&
        theme.reaction?.wordGlow === 1,
    ),
  );
  const old = { ...BUILTIN_THEMES[0], reaction: undefined };
  assert.equal(normalizeResolvedTheme(old)?.reaction?.light, 1);
  const clamped = normalizeResolvedTheme({
    ...BUILTIN_THEMES[0],
    reaction: { light: 9, halo: -1, particles: "x" },
  });
  assert.equal(clamped?.reaction?.light, 1.5);
  assert.equal(clamped?.reaction?.halo, 0);
  assert.equal(clamped?.reaction?.particles, 1);
});

// --------------------------------------------------------- sincronização

test("sincronização: BPM da música é referência; manual é reserva", () => {
  assert.deepEqual(
    referenceBpm({ songBpm: 72, manualBpm: 96, useSongBpm: true }),
    { bpm: 72, fromSong: true },
  );
  assert.deepEqual(
    referenceBpm({ songBpm: 72, manualBpm: 96, useSongBpm: false }),
    { bpm: 96, fromSong: false },
  );
  assert.deepEqual(
    referenceBpm({ songBpm: undefined, manualBpm: 96, useSongBpm: true }),
    { bpm: 96, fromSong: false },
  );
  assert.equal(beatsPerBarFromTimeSignature("6/8", 4), 6);
  assert.equal(beatsPerBarFromTimeSignature("3/4", 4), 3);
  assert.equal(beatsPerBarFromTimeSignature(undefined, 4), 4);
  assert.equal(beatsPerBarFromTimeSignature("compasso", 4), 4);
});

test("avanço automático: só ligado, no direto, dentro da música e sem supressão", () => {
  const base = {
    enabled: true,
    barsElapsed: 2,
    barsPerPhrase: 2,
    isLastPhrase: false,
    suppressed: false,
    directMode: true,
  };
  assert.equal(shouldAutoAdvance(base), true);
  assert.equal(shouldAutoAdvance({ ...base, enabled: false }), false);
  assert.equal(shouldAutoAdvance({ ...base, barsElapsed: 1 }), false);
  assert.equal(shouldAutoAdvance({ ...base, isLastPhrase: true }), false);
  assert.equal(shouldAutoAdvance({ ...base, suppressed: true }), false);
  assert.equal(shouldAutoAdvance({ ...base, directMode: false }), false);
  // Padrão de fábrica: desligado.
  assert.equal(DEFAULT_AUDIO_SETTINGS.autoAdvanceEnabled, false);
});

test("retorno do palco: rótulo de BPM/compasso respeita as opções", () => {
  const tempo = {
    bpm: 72,
    confidence: 0.9,
    beatInBar: 1,
    beatsPerBar: 4,
    bar: 3,
    accent: false,
  };
  assert.equal(
    tempoLabel(tempo, { showTempo: true, showBar: true }),
    "72 BPM · compasso 3 · tempo 2/4",
  );
  assert.equal(tempoLabel(tempo, { showTempo: true, showBar: false }), "72 BPM");
  assert.equal(tempoLabel(tempo, { showTempo: false, showBar: false }), null);
  assert.equal(tempoLabel(null, { showTempo: true, showBar: true }), null);
});

// ------------------------------------------------- modelo evolutivo/migração

test("configuração de áudio: migração e clamp campo a campo", () => {
  assert.deepEqual(normalizeAudioSettings(undefined), DEFAULT_AUDIO_SETTINGS);
  const broken = normalizeAudioSettings({
    inputKind: "line",
    deviceId: "  mesa-usb  ",
    gain: 99,
    minIntervalMs: 10,
    bassDominance: 2,
    beatsPerBar: 99,
    reaction: { light: -1, halo: 9 },
    outputIntensity: { stream: 5 },
    autoAdvanceBars: 0,
  });
  assert.equal(broken.inputKind, "line");
  assert.equal(broken.deviceId, "mesa-usb");
  assert.equal(broken.gain, 3);
  assert.equal(broken.minIntervalMs, 100);
  assert.equal(broken.bassDominance, 0.9);
  assert.equal(broken.beatsPerBar, 12);
  assert.equal(broken.reaction.light, 0);
  assert.equal(broken.reaction.halo, 1.5);
  assert.equal(broken.outputIntensity.stream, 1);
  assert.equal(broken.outputIntensity.main, 1);
  assert.equal(broken.autoAdvanceBars, 1);
});

test("Settings antigo sem audio ganha padrões e preserva o legado", () => {
  const clamped = clampSettings({
    themeIndex: 1,
    wordMs: 420,
    bpm: 120,
    sensitivity: 1.5,
    pulseMode: "mic",
  });
  assert.equal(clamped.bpm, 120);
  assert.equal(clamped.sensitivity, 1.5);
  assert.equal(clamped.pulseMode, "mic");
  assert.deepEqual(clamped.audio, DEFAULT_AUDIO_SETTINGS);
});

test("schema: cliente antigo sem audio entrega undefined (nuvem preserva)", () => {
  const legacy = { ...DEFAULT_SETTINGS } as Record<string, unknown>;
  delete legacy.audio;
  delete legacy.defaultThemeId;
  delete legacy.customThemes;
  const parsed = settingsSchema.safeParse(legacy);
  assert.ok(parsed.success);
  assert.equal(parsed.data.audio, undefined);
  const current = settingsSchema.safeParse(DEFAULT_SETTINGS);
  assert.ok(current.success);
  assert.deepEqual(current.data.audio, DEFAULT_AUDIO_SETTINGS);
});

test("detector a partir das Settings (sensibilidade legada + audio)", () => {
  const config = detectorConfigFromSettings({
    sensitivity: 1.5,
    audio: { ...DEFAULT_AUDIO_SETTINGS, gain: 2, beatsPerBar: 3 },
    beatsPerBar: 6,
  });
  assert.equal(config.sensitivity, 1.5);
  assert.equal(config.gain, 2);
  assert.equal(config.beatsPerBar, 6); // compasso da música manda
});

function baseState(patch: Partial<ProjectionState> = {}): ProjectionState {
  return {
    version: 5,
    phrase: "Frase",
    nextPhrase: "Próxima",
    songTitle: "Música",
    themeIndex: 0,
    wordMs: 420,
    emergency: false,
    phraseKey: "chave",
    updatedAt: 1,
    ...patch,
  };
}

test("estado v5 antigo ganha reação padrão e normaliza para v7", () => {
  const parsed = parseProjectionState(baseState());
  assert.ok(parsed);
  assert.equal(parsed.version, 14); // adendo D33: estado normaliza para v14
  assert.equal(parsed.audio?.outputIntensity.main, 1);
  assert.equal(parsed.audio?.outputIntensity.stream, 0);
  assert.equal(parsed.audio?.showStageTempo, true);
});

test("estado v6 carrega reação saneada; pulso carrega tempo (antigo sem tempo vale)", () => {
  const parsed = parseProjectionState(
    baseState({
      version: 6,
      audio: {
        reaction: { light: 9, halo: 1, particles: 1, beams: 1, wordGlow: 1 },
        outputIntensity: { main: 1, stage: 0.5, stream: 0, mobile: 0 },
        showStageTempo: true,
        showStageBar: true,
      },
    }),
  );
  assert.equal(parsed?.audio?.reaction.light, 1.5);
  assert.equal(parsed?.audio?.showStageBar, true);

  const pulse = parseProjectionMessage({
    type: "pulse",
    strength: 0.8,
    tempo: {
      bpm: 72,
      confidence: 0.9,
      beatInBar: 0,
      beatsPerBar: 4,
      bar: 2,
      accent: true,
    },
  });
  assert.equal(pulse?.type, "pulse");
  if (pulse?.type === "pulse") assert.equal(pulse.tempo?.bpm, 72);
  const oldPulse = parseProjectionMessage({ type: "pulse", strength: 0.5 });
  assert.equal(oldPulse?.type, "pulse");
});

test("reação vale na hora mesmo congelado (preferência, não conteúdo)", () => {
  const audio = normalizeProjectionAudio({
    outputIntensity: { main: 1, stage: 1, stream: 0, mobile: 0 },
  });
  const resolved = resolveLiveState({
    preview: baseState({ phrase: "Prévia" }),
    live: baseState({ phrase: "Ao vivo" }),
    mode: "preview",
    commands: { ...DEFAULT_LIVE_COMMANDS, frozen: true },
    audio,
  });
  assert.equal(resolved.phrase, "Ao vivo");
  assert.equal(resolved.audio?.outputIntensity.stage, 1);
  assert.equal(resolved.version, 14); // adendo D33: estado normaliza para v14
});

test("mensagem entre abas: aba antiga sinaliza audioAbsent", () => {
  const settings = { ...DEFAULT_SETTINGS } as Record<string, unknown>;
  delete settings.audio;
  const message = parseLocalStateMessage({
    type: "local-state",
    originId: "aba-antiga",
    songs: [],
    setlist: [],
    settings,
    sentAt: 1,
    services: [],
    activeServiceId: null,
  });
  assert.ok(message);
  assert.equal(message.audioAbsent, true);
  assert.deepEqual(message.settings.audio, DEFAULT_AUDIO_SETTINGS);
});

test("backup v5 preserva áudio; backup v4 sem áudio importa com padrões", () => {
  const settings = {
    ...DEFAULT_SETTINGS,
    pulseMode: "mic" as const,
    audio: {
      ...DEFAULT_AUDIO_SETTINGS,
      inputKind: "line" as const,
      deviceId: "mesa-usb",
      gain: 1.8,
    },
  };
  const file = createBackup({
    songs: [],
    setlist: [],
    settings,
    services: [],
    activeServiceId: null,
  });
  assert.equal(file.version, 11); // Fase 19: backup v11
  const restored = parseBackup(serializeBackup({
    songs: [],
    setlist: [],
    settings,
    services: [],
    activeServiceId: null,
  }));
  assert.ok(restored.ok);
  if (restored.ok) {
    assert.equal(restored.data.settings.audio.inputKind, "line");
    assert.equal(restored.data.settings.audio.deviceId, "mesa-usb");
    assert.equal(restored.data.settings.audio.gain, 1.8);
  }

  const oldFile = JSON.parse(JSON.stringify(file)) as Record<string, unknown>;
  oldFile.version = 4;
  // Arquivo antigo de verdade não tinha soma/origem/tipo (Fase 19).
  delete oldFile.checksum;
  delete oldFile.origin;
  delete oldFile.kind;
  const oldSettings = oldFile.settings as Record<string, unknown>;
  delete oldSettings.audio;
  const oldRestored = parseBackup(oldFile);
  assert.ok(oldRestored.ok);
  if (oldRestored.ok) {
    assert.deepEqual(oldRestored.data.settings.audio, DEFAULT_AUDIO_SETTINGS);
    assert.equal(oldRestored.data.settings.pulseMode, "mic");
  }
});

test("indicador de áudio: linha da mesa e BPM no rótulo", () => {
  assert.equal(
    audioStatusLabel({ mode: "mic", micActive: true, micError: null, inputKind: "line", bpm: 72 }),
    "Linha da mesa ouvindo · 72 BPM",
  );
  assert.equal(
    audioStatusLabel({ mode: "demo", micActive: false, micError: null, bpm: 96 }),
    "Metrônomo · 96 BPM",
  );
  assert.equal(
    audioStatusLabel({ mode: "mic", micActive: false, micError: "x", inputKind: "line" }),
    "Linha da mesa sem acesso",
  );
});
