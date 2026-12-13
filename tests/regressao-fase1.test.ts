import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createBackup,
  parseBackup,
  serializeBackup,
} from "../lib/backup";
import { parseLyrics, splitLongLine } from "../lib/lyrics";
import {
  buildPhraseKey,
  clampRevealed,
  phraseSizeTier,
} from "../lib/phraseKey";
import { shouldAcceptProjectionState } from "../lib/projection";
import {
  decideSeed,
  parseStoredSetlist,
  parseStoredSettings,
  parseStoredSongs,
} from "../lib/repository";
import {
  clampSettings,
  DEFAULT_SETTINGS,
  parseBibleHistory,
  parseProjectionMessage,
  parseProjectionState,
  parseSetlist,
  parseSongs,
  parseStoredSnapshot,
  projectionStateSchema,
  settingsSchema,
  snapshotSchema,
  songSchema,
} from "../lib/schemas";
import { pruneSetlist, reorderSetlist } from "../lib/setlist";
import type { ProjectionState, Song } from "../lib/types";

function song(id: string, title = `Música ${id}`): Song {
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
    phrases: [{ id: `${id}-f1`, text: "Frase", section: "Verso" }],
    createdAt: "2026-12-12T10:00:00.000Z",
    updatedAt: "2026-12-12T10:00:00.000Z",
  };
}

// ---- 1. Exemplo só semeia uma vez ----

test("seed: primeira abertura cria o exemplo uma única vez", () => {
  assert.deepEqual(
    decideSeed({ seeded: false, songsCount: 0, setlistCount: 0 }),
    { shouldSeed: true, markSeeded: true },
  );
});

test("seed: excluir todas as músicas não recria o exemplo", () => {
  assert.deepEqual(
    decideSeed({ seeded: true, songsCount: 0, setlistCount: 0 }),
    { shouldSeed: false, markSeeded: false },
  );
});

test("seed: migração de quem já tinha dados marca sem semear", () => {
  assert.deepEqual(
    decideSeed({ seeded: false, songsCount: 3, setlistCount: 0 }),
    { shouldSeed: false, markSeeded: true },
  );
  // Biblioteca vazia mas setlist antigo presente: também não recria.
  assert.deepEqual(
    decideSeed({ seeded: false, songsCount: 0, setlistCount: 1 }),
    { shouldSeed: false, markSeeded: true },
  );
});

// ---- 2/3. Poda e reordenação do setlist ----

test("pruneSetlist remove órfãos e duplicados preservando a ordem", () => {
  const songs = [song("a"), song("b"), song("c")];
  assert.deepEqual(pruneSetlist(["b", "excluida", "a", "b", "c"], songs), [
    "b",
    "a",
    "c",
  ]);
  assert.deepEqual(pruneSetlist([], songs), []);
  assert.deepEqual(pruneSetlist(["x"], []), []);
});

test("reorderSetlist usa índices da lista podada, não do array bruto", () => {
  const songs = [song("a"), song("b"), song("c")];
  // Array bruto tem órfão no meio; a tela mostra [a, b, c].
  // Descer o primeiro item visível (a) deve gerar [b, a, c] —
  // com índices brutos o órfão bagunçaria a ordem.
  assert.deepEqual(reorderSetlist(["a", "orfao", "b", "c"], songs, 0, 1), [
    "b",
    "a",
    "c",
  ]);
  assert.deepEqual(reorderSetlist(["a", "orfao", "b", "c"], songs, 2, 0), [
    "c",
    "a",
    "b",
  ]);
});

// ---- 4. Schemas rejeitam lixo; leituras têm fallback seguro ----

test("schemas rejeitam dados inválidos", () => {
  assert.equal(songSchema.safeParse(null).success, false);
  assert.equal(songSchema.safeParse({ id: "a" }).success, false);
  assert.equal(
    songSchema.safeParse({ ...song("a"), title: "   " }).success,
    false,
  );
  assert.equal(
    settingsSchema.safeParse({ ...DEFAULT_SETTINGS, bpm: 9999 }).success,
    false,
  );
  assert.equal(
    settingsSchema.safeParse({ ...DEFAULT_SETTINGS, pulseMode: "grito" })
      .success,
    false,
  );
  assert.equal(snapshotSchema.safeParse("lixo").success, false);
  assert.equal(projectionStateSchema.safeParse({ phrase: 42 }).success, false);
});

test("parseSongs descarta entradas quebradas e duplicadas", () => {
  const parsed = parseSongs([
    song("a"),
    { id: "quebrada" },
    "lixo",
    null,
    song("a", "Duplicada"),
    song("b"),
  ]);
  assert.deepEqual(
    parsed.map((item) => item.id),
    ["a", "b"],
  );
  assert.deepEqual(parseSongs("não é lista"), []);
  assert.deepEqual(parseSongs(undefined), []);
});

