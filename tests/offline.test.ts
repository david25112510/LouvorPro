import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  ackOperation,
  appendHistory,
  APP_CACHE_NAME,
  APP_SHELL_URLS,
  backoffDelayMs,
  buildOfflinePrecacheUrls,
  cachesToDelete,
  CONNECTION_LABELS,
  createSyncMeta,
  createSyncOperation,
  decideServerSync,
  decideUpdateAction,
  describeConflict,
  describePending,
  describeSince,
  detectConflicts,
  emptySyncQueue,
  enqueueOperation,
  formatBytes,
  hashContent,
  isCacheablePath,
  itemFingerprints,
  markOperationAttempt,
  mergeSnapshots,
  metaAfterSync,
  nextDueOperation,
  normalizeSyncMeta,
  normalizeSyncSettings,
  parseSyncHistory,
  parseSyncQueue,
  pendingSummary,
  planStorageMigration,
  resolveConnectionState,
  shouldDeleteCache,
  shouldShowNotice,
  summarizeStorageUsage,
} from "../lib/offline";
import { BIBLE_BOOKS } from "../lib/bible";
import { parseBackup, serializeBackup } from "../lib/backup";
import {
  loadDeviceId,
  loadServiceMode,
  loadSyncHistory,
  loadSyncMeta,
  loadSyncQueue,
  migrateStorageToIndexedDb,
  recordSyncHistory,
  saveServiceMode,
  saveSyncMeta,
  saveSyncQueue,
  STORAGE_KEYS,
} from "../lib/repository";
import {
  clampSettings,
  DEFAULT_SETTINGS,
  parseLocalStateMessage,
  parseProjectionState,
  parseStoredSnapshot,
  settingsSchema,
} from "../lib/schemas";
import type { SyncSnapshot } from "../lib/sync";
import type { ServicePlan, Song } from "../lib/types";

const T0 = "2026-12-13T10:00:00.000Z";
const T1 = "2026-12-13T11:00:00.000Z";
const T2 = "2026-12-13T12:00:00.000Z";

function song(id: string, title: string, updatedAt = T0): Song {
  return {
    id,
    title,
    composers: [],
    language: "pt-BR",
    tags: [],
    categories: [],
    favorite: false,
    archived: false,
    useCount: 0,
    arrangement: [],
    history: [],
    phrases: [{ id: `${id}-frase`, text: `Letra de ${title}` }],
    createdAt: T0,
    updatedAt,
  };
}

function service(id: string, name: string, updatedAt = T0): ServicePlan {
  return {
    id,
    name,
    type: "personalizado",
    isTemplate: false,
    items: [],
    createdAt: T0,
    updatedAt,
  };
}

function snapshot(partial: Partial<SyncSnapshot> = {}): SyncSnapshot {
  return {
    songs: [song("a", "Música A"), song("b", "Música B")],
    setlist: ["a"],
    settings: DEFAULT_SETTINGS,
    services: [service("culto-1", "Domingo noite")],
    activeServiceId: "culto-1",
    updatedAt: T0,
    ...partial,
  };
}

// ---------------------------------------------------------- PWA / cache

test("cache versionado: sw.js usa o mesmo nome e espera confirmação", () => {
  const sw = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");
  assert.ok(sw.includes(`const CACHE = "${APP_CACHE_NAME}"`));
  // Sem skipWaiting na instalação: versão nova nunca assume sozinha.
  assert.ok(!sw.includes(".then(() => self.skipWaiting())"));
  assert.ok(sw.includes('data.type === "SKIP_WAITING"'));
  assert.ok(sw.includes('url.pathname.startsWith("/api/")'));
  for (const route of [
    "/projecao",
    "/projecao/palco",
    "/projecao/transmissao",
    "/projecao/celular",
    "/remoto",
  ]) {
    assert.ok(APP_SHELL_URLS.includes(route as never), route);
    assert.ok(sw.includes(`"${route}"`), route);
  }
});

