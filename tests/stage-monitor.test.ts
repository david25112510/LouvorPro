import assert from "node:assert/strict";
import { test } from "node:test";
import { createBackup, parseBackup } from "../lib/backup";
import { resolveLiveState, DEFAULT_LIVE_COMMANDS } from "../lib/operator";
import {
  clampSettings,
  DEFAULT_SETTINGS,
  parseLocalStateMessage,
  parseProjectionState,
  parseStoredSnapshot,
  settingsSchema,
} from "../lib/schemas";
import {
  activeStageMessage,
  createStageMessage,
  defaultStageMonitorSettings,
  formatElapsed,
  formatEstimate,
  IDLE_SERVICE_TIMER,
  isOvertime,
  itemElapsedMs,
  mergeStageProjection,
  normalizeQuickMessages,
  normalizeServiceTimer,
  normalizeStageMessage,
  normalizeStageMonitorSettings,
  normalizeStageProjection,
  pauseServiceTimer,
  resetServiceTimer,
  serviceElapsedMs,
  stageMessageForRole,
  stageMessageRemainingSec,
  startServiceTimer,
  syncTimerItem,
  withStageMonitorSettings,
} from "../lib/stage-monitor";
import type { ProjectionState } from "../lib/types";

/**
 * Fase 11 da evolução — monitor de retorno do palco profissional.
 * Lógica pura: cronômetro por timestamp, expiração de mensagens,
 * layouts/config clamp e migração, isolamento da mensagem do palco
 * das outras saídas e retrocompatibilidade do ProjectionState v8.
 * Homologação com monitor real segue para o piloto.
 */

const T0 = 1_700_000_000_000;

function baseState(extra: Partial<ProjectionState> = {}): ProjectionState {
  return {
    version: 8,
    phrase: "Grande és, Senhor",
    nextPhrase: "Teu amor não falha",
    songTitle: "Grande És",
    section: "Verso 1",
    themeIndex: 0,
    wordMs: 420,
    emergency: false,
    phraseKey: "teste",
    updatedAt: T0,
    ...extra,
  };
}

// ---------------------------------------------------------- cronômetro

test("cronômetro: iniciar conta por timestamp; pausar congela; retomar soma", () => {
  const started = startServiceTimer(IDLE_SERVICE_TIMER, T0, "item-1");
  assert.equal(started.status, "running");
  assert.equal(serviceElapsedMs(started, T0 + 90_000), 90_000);
  assert.equal(itemElapsedMs(started, T0 + 90_000), 90_000);

  const paused = pauseServiceTimer(started, T0 + 90_000);
  assert.equal(paused.status, "paused");
  // Pausado não anda, mesmo muito depois.
  assert.equal(serviceElapsedMs(paused, T0 + 3_600_000), 90_000);
  assert.equal(itemElapsedMs(paused, T0 + 3_600_000), 90_000);

  const resumed = startServiceTimer(paused, T0 + 3_600_000, "item-1");
  assert.equal(serviceElapsedMs(resumed, T0 + 3_660_000), 150_000);
  assert.equal(itemElapsedMs(resumed, T0 + 3_660_000), 150_000);
});

test("cronômetro: trocar o item ao vivo zera só o item, culto continua", () => {
  const started = startServiceTimer(IDLE_SERVICE_TIMER, T0, "item-1");
  const switched = syncTimerItem(started, "item-2", T0 + 300_000);
  assert.equal(serviceElapsedMs(switched, T0 + 360_000), 360_000);
  assert.equal(itemElapsedMs(switched, T0 + 360_000), 60_000);
  // Mesmo item: nada muda (mesma referência, sem republicar à toa).
  assert.equal(syncTimerItem(switched, "item-2", T0 + 400_000), switched);
  // Pausado: troca o item e zera o acumulado dele.
  const paused = pauseServiceTimer(started, T0 + 120_000);
  const pausedSwitch = syncTimerItem(paused, "item-9", T0 + 200_000);
  assert.equal(pausedSwitch.itemId, "item-9");
  assert.equal(itemElapsedMs(pausedSwitch, T0 + 999_000), 0);
  assert.equal(serviceElapsedMs(pausedSwitch, T0 + 999_000), 120_000);
});

test("cronômetro: zerar volta ao parado; iniciar de novo conta do zero", () => {
  const started = startServiceTimer(IDLE_SERVICE_TIMER, T0, "item-1");
  const reset = resetServiceTimer("item-1");
  assert.equal(reset.status, "idle");
  assert.equal(serviceElapsedMs(reset, T0 + 600_000), 0);
  const again = startServiceTimer(reset, T0 + 600_000, "item-1");
  assert.equal(serviceElapsedMs(again, T0 + 630_000), 30_000);
  // Iniciar já rodando não reinicia a contagem.
  const doubleStart = startServiceTimer(started, T0 + 60_000, "item-1");
  assert.equal(serviceElapsedMs(doubleStart, T0 + 90_000), 90_000);
});

