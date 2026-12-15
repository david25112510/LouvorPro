import assert from "node:assert/strict";
import { test } from "node:test";
import {
  applyBackup,
  createBackup,
  MAX_BACKUP_FILE_CHARS,
  parseBackup,
  serializeBackup,
  summarizeBackup,
} from "../lib/backup";
import { DEFAULT_SETTINGS } from "../lib/schemas";
import type { Song } from "../lib/types";

/** Saneamento P2-11 — backup: integridade, malícia, restauração. */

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
    phrases: [{ id: `${id}-f`, text: "Letra" }],
    createdAt: "2026-12-14T10:00:00.000Z",
    updatedAt: "2026-12-14T10:00:00.000Z",
  } as Song;
}

const data = {
  songs: [song("a", "Música A")],
  setlist: ["a"],
  settings: DEFAULT_SETTINGS,
  services: [],
  activeServiceId: null,
};

test("P2-11: ida e volta completa preserva biblioteca e configurações", () => {
  const parsed = parseBackup(serializeBackup(data));
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.checksumValid, true);
    assert.deepEqual(parsed.data.songs.map((s) => s.title), ["Música A"]);
    const summary = summarizeBackup(parsed);
    assert.equal(summary.songs, 1);
  }
});

test("P2-11: arquivo adulterado é recusado sem tocar nos dados", () => {
  const file = createBackup(data) as unknown as Record<string, unknown>;
  file.songs = [song("a", "Adulterada")];
  const parsed = parseBackup(JSON.stringify(file));
  assert.equal(parsed.ok, false);
});

test("P2-11: importação maliciosa — gigante, proto e tipos errados", () => {
  assert.equal(parseBackup("x".repeat(MAX_BACKUP_FILE_CHARS + 1)).ok, false);
  assert.equal(parseBackup('{"__proto__":{"polluted":true}}').ok, false);
  assert.equal(({} as Record<string, unknown>).polluted, undefined);
  const file = createBackup(data) as unknown as Record<string, unknown>;
  file.songs = "não é lista";
  assert.equal(parseBackup(JSON.stringify(file)).ok, false);
  assert.equal(parseBackup("não é json").ok, false);
  assert.equal(parseBackup(null).ok, false);
});

test("P2-11: restaurar substituindo e mesclando (rollback por ponto)", () => {
  const current = { ...data, songs: [song("b", "Atual")] };
  const incoming = parseBackup(serializeBackup(data));
  assert.equal(incoming.ok, true);
  if (!incoming.ok) return;
  const replaced = applyBackup(current, incoming.data, "substituir");
  assert.deepEqual(replaced.data.songs.map((s) => s.id), ["a"]);
  const merged = applyBackup(current, incoming.data, "mesclar");
  assert.deepEqual(merged.data.songs.map((s) => s.id).sort(), ["a", "b"]);
});