test("manifest instalável com ícones e atalho da projeção", () => {
  const manifest = JSON.parse(
    readFileSync(
      new URL("../public/manifest.webmanifest", import.meta.url),
      "utf8",
    ),
  ) as Record<string, unknown>;
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.lang, "pt-BR");
  assert.equal(manifest.start_url, "/");
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 2);
});

test("preparar para offline: shell + 66 livros, sem duplicar nem lixo", () => {
  const urls = buildOfflinePrecacheUrls([
    ...BIBLE_BOOKS.map((book) => book.code),
    "gn",
    "../api/state",
    "",
  ]);
  assert.equal(urls.filter((url) => url.startsWith("/biblia/")).length, 66);
  assert.ok(urls.includes("/biblia/gn.json"));
  assert.ok(urls.includes("/projecao/transmissao"));
  assert.equal(new Set(urls).size, urls.length);
  assert.ok(!urls.some((url) => url.startsWith("/api/")));
});

test("limpeza de caches: só antigos do LouvorPro, nunca dados", () => {
  assert.equal(shouldDeleteCache("louvorpro-v5"), true);
  assert.equal(shouldDeleteCache(APP_CACHE_NAME), false);
  assert.equal(shouldDeleteCache("outro-app-v1"), false);
  assert.deepEqual(
    cachesToDelete(["louvorpro-v4", APP_CACHE_NAME, "outro", "louvorpro-v5"]),
    ["louvorpro-v4", "louvorpro-v5"],
  );
  assert.equal(isCacheablePath("/api/state"), false);
  assert.equal(isCacheablePath("/projecao"), true);
});

test("atualização do app: banner discreto, modo culto trava, nunca forçado", () => {
  assert.equal(
    decideUpdateAction({
      updateAvailable: false,
      serviceMode: false,
      userConfirmed: false,
    }),
    "nada",
  );
  assert.equal(
    decideUpdateAction({
      updateAvailable: true,
      serviceMode: false,
      userConfirmed: false,
    }),
    "mostrar-banner",
  );
  assert.equal(
    decideUpdateAction({
      updateAvailable: true,
      serviceMode: true,
      userConfirmed: false,
    }),
    "indicador-discreto",
  );
  assert.equal(
    decideUpdateAction({
      updateAvailable: true,
      serviceMode: false,
      userConfirmed: false,
      dismissed: true,
    }),
    "indicador-discreto",
  );
  assert.equal(
    decideUpdateAction({
      updateAvailable: true,
      serviceMode: false,
      userConfirmed: true,
    }),
    "aplicar",
  );
});

// ------------------------------------------------- preferência e metadados

test("Settings.sync: padrão automático, clamp e lixo saneado", () => {
  assert.deepEqual(normalizeSyncSettings(undefined), {
    autoSync: true,
    historyLimit: 50,
  });
  assert.deepEqual(
    normalizeSyncSettings({ autoSync: false, historyLimit: 9999 }),
    { autoSync: false, historyLimit: 200 },
  );
  assert.deepEqual(
    normalizeSyncSettings({ autoSync: "sim", historyLimit: 1 }),
    { autoSync: true, historyLimit: 10 },
  );
  assert.equal(DEFAULT_SETTINGS.sync.autoSync, true);
  assert.deepEqual(clampSettings({}).sync, {
    autoSync: true,
    historyLimit: 50,
  });
});

test("hash e impressões digitais detectam mudança item a item", () => {
  assert.equal(hashContent({ a: 1 }), hashContent({ a: 1 }));
  assert.notEqual(hashContent({ a: 1 }), hashContent({ a: 2 }));
  const before = itemFingerprints(snapshot());
  const after = itemFingerprints(
    snapshot({ songs: [song("a", "Música A editada", T1), song("b", "Música B")] }),
  );
  assert.notEqual(before["song:a"], after["song:a"]);
  assert.equal(before["song:b"], after["song:b"]);
  assert.equal(before.settings, after.settings);
});