test("cronômetro: estouro só com estimativa; formato legível", () => {
  assert.equal(isOvertime(61_000, 60), true);
  assert.equal(isOvertime(60_000, 60), false);
  assert.equal(isOvertime(999_000_000, 0), false);
  assert.equal(isOvertime(999_000_000, undefined), false);
  assert.equal(formatElapsed(0), "00:00");
  assert.equal(formatElapsed(299_000), "04:59");
  assert.equal(formatElapsed(3_899_000), "1:04:59");
  assert.equal(formatElapsed(-5_000), "00:00");
  assert.equal(formatEstimate(2700), "de 45:00");
  assert.equal(formatEstimate(0), "");
  assert.equal(formatEstimate(undefined), "");
});

test("cronômetro vindo de fora saneia: quebrado vira parado/pausado seguro", () => {
  assert.equal(normalizeServiceTimer(undefined), undefined);
  assert.equal(normalizeServiceTimer("lixo"), undefined);
  const broken = normalizeServiceTimer({
    status: "running",
    accumulatedMs: -50,
    // sem runningSince: não pode contar do nada
    itemAccumulatedMs: "muito",
  });
  assert.equal(broken?.status, "paused");
  assert.equal(broken?.accumulatedMs, 0);
  assert.equal(broken?.itemAccumulatedMs, 0);
  const ok = normalizeServiceTimer({
    status: "running",
    accumulatedMs: 10_000,
    runningSince: T0,
    itemId: "item-1",
    itemAccumulatedMs: 5_000,
    itemRunningSince: T0,
  });
  assert.equal(ok && serviceElapsedMs(ok, T0 + 20_000), 30_000);
});

// ------------------------------------------------------------- mensagens

test("mensagem do palco: cria com expiração, expira sozinha sem travar", () => {
  const message = createStageMessage("  Repete o refrão  ", T0, 30);
  assert.ok(message);
  assert.equal(message.text, "Repete o refrão");
  assert.equal(message.expiresAt, T0 + 30_000);
  assert.equal(activeStageMessage(message, T0 + 29_999)?.text, "Repete o refrão");
  assert.equal(activeStageMessage(message, T0 + 30_000), null);
  assert.equal(activeStageMessage(message, T0 + 999_000), null);
  assert.equal(stageMessageRemainingSec(message, T0 + 10_500), 20);
  assert.equal(stageMessageRemainingSec(message, T0 + 99_000), 0);
  // Texto vazio não vira aviso; duração clampada para 5–300s.
  assert.equal(createStageMessage("   ", T0, 30), null);
  assert.equal(createStageMessage("oi", T0, 1)?.expiresAt, T0 + 5_000);
  assert.equal(createStageMessage("oi", T0, 99_999)?.expiresAt, T0 + 300_000);
});

test("mensagem vinda de fora saneia e tem teto de 5 minutos", () => {
  assert.equal(normalizeStageMessage(undefined), undefined);
  assert.equal(
    normalizeStageMessage({ text: "", sentAt: T0, expiresAt: T0 + 1000 }),
    undefined,
  );
  assert.equal(
    normalizeStageMessage({ text: "oi", sentAt: T0, expiresAt: T0 }),
    undefined,
  );
  const capped = normalizeStageMessage({
    id: "x",
    text: "  Fica aí  ",
    sentAt: T0,
    expiresAt: T0 + 86_400_000,
  });
  assert.equal(capped?.text, "Fica aí");
  assert.equal(capped?.expiresAt, T0 + 300_000);
});

test("ISOLAMENTO: mensagem do palco só é entregue à saída palco", () => {
  const message = createStageMessage("Sobe o tom", T0, 60);
  const state = baseState({
    stage: { ...normalizeStageProjection(undefined), message: message ?? undefined },
  });
  assert.equal(stageMessageForRole(state, "stage", T0 + 1000)?.text, "Sobe o tom");
  // Telão, transmissão e celular NUNCA veem o aviso da banda.
  assert.equal(stageMessageForRole(state, "main", T0 + 1000), null);
  assert.equal(stageMessageForRole(state, "stream", T0 + 1000), null);
  assert.equal(stageMessageForRole(state, "mobile", T0 + 1000), null);
  // Expirada, nem o palco vê.
  assert.equal(stageMessageForRole(state, "stage", T0 + 61_000), null);
  // Estado sem bloco do palco: ninguém vê nada.
  assert.equal(stageMessageForRole(baseState(), "stage", T0), null);
});

