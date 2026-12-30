import assert from "node:assert/strict";
import { test } from "node:test";
import {
  bibleFontScale,
  fetchPassage,
  fetchPassages,
  formatReference,
  highlightSegments,
  importedBookProvider,
  keywordTerms,
  paginatePassage,
  parseImportedTranslation,
  parseReference,
  parseReferences,
  searchBibleByKeyword,
  searchInBooks,
  type BookProvider,
} from "../lib/bible";
import {
  addBookmark,
  addHistory,
  addToBibleList,
  availableTranslations,
  createBibleList,
  defaultBibleSettings,
  isFavorite,
  normalizeBibleSettings,
  noteForReference,
  planProgress,
  toggleFavorite,
  togglePlanItemDone,
  upsertNote,
  verseOfDayReference,
} from "../lib/bible-library";
import { createBackup, parseBackup, serializeBackup } from "../lib/backup";
import {
  clampSettings,
  DEFAULT_SETTINGS,
  parseLocalStateMessage,
  parseProjectionState,
  settingsSchema,
} from "../lib/schemas";

/**
 * Fase 10 da evolução (Bíblia profissional): parser ampliado, busca
 * por palavra-chave, favoritos/histórico/listas, multi-tradução com
 * importação, migração tolerante e ProjectionState v7. Textos de
 * exemplo aqui são fictícios de teste — nunca texto bíblico inventado
 * em produção.
 */

function okRef(input: string) {
  const result = parseReference(input);
  if (!result.ok) assert.fail(`esperava sucesso para "${input}": ${result.error}`);
  return result.reference;
}

test("parser: trecho atravessando capítulos", () => {
  const ref = okRef("gn 1:31-2:3");
  assert.equal(ref.chapter, 1);
  assert.equal(ref.verseStart, 31);
  assert.equal(ref.chapterEnd, 2);
  assert.equal(ref.verseEnd, 3);
  assert.equal(formatReference(ref), "Gênesis 1:31-2:3");
  // Mesmo capítulo escrito por extenso vira intervalo simples.
  assert.equal(formatReference(okRef("joao 3:16-3:18")), "João 3:16-18");
});

test("parser: capítulos inteiros em intervalo e livro de um capítulo", () => {
  assert.equal(formatReference(okRef("sl 23-24")), "Salmos 23-24");
  assert.equal(formatReference(okRef("jd 5-6")), "Judas 1:5-6");
  assert.equal(formatReference(okRef("jd 1:5-6")), "Judas 1:5-6");
  const bad = parseReference("sl 23-999");
  assert.equal(bad.ok, false);
  const backwards = parseReference("gn 2:3-1:31");
  assert.equal(backwards.ok, false);
});

test("parser: lista de referências com ; e vírgula no mesmo capítulo", () => {
  const list = parseReferences("Jo 3:16,18-20; Rm 8:28");
  assert.equal(list.ok, true);
  if (list.ok) {
    assert.deepEqual(
      list.references.map(formatReference),
      ["João 3:16", "João 3:18-20", "Romanos 8:28"],
    );
  }
  const chapters = parseReferences("sl 23; sl 24");
  assert.equal(chapters.ok, true);
  const bad = parseReferences("Jo 3; 16");
  assert.equal(bad.ok, false);
  const unknown = parseReferences("Jo 3:16; xyz 1:1");
  assert.equal(unknown.ok, false);
});

const fakeBooks = [
  {
    code: "jo",
    capitulos: [
      ["Texto de teste um.", "A graça e a verdade vieram."],
      ["Não temas, porque eu sou contigo.", "Graça sobre graça."],
    ],
  },
  {
    code: "sl",
    capitulos: [["O Senhor é o meu pastor.", "Nada me faltará."]],
  },
];

test("busca por palavra-chave: acento, termos (E) e frase entre aspas", () => {
  assert.equal(searchInBooks("graca", fakeBooks).length, 2);
  assert.equal(searchInBooks("graça verdade", fakeBooks).length, 1);
  assert.equal(searchInBooks('"graça sobre graça"', fakeBooks).length, 1);
  assert.equal(searchInBooks('"sobre verdade"', fakeBooks).length, 0);
  assert.deepEqual(keywordTerms('"não temas" pastor'), ["nao temas", "pastor"]);
  const [result] = searchInBooks("pastor", fakeBooks);
  assert.equal(result.label, "Salmos 1:1");
  assert.equal(result.contextAfter, "Nada me faltará.");
  assert.equal(result.contextBefore, undefined);
});

test("destaque da busca marca o trecho casado sem perder acento", () => {
  const segments = highlightSegments("A graça e a verdade", "graca");
  assert.deepEqual(segments, [
    { text: "A ", match: false },
    { text: "graça", match: true },
    { text: " e a verdade", match: false },
  ]);
  assert.deepEqual(highlightSegments("sem casamento", "xyz"), [
    { text: "sem casamento", match: false },
  ]);
});

