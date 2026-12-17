import assert from "node:assert/strict";
import { test } from "node:test";
import { applyBackup, parseBackup, serializeBackup } from "../lib/backup";
import { createSong, executionPhrases } from "../lib/library";
import { parseLyrics } from "../lib/lyrics";
import {
  ackOperation,
  createSyncOperation,
  emptySyncQueue,
  enqueueOperation,
  markOperationAttempt,
  nextDueOperation,
  pendingSummary,
  resolveConnectionState,
} from "../lib/offline";
import {
  applyLiveCommand,
  DEFAULT_LIVE_COMMANDS,
  resolveLiveState,
  type LiveCommands,
} from "../lib/operator";
import { buildPhraseKey } from "../lib/phraseKey";
import { resolveOperatorSession } from "../lib/recovery";
import {
  canDeviceAct,
  evaluateCommandAcceptance,
  evaluatePairingClaim,
  pairingCodeExpiry,
  shouldApplyCommand,
  transitionDevice,
  type RemoteDeviceState,
} from "../lib/remote";
import { DEFAULT_SETTINGS, parseProjectionState } from "../lib/schemas";
import {
  adjacentPlanIndex,
  createPlanItem,
  createServicePlan,
  firstAvailablePlanIndex,
  markServiceCompleted,
  songPlanItem,
  totalDurationSec,
} from "../lib/service-plan";
import {
  createStageMessage,
  defaultStageMonitorSettings,
  stageMessageForRole,
} from "../lib/stage-monitor";
import { streamViewModel } from "../lib/stream";
import type { ProjectionState, ServicePlan, Song } from "../lib/types";

/**
 * Fase 21 — cenários de ponta a ponta SIMULADOS sobre a lógica pura.
 *
 * Isto NÃO é homologação: não há navegador, projetor, rede da igreja,
 * celular, OBS nem bumbo aqui. O que estes testes provam é que a
 * sequência de decisões do culto (montar plano → projetar → trocar
 * frase/música → tela preta → mensagem de palco isolada → queda de
 * internet → fechar/reabrir → restaurar backup → parear remoto →
 * encerrar) se comporta sobre o estado, na ordem em que o operador a
 * vive. O roteiro com equipamento real é docs/PILOT.md.
 */

const NOW = "2026-12-20T18:00:00.000Z";
const T0 = Date.parse(NOW);

function song(id: string, title: string, lyrics: string): Song {
  return createSong(
    { id, title, artist: "Ministério Exemplo", phrases: parseLyrics(lyrics), durationSec: 240 },
    NOW,
  );
}

const songA = song("musica-a", "Manhã raiando", "[Verso]\nQuando a noite tentou\nMe calar de vez\n[Refrão]\nLevanta, minha alma\nCanta outra vez");
const songB = song("musica-b", "Rio que corre", "[Verso]\nRio que corre sereno\n[Refrão]\nLeva meu coração");
const songs = [songA, songB];

function plan(): ServicePlan {
  return createServicePlan(
    {
      id: "culto-domingo",
      name: "Culto de domingo",
      date: "2026-12-20",
      time: "18:00",
      items: [
        createPlanItem({ id: "item-contagem", type: "countdown", title: "Começamos já", durationSec: 300 }),
        songPlanItem(songA),
        createPlanItem({ id: "item-palavra", type: "bible", title: "Leitura", bibleReference: "Salmos 23:1" }),
        songPlanItem(songB),
        createPlanItem({ id: "item-preta", type: "black", title: "Momento de oração" }),
      ],
    },
    NOW,
  );
}

/** Estado de prévia como o operador montaria para uma frase da música. */
function previewFor(current: Song, phraseIndex: number, seq: number): ProjectionState {
  const phrases = executionPhrases(current);
  const phrase = phrases[phraseIndex];
  const next = phrases[phraseIndex + 1];
  return {
    version: 11,
    phrase: phrase.text,
    nextPhrase: next?.text ?? "",
    songTitle: current.title,
    songId: current.id,
    section: phrase.section,
    themeIndex: 0,
    wordMs: 420,
    emergency: false,
    phraseKey: buildPhraseKey({
      songId: current.id,
      phraseIndex,
      phraseText: phrase.text,
      nextPhraseText: next?.text,
    }),
    updatedAt: T0 + seq * 1000,
    seq,
    session: "operador-simulado",
    displayMode: "content",
    frozen: false,
    animationsPaused: false,
  };
}