// ------------------------------------------------- layouts e configuração

test("configuração do retorno: padrões, clamp e migração tolerante", () => {
  const defaults = defaultStageMonitorSettings();
  assert.equal(defaults.layout, "letra");
  assert.ok(defaults.quickMessages.includes("Repete o refrão"));
  assert.ok(defaults.quickMessages.includes("Prepara a ceia"));

  // Dado antigo (sem o bloco) ganha padrões sem apagar o resto.
  const migrated = clampSettings({ themeIndex: 2, wordMs: 500 });
  assert.equal(migrated.themeIndex, 2);
  assert.equal(migrated.wordMs, 500);
  assert.equal(migrated.stageMonitor.layout, "letra");

  // Campo errado saneia sozinho; os demais sobrevivem.
  const clamped = normalizeStageMonitorSettings({
    layout: "diagonal",
    messageDurationSec: 99999,
    quickMessages: ["  Última vez ", "última vez", "", 42, "Sobe o tom"],
    showClock: false,
    showTimer: "sim",
  });
  assert.equal(clamped.layout, "letra");
  assert.equal(clamped.messageDurationSec, 300);
  assert.deepEqual(clamped.quickMessages, ["Última vez", "Sobe o tom"]);
  assert.equal(clamped.showClock, false);
  assert.equal(clamped.showTimer, true);

  // Layouts válidos passam; lista vazia de propósito é respeitada.
  for (const layout of ["letra", "letra-relogio", "relogio", "grade"] as const) {
    assert.equal(
      withStageMonitorSettings(defaults, { layout }).layout,
      layout,
    );
  }
  assert.deepEqual(normalizeQuickMessages([]), []);
  assert.deepEqual(
    normalizeQuickMessages(undefined),
    [...defaults.quickMessages],
  );
});

test("schema de preferências: cliente antigo não apaga o retorno (undefined)", () => {
  const base = {
    themeIndex: 0,
    wordMs: 420,
    bpm: 96,
    sensitivity: 1,
    pulseMode: "off",
  };
  const old = settingsSchema.parse(base);
  assert.equal(
    (old as { stageMonitor?: unknown }).stageMonitor,
    undefined,
  );
  const current = settingsSchema.parse({
    ...base,
    stageMonitor: { layout: "grade", quickMessages: ["Amém"] },
  });
  const parsed = (current as { stageMonitor?: { layout: string } })
    .stageMonitor;
  assert.equal(parsed?.layout, "grade");
});

test("aba antiga e snapshot antigo sinalizam stageAbsent (preservar atual)", () => {
  const message = parseLocalStateMessage({
    type: "local-state",
    originId: "aba-antiga",
    songs: [],
    setlist: [],
    settings: {
      themeIndex: 0,
      wordMs: 420,
      bpm: 96,
      sensitivity: 1,
      pulseMode: "off",
    },
    sentAt: T0,
  });
  assert.equal(message?.stageAbsent, true);

  const snapshot = parseStoredSnapshot({
    songs: [],
    setlist: [],
    settings: { themeIndex: 0 },
    updatedAt: new Date(T0).toISOString(),
  });
  assert.equal(snapshot?.stageAbsent, true);
  assert.equal(snapshot?.settings.stageMonitor.layout, "letra");
});

test("backup v8 carrega o retorno; backup antigo sinaliza ausência", () => {
  const settings = {
    ...DEFAULT_SETTINGS,
    stageMonitor: withStageMonitorSettings(DEFAULT_SETTINGS.stageMonitor, {
      layout: "relogio",
      quickMessages: ["Só a banda"],
      messageDurationSec: 45,
    }),
  };
  const file = createBackup({
    songs: [],
    setlist: [],
    settings,
    services: [],
    activeServiceId: null,
  });
  assert.equal(file.version, 11); // Fase 19: backup v11
  const parsed = parseBackup(JSON.stringify(file));
  assert.ok(parsed.ok);
  if (parsed.ok) {
    assert.equal(parsed.data.stageAbsent, false);
    assert.equal(parsed.data.settings.stageMonitor.layout, "relogio");
    assert.deepEqual(parsed.data.settings.stageMonitor.quickMessages, [
      "Só a banda",
    ]);
  }
  // Backup v6 (sem stageMonitor) continua importável e sinaliza.
  const old = JSON.parse(JSON.stringify(file)) as Record<string, unknown>;
  old.version = 6;
  // Arquivo antigo de verdade não tinha soma/origem/tipo (Fase 19).
  delete old.checksum;
  delete old.origin;
  delete old.kind;
  delete (old.settings as Record<string, unknown>).stageMonitor;
  const oldParsed = parseBackup(old);
  assert.ok(oldParsed.ok);
  if (oldParsed.ok) assert.equal(oldParsed.data.stageAbsent, true);
});