test("busca progressiva: progresso, limite, falha de livro e cancelamento", async () => {
  const provider: BookProvider = async (code) => {
    const found = fakeBooks.find((book) => book.code === code);
    if (!found) throw new Error("sem rede");
    return { livro: code, capitulos: found.capitulos };
  };
  const progress: number[] = [];
  const outcome = await searchBibleByKeyword("graca", {
    provider,
    bookCodes: ["jo", "sl", "gn"],
    onProgress: (item) => progress.push(item.booksDone),
  });
  assert.equal(outcome.results.length, 2);
  assert.deepEqual(outcome.failedBooks, ["gn"]);
  assert.deepEqual(progress, [1, 2, 3]);

  const limited = await searchBibleByKeyword("graca", {
    provider,
    bookCodes: ["jo"],
    limit: 1,
  });
  assert.equal(limited.truncated, true);
  assert.equal(limited.results.length, 1);

  const controller = new AbortController();
  controller.abort();
  const cancelled = await searchBibleByKeyword("graca", {
    provider,
    bookCodes: ["jo"],
    signal: controller.signal,
  });
  assert.equal(cancelled.cancelled, true);
  assert.equal(cancelled.results.length, 0);
});

const fakeProvider: BookProvider = async (code) => {
  const found = fakeBooks.find((book) => book.code === code);
  if (!found) throw new Error("ausente");
  return { livro: code, capitulos: found.capitulos };
};

test("fetchPassage atravessa capítulos e lista vira trecho com segmentos", async () => {
  const cross = await fetchPassage(okRef("jo 1:2-2:1"), {
    provider: fakeProvider,
  });
  assert.equal(cross.ok, true);
  if (cross.ok) {
    assert.deepEqual(
      cross.passage.verses.map((verse) => `${verse.chapter}:${verse.number}`),
      ["1:2", "2:1"],
    );
    assert.equal(cross.passage.label, "João 1:2-2:1");
  }
  const parsed = parseReferences("jo 1:1; sl 1:1-2");
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    const list = await fetchPassages(parsed.references, {
      provider: fakeProvider,
    });
    assert.equal(list.ok, true);
    if (list.ok) {
      assert.equal(list.passage.label, "João 1:1; Salmos 1:1-2");
      assert.equal(list.passage.verses[1].referenceLabel, "Salmos 1:1-2");
      // Lista pagina quebrando por segmento.
      const pages = paginatePassage(list.passage.verses, "blocos");
      assert.equal(pages.length, 2);
    }
  }
  const missing = await fetchPassage(okRef("jo 1:99"), {
    provider: fakeProvider,
  });
  assert.equal(missing.ok, false);
});

test("paginação: versículo a versículo e leitura responsiva alternada", () => {
  const verses = [1, 2, 3].map((number) => ({ number, text: `v${number}` }));
  assert.equal(paginatePassage(verses, "versiculo").length, 3);
  const responsive = paginatePassage(verses, "responsiva", "congregacao");
  assert.deepEqual(
    responsive.map((page) => page[0].role),
    ["congregacao", "dirigente", "congregacao"],
  );
  assert.ok(bibleFontScale(50) > bibleFontScale(200));
  assert.ok(bibleFontScale(200) > bibleFontScale(900));
});

test("favoritos, histórico, marcador e anotação sem duplicar", () => {
  let settings = defaultBibleSettings();
  const ref = okRef("joao 3:16");
  settings = toggleFavorite(settings, ref);
  assert.equal(isFavorite(settings, ref), true);
  settings = toggleFavorite(settings, ref);
  assert.equal(isFavorite(settings, ref), false);

  settings = addHistory(settings, ref, "lida", "2026-12-13T10:00:00.000Z");
  settings = addHistory(settings, ref, "lida", "2026-12-13T11:00:00.000Z");
  settings = addHistory(settings, ref, "projetada", "2026-12-13T12:00:00.000Z");
  assert.equal(settings.history.length, 2);
  assert.equal(settings.history[0].kind, "projetada");

  settings = addBookmark(settings, ref, "Onde parei");
  assert.equal(settings.bookmarks[0].label, "Onde parei");

  settings = upsertNote(settings, ref, "Nota do operador");
  assert.equal(noteForReference(settings, ref)?.text, "Nota do operador");
  settings = upsertNote(settings, ref, "  ");
  assert.equal(noteForReference(settings, ref), undefined);
});