test("culto completo simulado: plano, frases, troca de música, preta e encerramento", () => {
  const service = plan();
  assert.equal(firstAvailablePlanIndex(service.items, songs), 0);
  assert.ok(totalDurationSec(service, songs) >= 300 + 240 + 240);

  // Contagem → música A: navegação pula nada disponível, na ordem.
  const songAIndex = adjacentPlanIndex(service.items, 0, 1, songs);
  assert.equal(songAIndex, 1);

  // Projetar frase a frase no modo direto; cada troca muda a chave.
  let commands: LiveCommands = DEFAULT_LIVE_COMMANDS;
  let live = resolveLiveState({
    preview: previewFor(songA, 0, 1),
    live: previewFor(songA, 0, 0),
    mode: "direct",
    commands,
  });
  assert.equal(live.phrase, "Quando a noite tentou");
  const firstKey = live.phraseKey;
  live = resolveLiveState({
    preview: previewFor(songA, 2, 2),
    live,
    mode: "direct",
    commands,
  });
  assert.equal(live.phrase, "Levanta, minha alma");
  assert.equal(live.section, "Refrão");
  assert.notEqual(live.phraseKey, firstKey);

  // Leitura bíblica e música B pela navegação do plano.
  assert.equal(adjacentPlanIndex(service.items, 1, 1, songs), 2);
  assert.equal(adjacentPlanIndex(service.items, 2, 1, songs), 3);
  live = resolveLiveState({
    preview: previewFor(songB, 0, 3),
    live,
    mode: "direct",
    commands,
  });
  assert.equal(live.songTitle, "Rio que corre");

  // Momento de oração: tela preta imediata limpa também a transmissão.
  commands = applyLiveCommand(commands, "toggleBlack");
  live = resolveLiveState({ preview: previewFor(songB, 1, 4), live, mode: "direct", commands });
  assert.equal(live.displayMode, "black");
  const stream = streamViewModel(live, "transparent");
  assert.equal(stream.scene.kind, "clean");
  assert.equal(stream.phrase, "");

  // Voltar ao conteúdo e encerrar: culto realizado sai dos próximos.
  commands = applyLiveCommand(commands, "toggleBlack");
  live = resolveLiveState({ preview: previewFor(songB, 1, 5), live, mode: "direct", commands });
  assert.equal(live.displayMode, "content");
  assert.equal(adjacentPlanIndex(service.items, 4, 1, songs), null);
  const done = markServiceCompleted(service, true, "2026-12-20T20:05:00.000Z");
  assert.equal(done.completedAt, "2026-12-20T20:05:00.000Z");
  assert.equal(service.completedAt, undefined); // original não muta
});

test("culto simulado: prévia não vaza e emergência passa por cima do congelado", () => {
  let commands: LiveCommands = { ...DEFAULT_LIVE_COMMANDS, frozen: true };
  const live = previewFor(songA, 0, 1);
  const frozen = resolveLiveState({
    preview: previewFor(songB, 0, 2),
    live,
    mode: "direct",
    commands,
  });
  assert.equal(frozen.songTitle, "Manhã raiando");
  commands = applyLiveCommand(commands, "toggleEmergency");
  const emergency = resolveLiveState({
    preview: previewFor(songB, 0, 3),
    live: frozen,
    mode: "preview",
    commands,
  });
  assert.equal(emergency.emergency, true);
  assert.equal(streamViewModel(emergency, "transparent").phrase, "");
});