test("metadados de sync: saneamento e base depois de sincronizar", () => {
  assert.equal(normalizeSyncMeta(null), null);
  assert.equal(normalizeSyncMeta({ version: 2, deviceId: "x" }), null);
  const meta = createSyncMeta("aparelho-1");
  assert.equal(meta.lastSyncedAt, null);
  const synced = metaAfterSync(meta, snapshot(), T1, "op-1", 7);
  assert.equal(synced.baseUpdatedAt, T0);
  assert.equal(synced.lastOperationId, "op-1");
  assert.equal(synced.serverVersion, 7);
  assert.ok(synced.baseFingerprints["song:a"]);
  const roundTrip = normalizeSyncMeta(
    JSON.parse(JSON.stringify(synced)) as unknown,
  );
  assert.deepEqual(roundTrip, synced);
  const dirty = normalizeSyncMeta({
    version: 1,
    deviceId: "aparelho-1",
    lastSyncedAt: "lixo",
    baseFingerprints: { "song:a": "zzzz", "song:b": "0123abcd" },
  });
  assert.equal(dirty?.lastSyncedAt, null);
  assert.deepEqual(dirty?.baseFingerprints, { "song:b": "0123abcd" });
});

// ------------------------------------------------------------------ fila

test("backoff exponencial com teto", () => {
  assert.equal(backoffDelayMs(1), 2_000);
  assert.equal(backoffDelayMs(2), 4_000);
  assert.equal(backoffDelayMs(3), 8_000);
  assert.equal(backoffDelayMs(20), 5 * 60_000);
  assert.equal(backoffDelayMs(0), 2_000);
});

test("fila: ordem, idempotência por id e coalescência segura", () => {
  let queue = emptySyncQueue();
  queue = enqueueOperation(
    queue,
    createSyncOperation(snapshot({ updatedAt: T0 }), "op-1", T0),
  );
  // Mesmo id de novo: nada duplica.
  queue = enqueueOperation(
    queue,
    createSyncOperation(snapshot({ updatedAt: T1 }), "op-1", T1),
  );
  assert.equal(queue.operations.length, 1);
  // Snapshot mais novo substitui o conteúdo da operação nunca tentada,
  // mantendo id e posição (a fila não cresce a cada tecla offline).
  queue = enqueueOperation(
    queue,
    createSyncOperation(snapshot({ updatedAt: T1 }), "op-2", T1),
  );
  assert.equal(queue.operations.length, 1);
  assert.equal(queue.operations[0].id, "op-1");
  assert.equal(queue.operations[0].snapshot.updatedAt, T1);
  // Depois de tentada, a operação congela (idempotência) e a alteração
  // nova entra atrás, na ordem.
  queue = markOperationAttempt(queue, "op-1", Date.parse(T1), "sem rede");
  queue = enqueueOperation(
    queue,
    createSyncOperation(snapshot({ updatedAt: T2 }), "op-3", T2),
  );
  assert.deepEqual(
    queue.operations.map((operation) => operation.id),
    ["op-1", "op-3"],
  );
  assert.equal(queue.operations[0].snapshot.updatedAt, T1);
});

test("fila: próxima devida respeita backoff; ack remove só a confirmada", () => {
  let queue = enqueueOperation(
    emptySyncQueue(),
    createSyncOperation(snapshot(), "op-1", T0),
  );
  const now = Date.parse(T0);
  assert.equal(nextDueOperation(queue, now)?.id, "op-1");
  queue = markOperationAttempt(queue, "op-1", now, "servidor fora");
  assert.equal(queue.operations[0].attempts, 1);
  assert.equal(queue.operations[0].nextAttemptAt, now + 2_000);
  assert.equal(nextDueOperation(queue, now + 1_000), null);
  assert.equal(nextDueOperation(queue, now + 1_000, true)?.id, "op-1");
  assert.equal(nextDueOperation(queue, now + 2_000)?.id, "op-1");
  queue = enqueueOperation(
    queue,
    createSyncOperation(snapshot({ updatedAt: T1 }), "op-2", T1),
  );
  queue = ackOperation(queue, "op-1");
  assert.deepEqual(
    queue.operations.map((operation) => operation.id),
    ["op-2"],
  );
  const summary = pendingSummary(queue);
  assert.equal(summary.count, 1);
  assert.equal(summary.oldestEnqueuedAt, T1);
});