// ------------------------------------------- ProjectionState v8 e resolução

test("estado v8 carrega palco saneado; estado antigo ganha padrão seguro", () => {
  const message = createStageMessage("Última vez", T0, 30);
  const parsed = parseProjectionState({
    ...baseState(),
    stage: {
      layout: "grade",
      message,
      timer: startServiceTimer(IDLE_SERVICE_TIMER, T0, "item-1"),
      nextSection: "Refrão",
      nextItemTitle: "Santa ceia",
      musicalKey: "G",
      bpm: 72,
      estimatedItemSec: 300,
      estimatedTotalSec: 5400,
      campoInventado: "ignorado",
    },
  });
  assert.equal(parsed?.version, 14); // adendo D33: estado normaliza para v14
  assert.equal(parsed?.stage?.layout, "grade");
  assert.equal(parsed?.stage?.message?.text, "Última vez");
  assert.equal(parsed?.stage?.nextItemTitle, "Santa ceia");
  assert.equal(parsed?.stage?.musicalKey, "G");
  assert.equal(
    parsed?.stage?.timer && serviceElapsedMs(parsed.stage.timer, T0 + 60_000),
    60_000,
  );

  // Estado v7 (sem stage) continua válido e ganha o retorno padrão.
  const old = parseProjectionState({ ...baseState(), version: 7, stage: undefined });
  assert.equal(old?.version, 14); // adendo D33: estado normaliza para v14
  assert.equal(old?.stage?.layout, "letra");
  assert.equal(old?.stage?.message, undefined);
  assert.equal(old?.stage?.timer, undefined);

  // Bloco do palco quebrado não derruba o estado inteiro.
  const broken = parseProjectionState({
    ...baseState(),
    stage: { layout: "voando", message: { text: 42 }, bpm: "rápido" },
  });
  assert.equal(broken?.stage?.layout, "letra");
  assert.equal(broken?.stage?.message, undefined);
  assert.equal(broken?.stage?.bpm, undefined);
});

test("resolução ao vivo: mensagem/cronômetro imediatos, contexto do conteúdo", () => {
  const preview = baseState({
    phrase: "Frase da prévia",
    stage: {
      ...normalizeStageProjection(undefined),
      nextItemTitle: "Item da prévia",
    },
  });
  const live = baseState({
    phrase: "Frase ao vivo",
    stage: {
      ...normalizeStageProjection(undefined),
      nextItemTitle: "Item ao vivo",
      musicalKey: "D",
    },
  });
  const message = createStageMessage("Encerra suave", T0, 30) ?? undefined;
  const timer = startServiceTimer(IDLE_SERVICE_TIMER, T0, "item-1");
  const resolved = resolveLiveState({
    preview,
    live,
    mode: "preview", // sem enviar: conteúdo fica o ao vivo…
    commands: DEFAULT_LIVE_COMMANDS,
    stage: {
      settings: withStageMonitorSettings(defaultStageMonitorSettings(), {
        layout: "letra-relogio",
      }),
      message,
      timer,
    },
  });
  assert.equal(resolved.version, 14); // adendo D33: estado normaliza para v14
  assert.equal(resolved.phrase, "Frase ao vivo");
  // …mas layout/mensagem/cronômetro valem na hora (comando do operador).
  assert.equal(resolved.stage?.layout, "letra-relogio");
  assert.equal(resolved.stage?.message?.text, "Encerra suave");
  assert.equal(resolved.stage?.timer?.status, "running");
  // Contexto continua sendo o do conteúdo ao vivo.
  assert.equal(resolved.stage?.nextItemTitle, "Item ao vivo");
  assert.equal(resolved.stage?.musicalKey, "D");

  // Congelado também recebe aviso/cronômetro (segurança da banda),
  // sem trocar o conteúdo.
  const frozen = resolveLiveState({
    preview,
    live,
    mode: "direct",
    commands: { ...DEFAULT_LIVE_COMMANDS, frozen: true },
    stage: { settings: defaultStageMonitorSettings(), message, timer },
  });
  assert.equal(frozen.phrase, "Frase ao vivo");
  assert.equal(frozen.stage?.message?.text, "Encerra suave");
});

test("merge do palco sem parte imediata preserva o contexto saneado", () => {
  const merged = mergeStageProjection(
    { ...normalizeStageProjection(undefined), nextItemTitle: "Ceia" },
    undefined,
  );
  assert.equal(merged.nextItemTitle, "Ceia");
  assert.equal(merged.layout, "letra");
  assert.equal(merged.message, undefined);
});
