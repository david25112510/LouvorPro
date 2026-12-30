import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createSessionGeneration,
  planContextSwitch,
  scopedStorageKey,
  LOCAL_CONTEXT,
} from "../lib/namespace";

/**
 * Saneamento P0-2 — isolamento por conta/igreja/modo local no mesmo
 * navegador, inclusive offline: alternar contextos nunca vaza nem
 * mescla dados; legado sem dono só entra por importação explícita.
 */

// localStorage falso instalado antes de importar o repository.
const backing = new Map<string, string>();
(globalThis as Record<string, unknown>).window = {
  localStorage: {
    getItem: (k: string) => backing.get(k) ?? null,
    setItem: (k: string, v: string) => void backing.set(k, v),
    removeItem: (k: string) => void backing.delete(k),
  },
  dispatchEvent: () => true,
  addEventListener: () => undefined,
  removeEventListener: () => undefined,
  setTimeout,
  clearTimeout,
};

import * as repo from "../lib/repository";
import { createSong } from "../lib/library";

function song(title: string) {
  return createSong({ title, phrases: [] });
}

test("P0-2: chaves físicas são distintas por conta, igreja e local", () => {
  const base = repo.STORAGE_KEYS.songs;
  const a = scopedStorageKey(base, { kind: "user", userId: "u1" });
  const b = scopedStorageKey(base, { kind: "user", userId: "u2" });
  const c1 = scopedStorageKey(base, { kind: "user", userId: "u1", churchId: "ig1" });
  const c2 = scopedStorageKey(base, { kind: "user", userId: "u1", churchId: "ig2" });
  assert.equal(new Set([base, a, b, c1, c2]).size, 5);
  // Aparelho não ganha namespace.
  assert.equal(
    scopedStorageKey(repo.STORAGE_KEYS.deviceId, { kind: "user", userId: "u1" }),
    repo.STORAGE_KEYS.deviceId,
  );
});

test("P0-2: duas contas + local alternando sem vazamento (offline)", () => {
  backing.clear();
  repo.setStorageContext(LOCAL_CONTEXT);
  repo.saveSongs([song("Local legado")]);

  repo.setStorageContext({ kind: "user", userId: "conta-a" });
  assert.deepEqual(repo.loadSongs(), []); // legado NÃO mescla sozinho
  repo.saveSongs([song("Da conta A")]);
  repo.saveSyncQueue({
    operations: [],
  } as never);

  repo.setStorageContext({ kind: "user", userId: "conta-b" });
  assert.deepEqual(repo.loadSongs(), []);
  repo.saveSongs([song("Da conta B")]);

  repo.setStorageContext({ kind: "user", userId: "conta-a" });
  assert.deepEqual(repo.loadSongs().map((s) => s.title), ["Da conta A"]);

  repo.setStorageContext({ kind: "user", userId: "conta-b" });
  assert.deepEqual(repo.loadSongs().map((s) => s.title), ["Da conta B"]);

  repo.setStorageContext(LOCAL_CONTEXT);
  assert.deepEqual(repo.loadSongs().map((s) => s.title), ["Local legado"]);
});

test("P0-2: duas igrejas da mesma conta isoladas entre si", () => {
  backing.clear();
  repo.setStorageContext({ kind: "user", userId: "u1", churchId: "igreja-1" });
  repo.saveSongs([song("Igreja 1")]);
  repo.setStorageContext({ kind: "user", userId: "u1", churchId: "igreja-2" });
  assert.deepEqual(repo.loadSongs(), []);
  repo.saveSongs([song("Igreja 2")]);
  repo.setStorageContext({ kind: "user", userId: "u1", churchId: "igreja-1" });
  assert.deepEqual(repo.loadSongs().map((s) => s.title), ["Igreja 1"]);
  repo.setStorageContext(LOCAL_CONTEXT);
});