test("mensagem de palco simulada: só o palco vê, telão e transmissão não", () => {
  const message = createStageMessage("Repetir o refrão", T0, 30);
  assert.ok(message);
  const live = resolveLiveState({
    preview: previewFor(songA, 2, 1),
    live: previewFor(songA, 2, 0),
    mode: "direct",
    commands: DEFAULT_LIVE_COMMANDS,
    stage: { settings: defaultStageMonitorSettings(), message },
  });
  assert.equal(stageMessageForRole(live, "stage", T0 + 1000)?.text, "Repetir o refrão");
  for (const role of ["main", "stream", "mobile"] as const) {
    assert.equal(stageMessageForRole(live, role, T0 + 1000), null, role);
  }
  // O modelo da transmissão nem carrega o campo do palco.
  const stream = streamViewModel(live, "transparent");
  assert.equal(JSON.stringify(stream).includes("Repetir o refrão"), false);
  // Expirada, some sozinha mesmo sem o operador limpar.
  assert.equal(stageMessageForRole(live, "stage", T0 + 31_000), null);
});

test("queda de internet no meio do culto: fila guarda, tenta com espera e confirma ao voltar", () => {
  const snapshot = (updatedAt: string) => ({
    songs,
    setlist: ["musica-a"],
    settings: DEFAULT_SETTINGS,
    services: [plan()],
    activeServiceId: "culto-domingo",
    updatedAt,
  });
  assert.equal(
    resolveConnectionState({
      navigatorOnline: false,
      cloudConfigured: true,
      loggedIn: true,
      serverReachable: null,
    }),
    "offline",
  );
  let queue = emptySyncQueue();
  queue = enqueueOperation(queue, createSyncOperation(snapshot(NOW), "op-1", NOW));
  // Outra alteração offline coalesce na operação ainda não tentada.
  queue = enqueueOperation(
    queue,
    createSyncOperation(snapshot("2026-12-20T18:10:00.000Z"), "op-2", "2026-12-20T18:10:00.000Z"),
  );
  assert.equal(pendingSummary(queue).count, 1);
  // Tentativa falha: backoff agenda e nada é perdido nem tentado cedo.
  queue = markOperationAttempt(queue, "op-1", T0, "sem rede");
  assert.equal(nextDueOperation(queue, T0 + 1000), null);
  const due = nextDueOperation(queue, T0 + 60_000);
  assert.equal(due?.id, "op-1");
  assert.equal(due?.snapshot.updatedAt, "2026-12-20T18:10:00.000Z");
  // Internet volta: confirmação esvazia a fila.
  queue = ackOperation(queue, "op-1");
  assert.equal(pendingSummary(queue).count, 0);
});

test("fechar e reabrir no meio do culto: sessão volta ao item e à frase", () => {
  const service = plan();
  const itemId = service.items[3].id;
  const resolved = resolveOperatorSession(
    {
      version: 1,
      savedAt: T0,
      activeServiceId: service.id,
      planItemId: itemId,
      currentSongId: null,
      phraseIndex: 1,
    },
    { songs, services: [service] },
    T0 + 5 * 60_000,
  );
  assert.deepEqual(resolved, {
    activeServiceId: service.id,
    planItemId: itemId,
    currentSongId: null,
    phraseIndex: 1,
  });
  // Sessão do culto passado (mais de 12h) não ressuscita.
  assert.equal(
    resolveOperatorSession(
      {
        version: 1,
        savedAt: T0,
        activeServiceId: service.id,
        planItemId: itemId,
        currentSongId: null,
        phraseIndex: 1,
      },
      { songs, services: [service] },
      T0 + 13 * 60 * 60_000,
    ),
    null,
  );
  // Item apagado durante o fechamento: abre como sempre, sem travar.
  assert.equal(
    resolveOperatorSession(
      {
        version: 1,
        savedAt: T0,
        activeServiceId: service.id,
        planItemId: "item-apagado",
        currentSongId: null,
        phraseIndex: 0,
      },
      { songs, services: [service] },
      T0 + 60_000,
    ),
    null,
  );
});