test("clampSettings limita valores e salva campo a campo", () => {
  const clamped = clampSettings({
    themeIndex: 99,
    wordMs: 10,
    bpm: 500,
    sensitivity: 42,
    pulseMode: "invalido",
  });
  assert.equal(clamped.themeIndex, 20);
  assert.equal(clamped.wordMs, 80);
  assert.equal(clamped.bpm, 240);
  assert.equal(clamped.sensitivity, 5);
  assert.equal(clamped.pulseMode, DEFAULT_SETTINGS.pulseMode);

  const partial = clampSettings({ bpm: 120, wordMs: "rápido" });
  assert.equal(partial.bpm, 120);
  assert.equal(partial.wordMs, DEFAULT_SETTINGS.wordMs);
  assert.deepEqual(clampSettings(null), DEFAULT_SETTINGS);
  assert.deepEqual(clampSettings("lixo"), DEFAULT_SETTINGS);
});

test("leituras do localStorage com lixo não quebram", () => {
  assert.deepEqual(parseStoredSongs("{json quebrado"), []);
  assert.deepEqual(parseStoredSongs(null), []);
  assert.deepEqual(parseStoredSetlist('["a", 42, "a", ""]'), ["a"]);
  assert.deepEqual(parseStoredSettings("###"), DEFAULT_SETTINGS);
  assert.deepEqual(parseSetlist({ nao: "lista" }), []);
  assert.deepEqual(parseBibleHistory(["João 3:16", 7, ""]), ["João 3:16"]);
});

test("parseStoredSnapshot salva o que dá e rejeita estrutura ausente", () => {
  assert.equal(parseStoredSnapshot(null), null);
  assert.equal(parseStoredSnapshot({ setlist: [] }), null);
  const parsed = parseStoredSnapshot({
    songs: [song("a"), { lixo: true }],
    setlist: ["a", "orfao"],
    settings: { bpm: 999 },
    updatedAt: "2026-12-12T10:00:00.000Z",
  });
  assert.equal(parsed?.songs.length, 1);
  assert.equal(parsed?.settings.bpm, 240);
});

// ---- 6. Backup export/import ----

test("backup: exportar e importar preserva dados e poda o setlist", () => {
  const data = {
    songs: [song("a"), song("b")],
    setlist: ["b", "orfao", "a"],
    settings: { ...DEFAULT_SETTINGS, bpm: 110 },
    services: [],
    activeServiceId: null,
  };
  const file = createBackup(data, "2026-12-12T22:00:00.000Z");
  assert.equal(file.app, "louvorpro");
  assert.equal(file.version, 7); // Fase 11: backup v7 (v1–v6 importáveis)
  assert.deepEqual(file.setlist, ["b", "a"]);

  const parsed = parseBackup(serializeBackup(data, "2026-12-12T22:00:00.000Z"));
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.deepEqual(
      parsed.data.songs.map((item) => item.id),
      ["a", "b"],
    );
    assert.deepEqual(parsed.data.setlist, ["b", "a"]);
    assert.equal(parsed.data.settings.bpm, 110);
  }
});

test("backup: arquivo inválido é rejeitado com mensagem clara", () => {
  for (const input of [
    "não é json",
    "{}",
    JSON.stringify({ app: "outro", version: 1 }),
    JSON.stringify({ app: "louvorpro", version: 99 }),
    JSON.stringify({
      app: "louvorpro",
      version: 1,
      exportedAt: "2026-12-12T22:00:00.000Z",
      songs: [{ id: "quebrada" }],
      setlist: [],
      settings: DEFAULT_SETTINGS,
    }),
    JSON.stringify({
      app: "louvorpro",
      version: 1,
      exportedAt: "2026-12-12T22:00:00.000Z",
      songs: [],
      setlist: "não-lista",
      settings: DEFAULT_SETTINGS,
    }),
  ]) {
    const parsed = parseBackup(input);
    assert.equal(parsed.ok, false, input);
    if (!parsed.ok) assert.ok(parsed.error.length > 10);
  }
});

test("backup vazio válido importa como biblioteca vazia", () => {
  const parsed = parseBackup(
    serializeBackup({ songs: [], setlist: [], settings: DEFAULT_SETTINGS, services: [], activeServiceId: null }),
  );
  assert.equal(parsed.ok, true);
  if (parsed.ok) assert.deepEqual(parsed.data.songs, []);
});

// ---- 11. Mensagens de projeção validadas e ordem ----

function projectionState(
  overrides: Partial<ProjectionState> = {},
): ProjectionState {
  return {
    phrase: "Frase",
    nextPhrase: "",
    songTitle: "Música",
    themeIndex: 0,
    wordMs: 420,
    emergency: false,
    phraseKey: "chave",
    updatedAt: 1000,
    ...overrides,
  };
}

test("mensagens de projeção inválidas são descartadas", () => {
  assert.equal(parseProjectionMessage(null), null);
  assert.equal(parseProjectionMessage({ type: "state", state: {} }), null);
  assert.equal(parseProjectionMessage({ type: "pulse", strength: 9 }), null);
  assert.equal(parseProjectionMessage({ type: "desconhecido" }), null);
  assert.deepEqual(parseProjectionMessage({ type: "request-state" }), {
    type: "request-state",
  });
  assert.deepEqual(parseProjectionMessage({ type: "pulse", strength: 0.5 }), {
    type: "pulse",
    strength: 0.5,
  });
  assert.equal(parseProjectionState("lixo"), null);
});

