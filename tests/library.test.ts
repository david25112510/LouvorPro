import assert from "node:assert/strict";
import { test } from "node:test";
import { parseBackup, serializeBackup } from "../lib/backup";
import {
  archiveSong,
  checkArrangement,
  createSong,
  describeSongChanges,
  duplicateSong,
  emptyTrash,
  executionPhrases,
  filterSongs,
  findDuplicates,
  formatDuration,
  libraryFacets,
  parseArrangement,
  parseDuration,
  registerSongUse,
  restoreSong,
  songMatchesQuery,
  trashDaysLeft,
  trashSong,
} from "../lib/library";
import { normalizeSectionName, parseLyrics } from "../lib/lyrics";
import { parseSongs, DEFAULT_SETTINGS } from "../lib/schemas";
import { pruneSetlist } from "../lib/setlist";
import {
  libraryToText,
  parseSongFile,
  parseSongText,
  prepareImport,
  serializeSongFile,
  songToText,
} from "../lib/song-io";
import type { Song } from "../lib/types";

const NOW = "2026-12-13T10:00:00.000Z";

function song(overrides: Partial<Song> = {}): Song {
  return createSong(
    {
      title: "Manhã raiando",
      artist: "Ministério Exemplo",
      composers: ["Autora Exemplo"],
      musicalKey: "G",
      tags: ["ceia"],
      categories: ["Adoração"],
      phrases: parseLyrics(
        "[Verso 1]\nQuando a noite tentou\n[Refrão]\nLevanta, minha alma\n[Verso 2]\nTua voz atravessou\n[Ponte]\nE eu soube que não estou só",
      ),
      ...overrides,
    },
    NOW,
  );
}

// ---- Migração de dados antigos ----

test("migração: música antiga sem campos da Fase 5 ganha padrões sem perda", () => {
  const [migrated] = parseSongs([
    {
      id: "antiga",
      title: "Louvor antigo",
      artist: "Ministério",
      phrases: [{ id: "f1", text: "Frase", section: "Verso" }],
      createdAt: NOW,
      updatedAt: NOW,
    },
  ]);
  assert.equal(migrated.title, "Louvor antigo");
  assert.deepEqual(migrated.composers, []);
  assert.equal(migrated.language, "pt-BR");
  assert.deepEqual(migrated.tags, []);
  assert.equal(migrated.favorite, false);
  assert.equal(migrated.archived, false);
  assert.equal(migrated.useCount, 0);
  assert.deepEqual(migrated.arrangement, []);
  assert.deepEqual(migrated.history, []);
  assert.equal(migrated.phrases[0].text, "Frase");
});

test("migração: campo novo com tipo errado saneia sem derrubar a música", () => {
  const [migrated] = parseSongs([
    {
      id: "quebrada",
      title: "Sobrevive",
      composers: "não-lista",
      tags: ["ceia", 42, " ceia ", ""],
      bpm: 9999,
      year: "ontem",
      favorite: "sim",
      useCount: -3,
      deletedAt: "não-data",
      history: [{ at: NOW, summary: "Ok" }, { lixo: true }],
      phrases: [{ id: "f1", text: "Frase", custom: "talvez" }],
      createdAt: NOW,
      updatedAt: NOW,
    },
  ]);
  assert.equal(migrated.title, "Sobrevive");
  assert.deepEqual(migrated.composers, []);
  assert.deepEqual(migrated.tags, ["ceia"]);
  assert.equal(migrated.bpm, undefined);
  assert.equal(migrated.year, undefined);
  assert.equal(migrated.favorite, false);
  assert.equal(migrated.useCount, 0);
  assert.equal(migrated.deletedAt, undefined);
  assert.deepEqual(migrated.history, [{ at: NOW, summary: "Ok" }]);
  assert.equal(migrated.phrases[0].custom, undefined);
});

test("backup v1 importa migrando; backup novo é v2 e preserva campos", () => {
  const v1 = JSON.stringify({
    app: "louvorpro",
    version: 1,
    exportedAt: NOW,
    songs: [
      {
        id: "a",
        title: "Do backup antigo",
        phrases: [{ id: "f1", text: "Frase" }],
        createdAt: NOW,
        updatedAt: NOW,
      },
    ],
    setlist: ["a"],
    settings: DEFAULT_SETTINGS,
  });
  const importedV1 = parseBackup(v1);
  assert.equal(importedV1.ok, true);
  if (importedV1.ok) {
    assert.equal(importedV1.data.songs[0].language, "pt-BR");
    assert.deepEqual(importedV1.data.setlist, ["a"]);
  }

  const rich = song({ favorite: true, useCount: 7, arrangement: ["Refrão"] });
  const parsed = parseBackup(
    serializeBackup({ songs: [rich], setlist: [rich.id], settings: DEFAULT_SETTINGS, services: [], activeServiceId: null }),
  );
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.data.songs[0].favorite, true);
    assert.equal(parsed.data.songs[0].useCount, 7);
    assert.deepEqual(parsed.data.songs[0].arrangement, ["Refrão"]);
  }
});