test("P0-2: importação explícita lê o legado sem apagar nem mesclar", () => {
  backing.clear();
  repo.setStorageContext(LOCAL_CONTEXT);
  repo.saveSongs([song("Legado")]);
  repo.setStorageContext({ kind: "user", userId: "nova" });
  const legacy = repo.withStorageContext(LOCAL_CONTEXT, () =>
    repo.loadLocalSnapshot(),
  );
  assert.deepEqual(legacy.songs.map((s) => s.title), ["Legado"]);
  // Contexto restaurado e legado intacto.
  assert.deepEqual(repo.loadSongs(), []);
  repo.setStorageContext(LOCAL_CONTEXT);
  assert.deepEqual(repo.loadSongs().map((s) => s.title), ["Legado"]);
});

test("P0-2: plano de troca suspende/cancela/preserva e geração descarta atraso", () => {
  const plan = planContextSwitch(
    { kind: "user", userId: "a" },
    { kind: "user", userId: "b" },
  );
  assert.equal(plan.changed, true);
  assert.equal(plan.suspendPreviousSync, true);
  assert.equal(plan.cancelInFlight, true);
  assert.equal(plan.preservePreviousData, true);
  assert.equal(plan.loadOnlyNewContext, true);
  assert.equal(plan.legacyImportExplicitOnly, true);
  const gen = createSessionGeneration();
  const before = gen.current;
  gen.advance();
  assert.equal(gen.isCurrent(before), false);
  assert.equal(gen.isCurrent(gen.current), true);
});

test("P0-2: evento storage de outro contexto é ignorado", () => {
  repo.setStorageContext({ kind: "user", userId: "a" });
  const keyA = scopedStorageKey(repo.STORAGE_KEYS.songs, {
    kind: "user",
    userId: "a",
  });
  const keyB = scopedStorageKey(repo.STORAGE_KEYS.songs, {
    kind: "user",
    userId: "b",
  });
  assert.equal(repo.isActiveStorageKey(keyA, repo.STORAGE_KEYS.songs), true);
  assert.equal(repo.isActiveStorageKey(keyB, repo.STORAGE_KEYS.songs), false);
  assert.equal(
    repo.isActiveStorageKey(repo.STORAGE_KEYS.songs, repo.STORAGE_KEYS.songs),
    false,
  );
  repo.setStorageContext(LOCAL_CONTEXT);
});

test("Bíblia: migração de traduções e fallback sem IndexedDB mantêm versões e contextos isolados", async () => {
  backing.clear();
  const a = { kind: "user", userId: "biblia-a" } as const;
  const b = { kind: "user", userId: "biblia-b" } as const;
  const legacy = { "importada-legado": { jo: [["Fixture legado"]] } };
  backing.set(scopedStorageKey(repo.STORAGE_KEYS.bibleTranslations, a), JSON.stringify(legacy));
  assert.equal((await repo.loadImportedBibleTexts(a))["importada-legado"].jo[0][0], "Fixture legado");
  assert.equal((await repo.saveImportedBibleText("importada-nova", { jo: [["Fixture nova"]] }, a)).ok, true);
  assert.deepEqual(Object.keys(await repo.loadImportedBibleTexts(a)).sort(), ["importada-legado", "importada-nova"]);
  assert.deepEqual(Object.keys(await repo.loadImportedBibleTexts(b)), []);
  assert.equal((await repo.saveImportedBibleText("importada-nova", { jo: [["Sobrescrita não autorizada"]] }, a)).ok, false);
  assert.equal((await repo.loadImportedBibleTexts(a))["importada-nova"].jo[0][0], "Fixture nova");
  assert.equal((await repo.removeImportedBibleText("importada-legado", a)).ok, true);
  assert.deepEqual(Object.keys(await repo.loadImportedBibleTexts(a)), ["importada-nova"]);
  assert.equal(backing.has(scopedStorageKey(repo.STORAGE_KEYS.bibleTranslations, a)), false);
  assert.deepEqual(Object.keys(await repo.loadImportedBibleTexts(LOCAL_CONTEXT)), []);
});