test("projeção ignora estado antigo fora de ordem (seq/session)", () => {
  const current = projectionState({ seq: 5, session: "op-1", updatedAt: 5000 });
  assert.equal(
    shouldAcceptProjectionState(
      current,
      projectionState({ seq: 4, session: "op-1", updatedAt: 6000 }),
    ),
    false,
  );
  assert.equal(
    shouldAcceptProjectionState(
      current,
      projectionState({ seq: 6, session: "op-1", updatedAt: 4000 }),
    ),
    true,
  );
  // Outra sessão do operador: vale o updatedAt mais recente.
  assert.equal(
    shouldAcceptProjectionState(
      current,
      projectionState({ seq: 1, session: "op-2", updatedAt: 6000 }),
    ),
    true,
  );
  assert.equal(
    shouldAcceptProjectionState(
      current,
      projectionState({ seq: 1, session: "op-2", updatedAt: 4000 }),
    ),
    false,
  );
  // Estado aguardando (updatedAt 0) aceita qualquer estado real.
  assert.equal(
    shouldAcceptProjectionState(
      projectionState({ updatedAt: 0 }),
      projectionState({ updatedAt: 10 }),
    ),
    true,
  );
});

// ---- 14. Letras extensas ----

test("splitLongLine quebra linha longa em fronteira natural", () => {
  const line =
    "Quando a noite tentou me convencer de que o silêncio era o meu lugar, " +
    "a tua voz atravessou a escuridão e eu soube que não estou só, " +
    "porque o teu amor me alcançou no caminho e a festa já vai começar";
  const chunks = splitLongLine(line);
  assert.ok(chunks.length >= 2);
  for (const chunk of chunks) assert.ok(chunk.length <= 100, chunk);
  // Nenhuma palavra se perde na quebra.
  assert.equal(chunks.join(" ").replace(/\s+/g, " "), line);
});

test("splitLongLine prefere vírgula/ponto e corta palavra gigante", () => {
  const withComma = `${"a".repeat(60)}, ${"b".repeat(60)}`;
  assert.deepEqual(splitLongLine(withComma), [
    `${"a".repeat(60)},`,
    "b".repeat(60),
  ]);
  const giant = "x".repeat(250);
  const chunks = splitLongLine(giant);
  assert.ok(chunks.every((chunk) => chunk.length <= 100));
  assert.equal(chunks.join(""), giant);
  assert.deepEqual(splitLongLine("frase curta"), ["frase curta"]);
});

test("parseLyrics quebra linha longa preservando a seção", () => {
  const longLine = Array.from({ length: 30 }, () => "palavra").join(" ");
  const phrases = parseLyrics(`[Refrão]\n${longLine}\nFrase final`);
  assert.ok(phrases.length >= 3);
  assert.ok(phrases.every((phrase) => phrase.section === "Refrão"));
  assert.ok(phrases.every((phrase) => phrase.text.length <= 100));
  assert.equal(phrases[phrases.length - 1].text, "Frase final");
});

test("phraseSizeTier reduz a faixa conforme o tamanho da frase", () => {
  assert.equal(phraseSizeTier("Levanta, minha alma, e canta"), 0);
  const words = (count: number) =>
    Array.from({ length: count }, () => "palavra").join(" ");
  assert.equal(phraseSizeTier(words(8)), 1);
  assert.equal(phraseSizeTier(words(12)), 2);
  assert.equal(phraseSizeTier(words(16)), 3);
  assert.equal(phraseSizeTier(words(26)), 4);
  // Palavra única gigante também desce de faixa.
  assert.equal(phraseSizeTier("x".repeat(60)), 2);
});

// ---- 15. Editar frase projetada reinicia a animação ----

test("phraseKey muda quando o texto da frase muda", () => {
  const base = {
    songId: "musica-1",
    phraseIndex: 2,
    phraseText: "Teu amor me alcançou",
    nextPhraseText: "No caminho",
  };
  assert.equal(buildPhraseKey(base), buildPhraseKey({ ...base }));
  assert.notEqual(
    buildPhraseKey(base),
    buildPhraseKey({ ...base, phraseText: "Teu amor me alcançou!" }),
  );
  assert.notEqual(
    buildPhraseKey(base),
    buildPhraseKey({ ...base, nextPhraseText: "Outra próxima" }),
  );
  assert.notEqual(
    buildPhraseKey(base),
    buildPhraseKey({ ...base, emergency: true }),
  );
});

test("clampRevealed nunca passa do total de palavras", () => {
  assert.equal(clampRevealed(99, 5), 5);
  assert.equal(clampRevealed(3, 5), 3);
  assert.equal(clampRevealed(0, 5), 1);
  assert.equal(clampRevealed(3, 0), 0);
  assert.equal(clampRevealed(Number.NaN, 5), 1);
});