test("listas e plano de leitura com progresso", () => {
  let settings = defaultBibleSettings();
  const created = createBibleList(settings, "Leitura de janeiro", "plano");
  settings = created.settings;
  settings = addToBibleList(settings, created.list.id, okRef("gn 1"));
  settings = addToBibleList(settings, created.list.id, okRef("gn 2"));
  const list = settings.lists[0];
  assert.deepEqual(list.items.map((item) => item.day), [1, 2]);
  settings = togglePlanItemDone(settings, list.id, list.items[0].id);
  assert.deepEqual(planProgress(settings.lists[0]), { done: 1, total: 2 });
  settings = togglePlanItemDone(settings, list.id, list.items[0].id);
  assert.deepEqual(planProgress(settings.lists[0]), { done: 0, total: 2 });
});

test("versículo do dia: fixo, giro pela lista e desligado", () => {
  let settings = defaultBibleSettings();
  assert.equal(verseOfDayReference(settings), null);
  settings = {
    ...settings,
    verseOfDay: { enabled: true, mode: "fixa", reference: "Salmos 118:24" },
  };
  assert.equal(verseOfDayReference(settings), "Salmos 118:24");

  const created = createBibleList(settings, "Versículos", "lista");
  settings = created.settings;
  settings = addToBibleList(settings, created.list.id, okRef("jo 3:16"));
  settings = addToBibleList(settings, created.list.id, okRef("rm 8:28"));
  settings = {
    ...settings,
    verseOfDay: { enabled: true, mode: "lista", listId: created.list.id },
  };
  const day1 = verseOfDayReference(settings, new Date(2026, 0, 1));
  const day2 = verseOfDayReference(settings, new Date(2026, 0, 2));
  assert.ok(day1 && day2 && day1 !== day2);
  assert.equal(
    verseOfDayReference(settings, new Date(2026, 0, 1, 23, 59)),
    day1,
  );
});

test("migração: histórico antigo vira entradas; dado quebrado saneia", () => {
  const migrated = normalizeBibleSettings(undefined, [
    "João 3:16",
    "Salmos 23",
  ]);
  assert.equal(migrated.history.length, 2);
  assert.equal(migrated.history[0].kind, "projetada");
  assert.equal(migrated.history[0].bookCode, "jo");
  assert.equal(migrated.translationId, "blivre");

  const broken = normalizeBibleSettings({
    translationId: "inexistente",
    projectionMode: "voando",
    favorites: [{ reference: "João 3:16" }, { sem: "referencia" }, "lixo"],
    lists: [{ name: "Lista", kind: "plano", items: [{ reference: "Gênesis 1" }] }],
    verseOfDay: { enabled: "sim", mode: "outro" },
  });
  assert.equal(broken.translationId, "blivre");
  assert.equal(broken.projectionMode, "blocos");
  assert.equal(broken.favorites.length, 1);
  assert.equal(broken.lists[0].items.length, 1);
  assert.equal(broken.verseOfDay.enabled, false);
});

test("importação de tradução: valida formato, crédito e livros", () => {
  const valid = parseImportedTranslation(
    JSON.stringify({
      formato: "louvorpro-biblia",
      versao: 1,
      nome: "Tradução de Teste",
      idioma: "pt-BR",
      credito: "Crédito de teste",
      licenca: "CC0 (teste)",
      livros: {
        jo: { capitulos: [["Versículo de teste."]] },
        xx: { capitulos: [["Ignorado."]] },
      },
    }),
  );
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.translation.info.source, "importada");
    assert.deepEqual(valid.translation.info.bookCodes, ["jo"]);
    assert.equal(valid.warnings.length, 1);
  }
  assert.equal(parseImportedTranslation("{}").ok, false);
  assert.equal(
    parseImportedTranslation(
      JSON.stringify({
        formato: "louvorpro-biblia",
        nome: "Sem crédito",
        livros: { jo: [["x"]] },
      }),
    ).ok,
    false,
  );
  assert.equal(parseImportedTranslation("não é json").ok, false);
});

test("tradução importada lê pelo provider e compara na prévia", async () => {
  const parsed = parseImportedTranslation({
    formato: "louvorpro-biblia",
    nome: "Teste",
    credito: "Crédito de teste",
    livros: { jo: [["Texto importado de teste."]] },
  });
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  const result = await fetchPassage(okRef("jo 1:1"), {
    provider: importedBookProvider(parsed.translation.books),
    translationId: parsed.translation.info.id,
    translationName: parsed.translation.info.name,
    translationCredit: parsed.translation.info.credit,
  });
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.passage.verses[0].text, "Texto importado de teste.");
    assert.equal(result.passage.translationCredit, "Crédito de teste");
  }
  const settings = {
    ...defaultBibleSettings(),
    importedTranslations: [
      {
        id: parsed.translation.info.id,
        name: "Teste",
        credit: "Crédito de teste",
        bookCodes: ["jo"],
        importedAt: "2026-12-13T00:00:00.000Z",
      },
    ],
  };
  assert.equal(availableTranslations(settings).length, 2);
  assert.equal(availableTranslations(settings)[0].id, "blivre");
});

