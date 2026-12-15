import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  createSyncOperation,
  decideServerSyncV2,
  emptySyncQueue,
  enqueueOperation,
  mergeSnapshots,
  nextDueOperation,
  tombstoneBlocks,
} from "../lib/offline";
import { DEFAULT_SETTINGS } from "../lib/schemas";
import type { SyncSnapshot } from "../lib/sync";
import type { Song } from "../lib/types";

/**
 * Saneamento P0-3 — concorrência de sync: versão otimista, cliente
 * antigo sem contorno, idempotência persistente, tombstones e os
 * cenários de dois aparelhos/abas/offline sobre a mesclagem.
 */

const T0 = "2026-12-14T10:00:00.000Z";
const T1 = "2026-12-14T11:00:00.000Z";

function song(id: string, title: string): Song {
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
    phrases: [],
    createdAt: T0,
    updatedAt: T0,
  } as Song;
}

function snapshot(songs: Song[], updatedAt = T0): SyncSnapshot {
  return {
    songs,
    setlist: [],
    settings: DEFAULT_SETTINGS,
    services: [],
    activeServiceId: null,
    updatedAt,
  };
}

test("P0-3: base por versão só aplica na versão exata atual", () => {
  const current = {
    currentVersion: 7,
    currentUpdatedAt: T1,
    operationAlreadyApplied: false,
  };
  assert.equal(decideServerSyncV2({ ...current, baseVersion: 7 }), "aplicar");
  assert.equal(decideServerSyncV2({ ...current, baseVersion: 6 }), "conflito");
  assert.equal(decideServerSyncV2({ ...current, baseVersion: 8 }), "conflito");
});

test("P0-3: cliente antigo sem base não contorna estado existente", () => {
  assert.equal(
    decideServerSyncV2({
      currentVersion: 3,
      currentUpdatedAt: T1,
      operationAlreadyApplied: false,
    }),
    "conflito",
  );
  // Primeira escrita em conta vazia continua permitida.
  assert.equal(
    decideServerSyncV2({
      currentVersion: 0,
      currentUpdatedAt: null,
      operationAlreadyApplied: false,
    }),
    "aplicar",
  );
  // Base legada por timestamp exata aplica; velha conflita.
  assert.equal(
    decideServerSyncV2({
      currentVersion: 3,
      currentUpdatedAt: T1,
      operationAlreadyApplied: false,
      baseUpdatedAt: T1,
    }),
    "aplicar",
  );
  assert.equal(
    decideServerSyncV2({
      currentVersion: 3,
      currentUpdatedAt: T1,
      operationAlreadyApplied: false,
      baseUpdatedAt: T0,
    }),
    "conflito",
  );
});

test("P0-3: reenvio de operação já aplicada confirma sem reaplicar", () => {
  assert.equal(
    decideServerSyncV2({
      currentVersion: 9,
      currentUpdatedAt: T1,
      operationAlreadyApplied: true,
      baseVersion: 2,
    }),
    "duplicada",
  );
});

test("P0-3: tombstone barra ressurreição de base anterior à exclusão", () => {
  assert.equal(tombstoneBlocks({ tombstoneVersion: 5, baseVersion: 4 }), true);
  assert.equal(tombstoneBlocks({ tombstoneVersion: 5 }), true);
  assert.equal(tombstoneBlocks({ tombstoneVersion: 5, baseVersion: 5 }), false);
  assert.equal(tombstoneBlocks({ tombstoneVersion: 5, baseVersion: 6 }), false);
});

test("P0-3: dois aparelhos, músicas diferentes — mescla sem conflito", () => {
  const base = snapshot([song("a", "A"), song("b", "B")]);
  const local = snapshot([song("a", "A editada"), song("b", "B")], T1);
  const remote = snapshot([song("a", "A"), song("b", "B editada")], T1);
  const merged = mergeSnapshots(base, local, remote);
  assert.equal(merged.conflicts.length, 0);
  assert.deepEqual(
    merged.snapshot.songs.map((s) => s.title).sort(),
    ["A editada", "B editada"],
  );
});

test("P0-3: dois aparelhos, mesma música — conflito, sem sobrescrita", () => {
  const base = snapshot([song("a", "A")]);
  const local = snapshot([song("a", "Versão local")], T1);
  const remote = snapshot([song("a", "Versão remota")], T1);
  const merged = mergeSnapshots(base, local, remote);
  assert.equal(merged.conflicts.length, 1);
});

test("P0-3: exclusão + edição simultâneas — conflito declarado", () => {
  const base = snapshot([song("a", "A")]);
  const deletedHere = snapshot([], T1);
  const editedThere = snapshot([song("a", "A editada")], T1);
  const merged = mergeSnapshots(base, deletedHere, editedThere);
  assert.equal(merged.conflicts.length, 1);
});

test("P0-3: fila offline mantém ordem e operação reenviada é a mesma", () => {
  let queue = emptySyncQueue();
  const op1 = createSyncOperation(snapshot([song("a", "A")]), "op-1", T0);
  queue = enqueueOperation(queue, op1);
  const due = nextDueOperation(queue, Date.parse(T1), true);
  assert.equal(due?.id, "op-1");
});

test("P0-3: servidor decide e grava na mesma transação (trava estática)", () => {
  const data = readFileSync("lib/server/data.ts", "utf8");
  const replace = data.slice(data.indexOf("export async function replaceSnapshot"));
  assert.match(replace, /\$transaction/);
  assert.match(replace, /decideServerSyncV2/);
  assert.match(replace, /where: \{ userId, version: currentVersion \}/);
  assert.match(replace, /syncOperation\.create/);
  assert.match(replace, /syncTombstone\.upsert/);
  // A decisão antiga fora da transação não volta.
  assert.doesNotMatch(data, /decideServerSync\(/);
});