test("restaurar backup simulado: exportar, perder tudo e voltar substituindo", () => {
  const service = plan();
  const text = serializeBackup(
    {
      songs,
      setlist: ["musica-a", "musica-b"],
      settings: DEFAULT_SETTINGS,
      services: [service],
      activeServiceId: service.id,
    },
    NOW,
  );
  const parsed = parseBackup(text);
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  const empty = {
    songs: [],
    setlist: [],
    settings: DEFAULT_SETTINGS,
    services: [],
    activeServiceId: null,
  };
  const restored = applyBackup(empty, parsed.data, "substituir").data;
  assert.deepEqual(
    restored.songs.map((entry) => entry.id).sort(),
    ["musica-a", "musica-b"],
  );
  assert.equal(restored.services[0]?.items.length, 5);
  assert.equal(restored.activeServiceId, "culto-domingo");
  // Arquivo adulterado é recusado sem tocar nos dados atuais.
  const tampered = text.replace("Manhã raiando", "Outra coisa");
  assert.equal(parseBackup(tampered).ok, false);
});

test("pareamento remoto simulado: código, aprovação, comando uma vez e revogação", () => {
  const record = { expiresAt: pairingCodeExpiry(T0) };
  assert.deepEqual(evaluatePairingClaim(record, T0 + 1000), { ok: true });
  assert.deepEqual(
    evaluatePairingClaim({ ...record, usedAt: T0 }, T0 + 1000),
    { ok: false, reason: "ja-usado" },
  );
  assert.deepEqual(evaluatePairingClaim(record, record.expiresAt), {
    ok: false,
    reason: "expirado",
  });

  let device: RemoteDeviceState = { status: "pending", role: "leitura" };
  assert.equal(canDeviceAct(device, T0), false);
  const approved = transitionDevice(
    device,
    { action: "approve", role: "avancar", sessionHours: 4 },
    T0,
  );
  assert.equal(approved.ok, true);
  if (!approved.ok) return;
  device = approved.device;
  assert.equal(canDeviceAct(device, T0 + 1000), true);

  const command = { clientCommandId: "cmd-1", clientSeq: 1, type: "next" as const };
  assert.deepEqual(
    evaluateCommandAcceptance({
      device,
      command,
      knownClientCommandIds: new Set(),
      lastClientSeq: 0,
      now: T0 + 2000,
    }),
    { ok: true, duplicate: false },
  );
  // Retry de rede com a mesma chave: confirma sem avançar de novo.
  assert.deepEqual(
    evaluateCommandAcceptance({
      device,
      command,
      knownClientCommandIds: new Set(["cmd-1"]),
      lastClientSeq: 1,
      now: T0 + 3000,
    }),
    { ok: true, duplicate: true },
  );
  assert.equal(
    shouldApplyCommand({
      command: { id: "srv-1", expiresAt: T0 + 10_000 },
      appliedIds: new Set(["srv-1"]),
      now: T0 + 4000,
    }),
    false,
  );

  const revoked = transitionDevice(device, { action: "revoke" }, T0 + 5000);
  assert.equal(revoked.ok, true);
  if (!revoked.ok) return;
  assert.equal(canDeviceAct(revoked.device, T0 + 6000), false);
  assert.deepEqual(
    evaluateCommandAcceptance({
      device: revoked.device,
      command: { clientCommandId: "cmd-2", clientSeq: 2, type: "next" },
      knownClientCommandIds: new Set(),
      lastClientSeq: 1,
      now: T0 + 6000,
    }),
    { ok: false, reason: "sessao-invalida" },
  );
});

test("estado publicado no culto sobrevive à leitura da janela de projeção", () => {
  const live = resolveLiveState({
    preview: previewFor(songA, 3, 7),
    live: previewFor(songA, 0, 0),
    mode: "direct",
    commands: DEFAULT_LIVE_COMMANDS,
  });
  const reread = parseProjectionState(JSON.parse(JSON.stringify(live)) as unknown);
  assert.equal(reread?.phrase, "Canta outra vez");
  assert.equal(reread?.version, 14); // adendo D33: estado normaliza para v14
  assert.equal(reread?.songId, "musica-a");
});