test("pendências em pt-BR: quantas e desde quando", () => {
  assert.equal(
    describePending(emptySyncQueue(), Date.parse(T1)),
    "Nada pendente de sincronização.",
  );
  const queue = enqueueOperation(
    emptySyncQueue(),
    createSyncOperation(snapshot(), "op-1", T0),
  );
  assert.match(
    describePending(queue, Date.parse(T0) + 5 * 60_000),
    /1 alteração aguardando envio \(desde 5 min atrás\)/,
  );
  assert.equal(describeSince(null, Date.parse(T1)), "nunca");
  assert.equal(describeSince(T1, Date.parse(T1) + 30_000), "agora há pouco");
  assert.equal(describeSince(T0, Date.parse(T0) + 2 * 3_600_000), "há 2 h");
});

test("fila antiga (só snapshot) migra sem perda e com id estável", () => {
  const legacy = snapshot({ updatedAt: T1 });
  const migrated = parseSyncQueue(JSON.parse(JSON.stringify(legacy)));
  assert.equal(migrated.operations.length, 1);
  assert.equal(migrated.operations[0].snapshot.updatedAt, T1);
  assert.equal(migrated.operations[0].attempts, 0);
  const again = parseSyncQueue(JSON.parse(JSON.stringify(legacy)));
  assert.equal(migrated.operations[0].id, again.operations[0].id);
  assert.deepEqual(parseSyncQueue(null), emptySyncQueue());
  assert.deepEqual(parseSyncQueue({ operations: "lixo" }), emptySyncQueue());
  const dirty = parseSyncQueue({
    version: 1,
    operations: [
      { id: "op-1", snapshot: legacy, attempts: 2 },
      { id: "op-1", snapshot: legacy },
      { id: "", snapshot: legacy },
      { id: "op-2", snapshot: { songs: "não" } },
    ],
  });
  assert.equal(dirty.operations.length, 1);
  assert.equal(dirty.operations[0].attempts, 2);
});

test("histórico: teto, sem duplicar id e leitura saneada", () => {
  let history = appendHistory(
    [],
    { id: "h1", at: T0, kind: "enviado", message: "ok" },
    10,
  );
  history = appendHistory(
    history,
    { id: "h1", at: T1, kind: "enviado", message: "ok de novo" },
    10,
  );
  assert.equal(history.length, 1);
  assert.equal(history[0].message, "ok de novo");
  for (let i = 0; i < 15; i += 1) {
    history = appendHistory(
      history,
      { id: `h${i + 2}`, at: T1, kind: "erro", message: `erro ${i}` },
      10,
    );
  }
  assert.equal(history.length, 10);
  assert.deepEqual(parseSyncHistory("lixo"), []);
  assert.equal(
    parseSyncHistory([
      { id: "a", at: T0, kind: "conflito", message: "x" },
      { id: "b", at: "lixo", kind: "conflito", message: "x" },
      { id: "c", at: T0, kind: "desconhecido", message: "x" },
    ]).length,
    1,
  );
});

// ------------------------------------------------------- conexão e culto