// ---- Seções e ordem de execução ----

test("seções conhecidas normalizam (acentos, inglês, abreviações)", () => {
  assert.equal(normalizeSectionName("refrao"), "Refrão");
  assert.equal(normalizeSectionName("CHORUS"), "Refrão");
  assert.equal(normalizeSectionName("verso 2"), "Verso 2");
  assert.equal(normalizeSectionName("v1"), "Verso 1");
  assert.equal(normalizeSectionName("pre-chorus"), "Pré-refrão");
  assert.equal(normalizeSectionName("Aviso"), "Aviso");
  const phrases = parseLyrics("[intro]\nA\n[ponte]\nB");
  assert.deepEqual(
    phrases.map((phrase) => phrase.section),
    ["Introdução", "Ponte"],
  );
});

test("ordem de execução repete seções e respeita a sequência", () => {
  const arranged = song({
    arrangement: ["Verso 1", "Refrão", "Verso 2", "Refrão", "Ponte", "Refrão"],
  });
  assert.deepEqual(
    executionPhrases(arranged).map((phrase) => phrase.text),
    [
      "Quando a noite tentou",
      "Levanta, minha alma",
      "Tua voz atravessou",
      "Levanta, minha alma",
      "E eu soube que não estou só",
      "Levanta, minha alma",
    ],
  );
});

test("sem arranjo, execução é a ordem natural; arranjo quebrado não esvazia", () => {
  assert.deepEqual(
    executionPhrases(song()).map((phrase) => phrase.text),
    [
      "Quando a noite tentou",
      "Levanta, minha alma",
      "Tua voz atravessou",
      "E eu soube que não estou só",
    ],
  );
  const broken = song({ arrangement: ["Seção que não existe"] });
  assert.equal(executionPhrases(broken).length, 4);
  const check = checkArrangement(
    song({ arrangement: ["Refrão", "Inventada"] }),
  );
  assert.deepEqual(check.unknown, ["Inventada"]);
  assert.deepEqual(check.unused, ["Verso 1", "Verso 2", "Ponte"]);
});

test("parseArrangement aceita abreviações e separadores", () => {
  assert.deepEqual(parseArrangement("V1, R, V2 > R; Ponte, R"), [
    "Verso 1",
    "Refrão",
    "Verso 2",
    "Refrão",
    "Ponte",
    "Refrão",
  ]);
  assert.deepEqual(parseArrangement(""), []);
});

// ---- Busca, filtros, ordenação ----

test("busca tolera acentos e casa título, trecho, autor e etiqueta", () => {
  const item = song();
  assert.equal(songMatchesQuery(item, "manha"), true);
  assert.equal(songMatchesQuery(item, "alma"), true);
  assert.equal(songMatchesQuery(item, "autora exemplo"), true);
  assert.equal(songMatchesQuery(item, "ceia"), true);
  assert.equal(songMatchesQuery(item, "inexistente"), false);
  assert.equal(songMatchesQuery(item, ""), true);
});

test("filtros combináveis: visão, categoria, etiqueta, tom e idioma", () => {
  const a = song({ title: "A", favorite: true });
  const b = song({
    title: "B",
    musicalKey: "D",
    categories: ["Celebração"],
    tags: ["batismo"],
    language: "en",
  });
  const archived = archiveSong(song({ title: "C" }), true, NOW);
  const trashed = trashSong(song({ title: "D" }), NOW);
  const all = [a, b, archived, trashed];

  assert.deepEqual(
    filterSongs(all).map((item) => item.title),
    ["A", "B"],
  );
  assert.deepEqual(
    filterSongs(all, { view: "favoritas" }).map((item) => item.title),
    ["A"],
  );
  assert.deepEqual(
    filterSongs(all, { category: "celebracao" }).map((item) => item.title),
    ["B"],
  );
  assert.deepEqual(
    filterSongs(all, { tag: "CEIA", musicalKey: "g" }).map(
      (item) => item.title,
    ),
    ["A"],
  );
  assert.deepEqual(
    filterSongs(all, { language: "en" }).map((item) => item.title),
    ["B"],
  );
  assert.deepEqual(
    filterSongs(all, { view: "arquivadas" }).map((item) => item.title),
    ["C"],
  );
  assert.deepEqual(
    filterSongs(all, { view: "lixeira" }).map((item) => item.title),
    ["D"],
  );
});