test("settings: bible ausente preserva (schema) e clamp ganha padrões", () => {
  const parsed = settingsSchema.safeParse({
    themeIndex: 0,
    wordMs: 420,
    bpm: 96,
    sensitivity: 1,
    pulseMode: "off",
  });
  assert.equal(parsed.success, true);
  if (parsed.success) assert.equal(parsed.data.bible, undefined);
  const clamped = clampSettings({ themeIndex: 0 });
  assert.equal(clamped.bible.translationId, "blivre");
  assert.deepEqual(clamped.bible.favorites, []);

  const message = parseLocalStateMessage({
    type: "local-state",
    originId: "aba-antiga",
    songs: [],
    setlist: [],
    settings: { themeIndex: 0, wordMs: 420, bpm: 96, sensitivity: 1, pulseMode: "off" },
    sentAt: 1,
  });
  assert.ok(message);
  assert.equal(message.bibleAbsent, true);
});

test("backup v6 carrega dados da Bíblia; backup antigo sinaliza ausência", () => {
  const bible = toggleFavorite(defaultBibleSettings(), okRef("jo 3:16"));
  const data = {
    songs: [],
    setlist: [],
    settings: { ...DEFAULT_SETTINGS, bible },
    services: [],
    activeServiceId: null,
  };
  const file = createBackup(data, "2026-12-13T00:00:00.000Z");
  assert.equal(file.version, 11); // Fase 19: backup v11
  const parsed = parseBackup(serializeBackup(data, "2026-12-13T00:00:00.000Z"));
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.data.bibleAbsent, false);
    assert.equal(parsed.data.settings.bible.favorites.length, 1);
  }
  const old = parseBackup({
    app: "louvorpro",
    version: 5,
    exportedAt: "2026-12-12T00:00:00.000Z",
    songs: [],
    setlist: [],
    settings: {
      themeIndex: 0,
      wordMs: 420,
      bpm: 96,
      sensitivity: 1,
      pulseMode: "off",
    },
    services: [],
    activeServiceId: null,
  });
  assert.equal(old.ok, true);
  if (old.ok) assert.equal(old.data.bibleAbsent, true);
});

test("ProjectionState v7: Bíblia responsiva, próximo e versículo do dia", () => {
  const parsed = parseProjectionState({
    version: 7,
    phrase: "",
    nextPhrase: "",
    songTitle: "João 3:16",
    themeIndex: 0,
    wordMs: 420,
    emergency: false,
    phraseKey: "biblia",
    updatedAt: 1,
    bible: {
      label: "João 3:16",
      version: "Bíblia Livre (BLIVRE)",
      credit: "Crédito",
      pages: [[{ number: 16, text: "Texto.", chapter: 3, role: "dirigente" }]],
      pageIndex: 0,
      translationId: "blivre",
      responsive: true,
      nextLabel: "João 3:17",
      nextText: "Próximo texto.",
    },
    verseOfDay: {
      label: "Salmos 118:24",
      version: "Bíblia Livre (BLIVRE)",
      credit: "Crédito",
      text: "Texto do dia.",
    },
  });
  assert.ok(parsed);
  assert.equal(parsed.version, 15); // D37–D41: estado normaliza para v15
  assert.equal(parsed.bible?.pages[0][0].role, "dirigente");
  assert.equal(parsed.bible?.nextText, "Próximo texto.");
  assert.equal(parsed.verseOfDay?.label, "Salmos 118:24");

  // Estado antigo (v6, sem os campos) continua válido.
  const old = parseProjectionState({
    version: 6,
    phrase: "Frase",
    nextPhrase: "",
    songTitle: "Música",
    themeIndex: 0,
    wordMs: 420,
    emergency: false,
    phraseKey: "k",
    updatedAt: 1,
    bible: {
      label: "João 3:16",
      version: "Bíblia Livre (BLIVRE)",
      credit: "Crédito",
      pages: [[{ number: 16, text: "Texto." }]],
      pageIndex: 0,
    },
  });
  assert.ok(old);
  assert.equal(old.version, 15); // D37–D41: estado normaliza para v15
  assert.equal(old.verseOfDay, undefined);
});

test("importação não trunca versos nem aceita versão de formato desconhecida", () => {
  const fixture = { formato: "louvorpro-biblia", versao: 1, nome: "Fixture", credito: "Crédito de teste", licenca: "Fixture", livros: { jo: [["x".repeat(4001)]] } };
  assert.equal(parseImportedTranslation(fixture).ok, false);
  assert.equal(parseImportedTranslation({ ...fixture, versao: 2, livros: { jo: [["Fixture"]] } }).ok, false);
  assert.equal(parseImportedTranslation({ ...fixture, livros: { jo: [Array.from({ length: 201 }, () => "Fixture")] } }).ok, false);
});