test("estado de conexão honesto: nuvem desligada não é offline", () => {
  const base = {
    navigatorOnline: true,
    cloudConfigured: true,
    loggedIn: true,
    serverReachable: true,
  };
  assert.equal(resolveConnectionState(base), "online");
  assert.equal(
    resolveConnectionState({ ...base, navigatorOnline: false }),
    "offline",
  );
  assert.equal(
    resolveConnectionState({ ...base, cloudConfigured: false }),
    "nuvem-desligada",
  );
  assert.equal(
    resolveConnectionState({ ...base, serverReachable: false }),
    "servidor-inacessivel",
  );
  assert.equal(
    resolveConnectionState({ ...base, loggedIn: false }),
    "sem-conta",
  );
  assert.match(
    CONNECTION_LABELS["nuvem-desligada"].description,
    /Não é a internet da igreja/,
  );
});

test("desktop local distingue armazenamento de nuvem e acesso à internet", () => {
  const base = {
    desktopLocal: true,
    cloudConfigured: false,
    loggedIn: false,
    serverReachable: false,
  };
  assert.equal(resolveConnectionState({ ...base, navigatorOnline: true }), "desktop-local");
  assert.equal(resolveConnectionState({ ...base, navigatorOnline: false }), "desktop-local");
  assert.equal(CONNECTION_LABELS["desktop-local"].label, "Neste computador");
  assert.match(CONNECTION_LABELS["desktop-local"].description, /serviço de nuvem configurado/);
});

test("modo culto trava avisos intrusivos, mas não os do culto", () => {
  assert.equal(shouldShowNotice("atualizacao-app", true), false);
  assert.equal(shouldShowNotice("conflito-sync", true), false);
  assert.equal(shouldShowNotice("outra-aba", true), false);
  assert.equal(shouldShowNotice("importar-local", true), false);
  assert.equal(shouldShowNotice("erro-armazenamento", true), true);
  assert.equal(shouldShowNotice("projecao-caiu", true), true);
  assert.equal(shouldShowNotice("conflito-sync", false), true);
});

// -------------------------------------------------------------- conflitos

test("músicas diferentes editadas dos dois lados mesclam sozinhas", () => {
  const base = snapshot();
  const local = snapshot({
    songs: [song("a", "Música A editada aqui", T1), song("b", "Música B")],
    updatedAt: T1,
  });
  const remote = snapshot({
    songs: [song("a", "Música A"), song("b", "Música B editada lá", T1)],
    updatedAt: T1,
  });
  assert.deepEqual(detectConflicts(base, local, remote), []);
  const merged = mergeSnapshots(base, local, remote);
  assert.deepEqual(merged.conflicts, []);
  assert.deepEqual(
    merged.snapshot.songs.map((item) => item.title),
    ["Música A editada aqui", "Música B editada lá"],
  );
});

test("mesma música dos dois lados: conflito, sem sobrescrever em silêncio", () => {
  const base = snapshot();
  const local = snapshot({
    songs: [song("a", "Versão daqui", T1), song("b", "Música B")],
    updatedAt: T1,
  });
  const remote = snapshot({
    songs: [song("a", "Versão de lá", T2), song("b", "Música B")],
    updatedAt: T2,
  });
  const conflicts = detectConflicts(base, local, remote);
  assert.equal(conflicts.length, 1);
  assert.equal(conflicts[0].key, "song:a");
  assert.match(describeConflict(conflicts[0]), /alterado aqui e no outro aparelho/);
  // Sem escolha: mantém a local e sinaliza.
  const undecided = mergeSnapshots(base, local, remote);
  assert.equal(undecided.conflicts.length, 1);
  assert.equal(undecided.snapshot.songs[0].title, "Versão daqui");
  // Escolhas do operador.
  assert.equal(
    mergeSnapshots(base, local, remote, { "song:a": "remote" }).snapshot
      .songs[0].title,
    "Versão de lá",
  );
  assert.equal(
    mergeSnapshots(base, local, remote, { "song:a": "local" }).snapshot
      .songs[0].title,
    "Versão daqui",
  );
  // Mesclar: fica a edição mais recente do item.
  assert.equal(
    mergeSnapshots(base, local, remote, { "song:a": "merge" }).snapshot
      .songs[0].title,
    "Versão de lá",
  );
});