test("recentes e mais utilizadas ordenam pelo uso", () => {
  const now = new Date("2026-12-13T12:00:00.000Z");
  const recent = song({
    title: "Recente",
    useCount: 2,
    lastUsedAt: "2026-12-10T12:00:00.000Z",
  });
  const old = song({
    title: "Antiga",
    useCount: 9,
    lastUsedAt: "2026-01-01T12:00:00.000Z",
  });
  const never = song({ title: "Nunca" });
  assert.deepEqual(
    filterSongs([old, never, recent], { view: "recentes", now }).map(
      (item) => item.title,
    ),
    ["Recente"],
  );
  assert.deepEqual(
    filterSongs([recent, never, old], { view: "mais-utilizadas", now }).map(
      (item) => item.title,
    ),
    ["Antiga", "Recente"],
  );
  assert.deepEqual(
    filterSongs([recent, old], { sort: "ultima-utilizacao" }).map(
      (item) => item.title,
    ),
    ["Recente", "Antiga"],
  );
});

test("facets listam só valores de músicas ativas", () => {
  const facets = libraryFacets([
    song(),
    archiveSong(song({ tags: ["arquivada"] }), true, NOW),
  ]);
  assert.deepEqual(facets.tags, ["ceia"]);
  assert.deepEqual(facets.categories, ["Adoração"]);
  assert.deepEqual(facets.musicalKeys, ["G"]);
  assert.deepEqual(facets.languages, ["pt-BR"]);
});

// ---- Arquivar, lixeira, duplicar, uso, histórico ----

test("arquivar some do padrão e do setlist; desarquivar devolve", () => {
  const item = song();
  const archived = archiveSong(item, true, NOW);
  assert.equal(archived.archived, true);
  assert.deepEqual(pruneSetlist([item.id], [archived]), []);
  assert.equal(archived.history.at(-1)?.summary, "Arquivada");
  const back = archiveSong(archived, false, NOW);
  assert.equal(back.archived, false);
  assert.deepEqual(pruneSetlist([item.id], [back]), [item.id]);
});

test("lixeira: exclusão suave, restauração, prazo e esvaziar", () => {
  const item = song();
  const trashed = trashSong(item, NOW);
  assert.equal(trashed.deletedAt, NOW);
  assert.equal(filterSongs([trashed]).length, 0);
  assert.equal(
    trashDaysLeft(trashed, new Date("2026-12-23T10:00:00.000Z")),
    20,
  );
  const restored = restoreSong(trashed, NOW);
  assert.equal(restored.deletedAt, undefined);
  assert.equal(restored.history.at(-1)?.summary, "Restaurada da lixeira");
  assert.deepEqual(emptyTrash([item, trashed]), [item]);
});

test("duplicar gera ids novos, zera uso e marca cópia", () => {
  const original = song({ useCount: 5, favorite: true });
  const copy = duplicateSong(original, NOW);
  assert.notEqual(copy.id, original.id);
  assert.equal(copy.title, "Manhã raiando (cópia)");
  assert.equal(copy.useCount, 0);
  assert.equal(copy.favorite, false);
  assert.notEqual(copy.phrases[0].id, original.phrases[0].id);
  assert.equal(copy.phrases[0].text, original.phrases[0].text);
});

test("registerSongUse conta e marca última utilização", () => {
  const used = registerSongUse(song(), NOW);
  assert.equal(used.useCount, 1);
  assert.equal(used.lastUsedAt, NOW);
  assert.equal(registerSongUse(used, NOW).useCount, 2);
});

test("histórico resume o que mudou e ignora salvamento sem mudança", () => {
  const before = song();
  assert.equal(describeSongChanges(before, { ...before }), null);
  const after = { ...before, musicalKey: "A", tags: ["ceia", "batismo"] };
  assert.equal(describeSongChanges(before, after), "Alterado: tom, etiquetas");
});

// ---- Importação/exportação ----

