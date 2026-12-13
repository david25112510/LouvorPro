import assert from "node:assert/strict";
import { test } from "node:test";
import {
  dequeueSnapshot,
  enqueueSnapshot,
  isOwnedBy,
  onlyOwnedBy,
  resolveSync,
  shouldOfferImport,
  type OfflineQueue,
  type SyncSnapshot,
} from "../lib/sync";
import { DEFAULT_SETTINGS } from "../lib/repository";

function snapshot(updatedAt: string, songs = 1): SyncSnapshot {
  return {
    songs: Array.from({ length: songs }, (_, i) => ({
      id: `musica-${i}`,
      title: `Música ${i}`,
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
      createdAt: updatedAt,
      updatedAt,
    })),
    setlist: [],
    settings: DEFAULT_SETTINGS,
    services: [],
    activeServiceId: null,
    updatedAt,
  };
}

test("resolveSync: última escrita vence", () => {
  const older = snapshot("2026-12-12T10:00:00.000Z");
  const newer = snapshot("2026-12-12T11:00:00.000Z");
  assert.equal(resolveSync(newer, older), "local");
  assert.equal(resolveSync(older, newer), "remoto");
  assert.equal(resolveSync(older, older), "igual");
  assert.equal(resolveSync(snapshot("lixo"), newer), "igual");
});

test("shouldOfferImport: conta nova com dados locais", () => {
  assert.equal(shouldOfferImport(snapshot("2026-12-12T10:00:00Z", 2), null), true);
  assert.equal(
    shouldOfferImport(snapshot("2026-12-12T10:00:00Z", 2), snapshot("2026-12-12T10:00:00Z", 0)),
    true,
  );
  assert.equal(
    shouldOfferImport(snapshot("2026-12-12T10:00:00Z", 2), snapshot("2026-12-12T10:00:00Z", 3)),
    false,
  );
  assert.equal(shouldOfferImport(snapshot("2026-12-12T10:00:00Z", 0), null), false);
});

test("fila offline guarda só o snapshot mais recente", () => {
  let queue: OfflineQueue = { pending: null };
  queue = enqueueSnapshot(queue, snapshot("2026-12-12T10:00:00.000Z"));
  queue = enqueueSnapshot(queue, snapshot("2026-12-12T12:00:00.000Z"));
  // Snapshot antigo chegando atrasado não substitui o mais novo.
  queue = enqueueSnapshot(queue, snapshot("2026-12-12T11:00:00.000Z"));
  const { snapshot: pending, queue: empty } = dequeueSnapshot(queue);
  assert.equal(pending?.updatedAt, "2026-12-12T12:00:00.000Z");
  assert.equal(empty.pending, null);
});

test("isolamento: só registros do próprio usuário", () => {
  const records = [
    { id: "a", userId: "igreja-1" },
    { id: "b", userId: "igreja-2" },
    { id: "c", userId: "igreja-1" },
  ];
  assert.deepEqual(
    onlyOwnedBy(records, "igreja-1").map((r) => r.id),
    ["a", "c"],
  );
  assert.equal(isOwnedBy(records[1], "igreja-1"), false);
  assert.equal(isOwnedBy(records[0], "igreja-1"), true);
  assert.equal(isOwnedBy(null, "igreja-1"), false);
});