test("exclusão × edição é conflito; exclusão × nada mescla", () => {
  const base = snapshot();
  const deletedHere = snapshot({ songs: [song("b", "Música B")], updatedAt: T1 });
  const editedThere = snapshot({
    songs: [song("a", "Música A editada", T1), song("b", "Música B")],
    updatedAt: T1,
  });
  const conflicts = detectConflicts(base, deletedHere, editedThere);
  assert.equal(conflicts.length, 1);
  assert.equal(conflicts[0].localDeleted, true);
  assert.match(describeConflict(conflicts[0]), /excluído aqui/);
  const merged = mergeSnapshots(base, deletedHere, snapshot({ updatedAt: T1 }));
  assert.deepEqual(merged.conflicts, []);
  assert.deepEqual(
    merged.snapshot.songs.map((item) => item.id),
    ["b"],
  );
});

test("sem base comum: acréscimo mescla, diferença dos dois lados pergunta", () => {
  const local = snapshot();
  const remote = snapshot({
    songs: [...snapshot().songs, song("c", "Música C")],
    updatedAt: T1,
  });
  const merged = mergeSnapshots(null, local, remote);
  assert.deepEqual(merged.conflicts, []);
  assert.deepEqual(
    merged.snapshot.songs.map((item) => item.id),
    ["a", "b", "c"],
  );
  const different = snapshot({
    songs: [song("a", "Outra versão", T1), song("b", "Música B")],
    updatedAt: T1,
  });
  assert.equal(detectConflicts(null, local, different).length, 1);
});

test("culto e preferências também detectam edição simultânea", () => {
  const base = snapshot();
  const local = snapshot({
    services: [service("culto-1", "Domingo noite (aqui)", T1)],
    settings: { ...DEFAULT_SETTINGS, wordMs: 500 },
    updatedAt: T1,
  });
  const remote = snapshot({
    services: [service("culto-1", "Domingo noite (lá)", T1)],
    settings: { ...DEFAULT_SETTINGS, wordMs: 300 },
    updatedAt: T1,
  });
  const keys = detectConflicts(base, local, remote).map((item) => item.key);
  assert.ok(keys.includes("service:culto-1"));
  assert.ok(keys.includes("settings"));
  const merged = mergeSnapshots(base, local, remote, {
    "service:culto-1": "remote",
    settings: "local",
  });
  assert.deepEqual(merged.conflicts, []);
  assert.equal(merged.snapshot.services[0].name, "Domingo noite (lá)");
  assert.equal(merged.snapshot.settings.wordMs, 500);
});

test("servidor: duplicada confirma, base velha de outro aparelho conflita", () => {
  const current = {
    currentOperationId: "op-1",
    currentUpdatedAt: T1,
    currentDeviceId: "aparelho-1",
  };
  assert.equal(
    decideServerSync({ ...current, operationId: "op-1" }),
    "duplicada",
  );
  assert.equal(
    decideServerSync({
      ...current,
      operationId: "op-2",
      baseUpdatedAt: T0,
      deviceId: "aparelho-2",
    }),
    "conflito",
  );
  assert.equal(
    decideServerSync({
      ...current,
      operationId: "op-2",
      baseUpdatedAt: T1,
      deviceId: "aparelho-2",
    }),
    "aplicar",
  );
  // Cliente antigo sem operação/base: comportamento anterior.
  assert.equal(decideServerSync(current), "aplicar");
  // Mesmo aparelho (outra aba já sincronizou): aplica.
  assert.equal(
    decideServerSync({
      ...current,
      operationId: "op-2",
      baseUpdatedAt: T0,
      deviceId: "aparelho-1",
    }),
    "aplicar",
  );
});

// ----------------------------------------------------------- armazenamento