test("JSON versionado: exportar e importar preserva a música completa", () => {
  const rich = song({
    alternateTitle: "Como a igreja conhece",
    album: "Álbum Exemplo",
    year: 2024,
    bpm: 72,
    timeSignature: "6/8",
    durationSec: 270,
    ccli: "1234567",
    arrangement: ["Verso 1", "Refrão"],
    phrases: [
      ...song().phrases,
      { id: "aviso", text: "Aviso", section: "Aviso", custom: true },
    ],
  });
  const result = parseSongFile(serializeSongFile([rich], "musica", NOW));
  assert.equal(result.ok, true);
  if (result.ok) {
    const [imported] = result.songs;
    assert.equal(imported.alternateTitle, "Como a igreja conhece");
    assert.equal(imported.ccli, "1234567");
    assert.equal(imported.bpm, 72);
    assert.deepEqual(imported.arrangement, ["Verso 1", "Refrão"]);
    assert.equal(imported.phrases.at(-1)?.custom, true);
  }
});

test("JSON inválido ou de outro formato é rejeitado com mensagem", () => {
  assert.equal(parseSongFile("não json").ok, false);
  assert.equal(parseSongFile('{"app":"outro","songs":[]}').ok, false);
  const wrongVersion = parseSongFile(
    JSON.stringify({
      app: "louvorpro",
      kind: "biblioteca",
      version: 99,
      exportedAt: NOW,
      songs: [],
    }),
  );
  assert.equal(wrongVersion.ok, false);
});

test("texto legível exporta e importa de volta com metadados", () => {
  const rich = song({
    musicalKey: "Bb",
    bpm: 80,
    durationSec: 245,
    arrangement: ["Verso 1", "Refrão", "Ponte", "Refrão"],
  });
  const text = songToText(rich);
  assert.match(text, /Título: Manhã raiando/);
  assert.match(text, /Tom: Bb/);
  const result = parseSongText(text);
  assert.equal(result.ok, true);
  if (result.ok) {
    const [imported] = result.songs;
    assert.equal(imported.title, "Manhã raiando");
    assert.equal(imported.artist, "Ministério Exemplo");
    assert.deepEqual(imported.composers, ["Autora Exemplo"]);
    assert.equal(imported.musicalKey, "Bb");
    assert.equal(imported.bpm, 80);
    assert.equal(imported.durationSec, 245);
    assert.deepEqual(imported.arrangement, [
      "Verso 1",
      "Refrão",
      "Ponte",
      "Refrão",
    ]);
    assert.equal(imported.phrases.length, 4);
  }
});

test("texto sem cabeçalho: primeira linha é o título", () => {
  const result = parseSongText(
    "Louvor colado\n[Verso]\nPrimeira frase\n[Refrão]\nOutra frase",
  );
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.songs[0].title, "Louvor colado");
    assert.equal(result.songs[0].phrases.length, 2);
  }
  assert.equal(parseSongText("").ok, false);
  assert.equal(parseSongText("Só uma linha").ok, false);
});

test("biblioteca em texto importa todos os blocos", () => {
  const text = libraryToText([
    song({ title: "Uma" }),
    song({ title: "Outra" }),
  ]);
  const result = parseSongText(text);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.deepEqual(
      result.songs.map((item) => item.title),
      ["Uma", "Outra"],
    );
  }
});

test("duplicadas são sinalizadas e importação nunca sobrescreve", () => {
  const existing = song();
  const duplicate = song({ title: "manha raiando" });
  const fresh = song({ title: "Nova de verdade" });
  assert.deepEqual(findDuplicates([duplicate, fresh], [existing]), [
    duplicate,
  ]);

  const onlyNew = prepareImport(
    [duplicate, fresh],
    [existing],
    "somente-novas",
    NOW,
  );
  assert.deepEqual(
    onlyNew.songs.map((item) => item.title),
    ["Nova de verdade"],
  );
  assert.equal(onlyNew.skipped.length, 1);
  assert.notEqual(onlyNew.songs[0].id, fresh.id);

  const allCopies = prepareImport(
    [duplicate, fresh],
    [existing],
    "todas-como-copia",
    NOW,
  );
  assert.deepEqual(
    allCopies.songs.map((item) => item.title),
    ["manha raiando (cópia)", "Nova de verdade"],
  );
  assert.ok(allCopies.songs.every((item) => item.id !== existing.id));
});

test("duração: formata e interpreta", () => {
  assert.equal(formatDuration(245), "4:05");
  assert.equal(formatDuration(undefined), "");
  assert.equal(parseDuration("4:05"), 245);
  assert.equal(parseDuration("245"), 245);
  assert.equal(parseDuration("4m5s"), 245);
  assert.equal(parseDuration("lixo"), undefined);
});