test("migração de armazenamento: plano sem perda em todos os casos", () => {
  const steps = planStorageMigration([
    { key: "so-local", localValue: "a", localSavedAt: 1, idbValue: null, idbSavedAt: null },
    { key: "so-idb", localValue: null, localSavedAt: null, idbValue: "b", idbSavedAt: 1 },
    { key: "iguais", localValue: "c", localSavedAt: 1, idbValue: "c", idbSavedAt: 2 },
    { key: "idb-novo", localValue: "d1", localSavedAt: 1, idbValue: "d2", idbSavedAt: 2 },
    { key: "local-novo", localValue: "e2", localSavedAt: 3, idbValue: "e1", idbSavedAt: 2 },
    { key: "legado", localValue: "f2", localSavedAt: null, idbValue: "f1", idbSavedAt: 2 },
    { key: "vazio", localValue: null, localSavedAt: null, idbValue: null, idbSavedAt: null },
  ]);
  assert.deepEqual(
    steps.map((step) => step.action),
    [
      "copiar-para-idb",
      "restaurar-do-idb",
      "nenhuma",
      "restaurar-do-idb",
      "conflito-local-vence",
      "conflito-local-vence",
      "nenhuma",
    ],
  );
});

test("uso de espaço visível, com aviso perto do limite", () => {
  assert.equal(formatBytes(512), "512 B");
  assert.equal(formatBytes(2048), "2,0 KB");
  assert.equal(formatBytes(5 * 1024 * 1024), "5,0 MB");
  const calm = summarizeStorageUsage({
    usageBytes: 10 * 1024 * 1024,
    quotaBytes: 100 * 1024 * 1024,
    localBytes: 1024,
  });
  assert.equal(calm.percent, 10);
  assert.equal(calm.warning, false);
  const tight = summarizeStorageUsage({
    usageBytes: 90 * 1024 * 1024,
    quotaBytes: 100 * 1024 * 1024,
    localBytes: 1024,
  });
  assert.equal(tight.warning, true);
  const unknown = summarizeStorageUsage({
    usageBytes: null,
    quotaBytes: null,
    localBytes: 2048,
  });
  assert.equal(unknown.percent, null);
  assert.match(unknown.label, /não informou o limite/);
});

// ---------------------------------------------- modelo evolutivo / backup

test("cliente antigo sem sync: schema preserva, snapshot sinaliza ausência", () => {
  const parsed = settingsSchema.parse({
    themeIndex: 0,
    wordMs: 420,
    bpm: 96,
    sensitivity: 1,
    pulseMode: "off",
  });
  assert.equal(parsed.sync, undefined);
  const stored = parseStoredSnapshot({
    songs: [],
    setlist: [],
    settings: { themeIndex: 0 },
    services: [],
    activeServiceId: null,
    updatedAt: T0,
  });
  assert.equal(stored?.syncAbsent, true);
  assert.equal(stored?.settings.sync.autoSync, true);
  const withMeta = parseStoredSnapshot({
    ...snapshot(),
    syncMeta: createSyncMeta("aparelho-1"),
    syncOperationId: "op-9",
  });
  assert.equal(withMeta?.syncAbsent, false);
  assert.equal(withMeta?.syncMeta?.deviceId, "aparelho-1");
  assert.equal(withMeta?.syncOperationId, "op-9");
});

test("aba antiga sem sync sinaliza syncAbsent na mensagem entre abas", () => {
  const message = parseLocalStateMessage({
    type: "local-state",
    originId: "aba-antiga",
    songs: [],
    setlist: [],
    settings: { themeIndex: 0, wordMs: 420, bpm: 96, sensitivity: 1, pulseMode: "off" },
    sentAt: Date.parse(T0),
    services: [],
    activeServiceId: null,
  });
  assert.equal(message?.syncAbsent, true);
});

test("backup atual carrega a preferência de sync; v9 sinaliza ausência", () => {
  const settings = {
    ...DEFAULT_SETTINGS,
    sync: { autoSync: false, historyLimit: 120 },
  };
  const text = serializeBackup({
    songs: [],
    setlist: [],
    settings,
    services: [],
    activeServiceId: null,
  });
  const file = JSON.parse(text) as { version: number };
  assert.equal(file.version, 11); // Fase 19: backup v11
  // Fila/histórico/metadados são do aparelho: nunca entram no backup.
  assert.ok(!text.includes("syncOperationId"));
  assert.ok(!text.includes("baseFingerprints"));
  const parsed = parseBackup(text);
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.data.syncAbsent, false);
    assert.deepEqual(parsed.data.settings.sync, {
      autoSync: false,
      historyLimit: 120,
    });
  }
  const old = JSON.parse(text) as Record<string, unknown>;
  old.version = 9;
  // Arquivo antigo de verdade não tinha soma/origem/tipo (Fase 19).
  delete old.checksum;
  delete old.origin;
  delete old.kind;
  delete (old.settings as Record<string, unknown>).sync;
  const oldParsed = parseBackup(JSON.stringify(old));
  assert.equal(oldParsed.ok, true);
  if (oldParsed.ok) {
    assert.equal(oldParsed.data.syncAbsent, true);
    assert.deepEqual(oldParsed.data.settings.sync, {
      autoSync: true,
      historyLimit: 50,
    });
  }
});

test("ProjectionState segue v10 retrocompatível (sem campo novo)", () => {
  const parsed = parseProjectionState({
    version: 1,
    phrase: "Grande és",
    nextPhrase: "",
    songTitle: "Grande És",
    themeIndex: 0,
    wordMs: 420,
    emergency: false,
    phraseKey: "teste",
    updatedAt: Date.parse(T0),
  });
  assert.equal(parsed?.version, 15); // D37–D41: estado normaliza para v15
});

// ------------------------------------------- repositório com localStorage

test("repositório: fila/metadados/histórico/modo culto persistem e migram", async () => {
  const store = new Map<string, string>();
  const fakeWindow = {
    localStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
      removeItem: (key: string) => void store.delete(key),
    },
    dispatchEvent: () => true,
    setTimeout: globalThis.setTimeout,
  };
  const globalRef = globalThis as Record<string, unknown>;
  const previousWindow = globalRef.window;
  globalRef.window = fakeWindow;
  try {
    // Fila antiga gravada pela versão anterior migra na leitura.
    store.set(STORAGE_KEYS.queue, JSON.stringify(snapshot({ updatedAt: T1 })));
    const migrated = loadSyncQueue();
    assert.equal(migrated.operations.length, 1);
    assert.equal(migrated.operations[0].snapshot.songs.length, 2);
    // Gravar e reler a fila nova (fechar o navegador não perde).
    saveSyncQueue(migrated);
    assert.equal(loadSyncQueue().operations[0].id, migrated.operations[0].id);
    saveSyncQueue(emptySyncQueue());
    assert.equal(loadSyncQueue().operations.length, 0);
    assert.equal(store.has(STORAGE_KEYS.queue), false);
    // Metadados e aparelho estável.
    const deviceId = loadDeviceId();
    assert.equal(loadDeviceId(), deviceId);
    saveSyncMeta(metaAfterSync(createSyncMeta(deviceId), snapshot(), T1, "op-1"));
    assert.equal(loadSyncMeta().lastOperationId, "op-1");
    assert.equal(loadSyncMeta().deviceId, deviceId);
    // Histórico e modo culto locais.
    recordSyncHistory(
      { id: "h1", at: T1, kind: "enviado", message: "Alterações enviadas." },
      50,
    );
    assert.equal(loadSyncHistory()[0].kind, "enviado");
    assert.equal(loadServiceMode(), false);
    saveServiceMode(true);
    assert.equal(loadServiceMode(), true);
    // Sem IndexedDB: fallback gracioso, nada quebra nem apaga.
    const migration = await migrateStorageToIndexedDb();
    assert.equal(migration.available, false);
    assert.equal(loadServiceMode(), true);
  } finally {
    if (previousWindow === undefined) delete globalRef.window;
    else globalRef.window = previousWindow;
  }
});
