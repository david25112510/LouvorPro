import assert from "node:assert/strict";
import { test } from "node:test";
import {
  checkServiceReadiness,
  readinessSummary,
  type ReadinessIssue,
} from "../lib/readiness";
import type { PlanItem, ServicePlan, Song } from "../lib/types";

/**
 * Prontidão pré-culto: plano/músicas montados aqui, um caso por
 * código principal, plano saudável sem apontamento e ordenação por
 * severidade mantendo a ordem do culto.
 */

function makeSong(overrides: Partial<Song> = {}): Song {
  return {
    id: "musica-1",
    title: "Grandes Coisas",
    composers: [],
    language: "pt-BR",
    durationSec: 240,
    tags: [],
    categories: [],
    favorite: false,
    archived: false,
    useCount: 0,
    arrangement: [],
    history: [],
    phrases: [
      { id: "f1", text: "Grandes coisas fez o Senhor", section: "Verso 1" },
      { id: "f2", text: "Por isso estamos alegres", section: "Refrão" },
    ],
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...overrides,
  };
}

function makePlan(items: PlanItem[]): ServicePlan {
  return {
    id: "culto-1",
    name: "Culto de domingo",
    type: "domingo-noite",
    isTemplate: false,
    items,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
  };
}

function codes(issues: ReadinessIssue[]): string[] {
  return issues.map((issue) => issue.code);
}

test("plano saudável: nenhum apontamento e resumo pronto", () => {
  const song = makeSong();
  const issues = checkServiceReadiness({
    plan: makePlan([
      { id: "i1", type: "countdown", title: "Contagem", countdownSec: 300 },
      { id: "i2", type: "song", title: song.title, songId: song.id },
      {
        id: "i3",
        type: "bible",
        title: "Leitura",
        bibleReference: "Salmos 23:1",
        durationSec: 120,
      },
      {
        id: "i4",
        type: "image",
        title: "Aviso",
        mediaRef: "louvorpro-media:abc?kind=still",
        durationSec: 30,
      },
      { id: "i5", type: "logo", title: "Logo" },
    ]),
    songs: [song],
    mediaAvailable: () => true,
    themeContrastRatio: 7.2,
  });
  assert.deepEqual(issues, []);
  assert.deepEqual(readinessSummary(issues), {
    erros: 0,
    avisos: 0,
    infos: 0,
    pronto: true,
  });
});

test("plano sem itens é erro geral", () => {
  const issues = checkServiceReadiness({ plan: makePlan([]), songs: [] });
  assert.deepEqual(codes(issues), ["plano-vazio"]);
  assert.equal(issues[0].severity, "erro");
  assert.equal(issues[0].itemId, undefined);
  assert.equal(readinessSummary(issues).pronto, false);
});

test("música sem id, não encontrada, arquivada e excluída são erros", () => {
  const archived = makeSong({ id: "arq", title: "Arquivada", archived: true });
  const deleted = makeSong({
    id: "del",
    title: "Excluída",
    archived: true,
    deletedAt: "2026-12-20T00:00:00.000Z",
  });
  const issues = checkServiceReadiness({
    plan: makePlan([
      { id: "i1", type: "song", title: "Sem escolha" },
      { id: "i2", type: "song", title: "Sumiu", songId: "nao-existe" },
      { id: "i3", type: "song", title: archived.title, songId: archived.id },
      { id: "i4", type: "song", title: deleted.title, songId: deleted.id },
    ]),
    songs: [archived, deleted],
  });
  assert.deepEqual(codes(issues), [
    "musica-sem-id",
    "musica-nao-encontrada",
    "musica-arquivada",
    "musica-excluida",
  ]);
  assert.ok(issues.every((issue) => issue.severity === "erro"));
  assert.deepEqual(
    issues.map((issue) => issue.itemId),
    ["i1", "i2", "i3", "i4"],
  );
});

test("música sem letra e frase só com seção são erros", () => {
  const semFrases = makeSong({ id: "a", title: "Sem frases", phrases: [] });
  const soSecao = makeSong({
    id: "b",
    title: "Só seção",
    phrases: [{ id: "f1", text: "   ", section: "Refrão" }],
  });
  const umaVazia = makeSong({
    id: "c",
    title: "Uma vazia",
    phrases: [
      { id: "f1", text: "Letra de verdade", section: "Verso" },
      { id: "f2", text: "", section: "Ponte" },
    ],
  });
  const issues = checkServiceReadiness({
    plan: makePlan([
      { id: "i1", type: "song", title: semFrases.title, songId: "a" },
      { id: "i2", type: "song", title: soSecao.title, songId: "b" },
      { id: "i3", type: "song", title: umaVazia.title, songId: "c" },
    ]),
    songs: [semFrases, soSecao, umaVazia],
  });
  assert.deepEqual(codes(issues), [
    "musica-sem-letra",
    "musica-sem-letra",
    "frase-vazia",
  ]);
  assert.ok(issues.every((issue) => issue.severity === "erro"));
});

test("arranjo com seção inexistente e frase longa são avisos (um por música)", () => {
  const song = makeSong({
    arrangement: ["Verso 1", "Ponte", "Refrão", "Ponte"],
    phrases: [
      { id: "f1", text: "x".repeat(80), section: "Verso 1" },
      { id: "f2", text: "y".repeat(61), section: "Refrão" },
    ],
  });
  const issues = checkServiceReadiness({
    plan: makePlan([{ id: "i1", type: "song", title: song.title, songId: song.id }]),
    songs: [song],
  });
  assert.deepEqual(codes(issues), [
    "arranjo-secao-inexistente",
    "frase-longa",
  ]);
  assert.ok(issues.every((issue) => issue.severity === "aviso"));
  // "Ponte" aparece uma vez só na mensagem; a maior frase é a de 80.
  assert.match(issues[0].message, /"Ponte"/);
  assert.equal(issues[0].message.match(/Ponte/g)!.length, 1);
  assert.match(issues[1].message, /80 caracteres/);

  // Teto configurável: com 90, a frase de 80 não avisa mais.
  const folgado = checkServiceReadiness({
    plan: makePlan([{ id: "i1", type: "song", title: song.title, songId: song.id }]),
    songs: [song],
    maxLineChars: 90,
  });
  assert.deepEqual(codes(folgado), ["arranjo-secao-inexistente"]);
});

test("bíblia sem referência/texto é erro; referência não reconhecida é aviso", () => {
  const issues = checkServiceReadiness({
    plan: makePlan([
      { id: "i1", type: "bible", title: "Leitura", durationSec: 60 },
      {
        id: "i2",
        type: "bible",
        title: "Leitura 2",
        bibleReference: "Livro Inventado 1:1",
        durationSec: 60,
      },
      {
        id: "i3",
        type: "bible",
        title: "Versículo digitado",
        body: "O Senhor é o meu pastor",
        durationSec: 60,
      },
    ]),
    songs: [],
  });
  assert.deepEqual(codes(issues), [
    "biblia-sem-referencia",
    "biblia-referencia-nao-reconhecida",
  ]);
  assert.equal(issues[0].severity, "erro");
  assert.equal(issues[1].severity, "aviso");
});

test("mídia sem referência e mídia local faltando são erros", () => {
  const plan = makePlan([
    { id: "i1", type: "image", title: "Foto", durationSec: 30 },
    {
      id: "i2",
      type: "video",
      title: "Vídeo de abertura",
      mediaRef: "louvorpro-media:xyz?kind=video",
      durationSec: 60,
    },
    {
      id: "i3",
      type: "audio",
      title: "Fundo musical",
      mediaRef: "https://exemplo.com/fundo.mp3",
      durationSec: 60,
    },
  ]);

  const faltando = checkServiceReadiness({
    plan,
    songs: [],
    mediaAvailable: () => false,
  });
  assert.deepEqual(codes(faltando), [
    "midia-sem-referencia",
    "midia-local-faltando",
  ]);
  assert.match(faltando[1].message, /não está neste computador/);

  // Sem saber (undefined) ou presente: só o item sem mídia aponta.
  for (const mediaAvailable of [undefined, () => undefined, () => true]) {
    const issues = checkServiceReadiness({ plan, songs: [], mediaAvailable });
    assert.deepEqual(codes(issues), ["midia-sem-referencia"]);
  }
});

test("contagem sem duração é aviso", () => {
  const issues = checkServiceReadiness({
    plan: makePlan([
      { id: "i1", type: "countdown", title: "Contagem" },
      { id: "i2", type: "countdown", title: "Contagem zerada", countdownSec: 0 },
    ]),
    songs: [],
  });
  assert.deepEqual(codes(issues), [
    "contagem-sem-duracao",
    "contagem-sem-duracao",
  ]);
  assert.ok(issues.every((issue) => issue.severity === "aviso"));
});

test("sem duração estimada é info por item, com as fontes que valem", () => {
  const songSemDuracao = makeSong({ id: "a", durationSec: undefined });
  const songComDuracao = makeSong({ id: "b", title: "Com duração" });
  const issues = checkServiceReadiness({
    plan: makePlan([
      { id: "i1", type: "song", title: songSemDuracao.title, songId: "a" },
      // Duração da música cadastrada cobre o item.
      { id: "i2", type: "song", title: songComDuracao.title, songId: "b" },
      // Duração do item cobre a música sem duração.
      {
        id: "i3",
        type: "song",
        title: songSemDuracao.title,
        songId: "a",
        durationSec: 200,
      },
      { id: "i4", type: "text", title: "Aviso" },
      // Contagem informa a própria duração; tela fixa não precisa.
      { id: "i5", type: "countdown", title: "Contagem", countdownSec: 120 },
      { id: "i6", type: "black", title: "Tela preta" },
      { id: "i7", type: "clock", title: "Relógio" },
    ]),
    songs: [songSemDuracao, songComDuracao],
  });
  assert.deepEqual(codes(issues), [
    "sem-duracao-estimada",
    "sem-duracao-estimada",
  ]);
  assert.deepEqual(
    issues.map((issue) => issue.itemId),
    ["i1", "i4"],
  );
  assert.ok(issues.every((issue) => issue.severity === "info"));
});

test("contraste do tema: abaixo de 3 é erro, abaixo de 4,5 é aviso", () => {
  const plan = makePlan([
    { id: "i1", type: "logo", title: "Logo" },
  ]);
  const erro = checkServiceReadiness({
    plan,
    songs: [],
    themeContrastRatio: 2.4,
  });
  assert.deepEqual(codes(erro), ["contraste-tema-insuficiente"]);
  assert.equal(erro[0].severity, "erro");
  assert.match(erro[0].message, /2,4:1/);

  const aviso = checkServiceReadiness({
    plan,
    songs: [],
    themeContrastRatio: 3.8,
  });
  assert.deepEqual(codes(aviso), ["contraste-tema-baixo"]);
  assert.equal(aviso[0].severity, "aviso");

  for (const ratio of [4.5, 12, undefined]) {
    assert.deepEqual(
      checkServiceReadiness({ plan, songs: [], themeContrastRatio: ratio }),
      [],
    );
  }
});

test("tipo de item desconhecido não vira apontamento", () => {
  // Um tipo realmente futuro ainda não existe no plano: a
  // checagem trata genericamente, sem erro nem ruído.
  const futuro = {
    id: "i1",
    type: "futuro-desconhecido",
    title: "Recurso futuro",
  } as unknown as PlanItem;
  const issues = checkServiceReadiness({
    plan: makePlan([futuro, { id: "i2", type: "logo", title: "Logo" }]),
    songs: [],
  });
  assert.deepEqual(issues, []);
});

test("ordenação: erro, aviso, info — ordem do plano dentro do grupo", () => {
  const song = makeSong({
    phrases: [{ id: "f1", text: "x".repeat(70), section: "Verso" }],
  });
  const issues = checkServiceReadiness({
    plan: makePlan([
      { id: "i1", type: "text", title: "Aviso sem duração" }, // info
      { id: "i2", type: "song", title: song.title, songId: song.id }, // aviso
      { id: "i3", type: "image", title: "Foto", durationSec: 30 }, // erro
      { id: "i4", type: "countdown", title: "Contagem" }, // aviso
      { id: "i5", type: "bible", title: "Leitura", durationSec: 60 }, // erro
    ]),
    songs: [song],
  });
  assert.deepEqual(
    issues.map((issue) => `${issue.severity}:${issue.itemId}`),
    ["erro:i3", "erro:i5", "aviso:i2", "aviso:i4", "info:i1"],
  );
  assert.deepEqual(readinessSummary(issues), {
    erros: 2,
    avisos: 2,
    infos: 1,
    pronto: false,
  });
});

test("oferta sem chave Pix, inclusive sem chave padrão da igreja", () => {
  const plan = makePlan([{ id: "o", type: "offering", title: "Oferta", durationSec: 60 }]);
  const issues = checkServiceReadiness({ plan, songs: [] });
  assert.deepEqual(codes(issues), ["oferta-sem-chave-pix"]);
  assert.equal(issues[0].severity, "aviso");
  assert.equal(issues[0].itemId, "o");
  assert.deepEqual(checkServiceReadiness({ plan, songs: [], churchPixKey: "igreja@example.invalid" }), []);
});

test("oferta com chave inválida não é escondida por chave padrão válida", () => {
  const plan = makePlan([{ id: "o", type: "offering", title: "Oferta", pixKey: "invalida", durationSec: 60 }]);
  assert.deepEqual(codes(checkServiceReadiness({ plan, songs: [], churchPixKey: "igreja@example.invalid" })), ["oferta-chave-pix-invalida"]);
  delete plan.items[0].pixKey;
  assert.deepEqual(codes(checkServiceReadiness({ plan, songs: [], churchPixKey: "invalida" })), ["oferta-chave-pix-invalida"]);
});

test("campanha com arrecadação sem meta ou meta zero avisa; valor sugerido livre é válido", () => {
  const offer: PlanItem = { id: "o", type: "offering", title: "Oferta", pixKey: "igreja@example.invalid", durationSec: 60 };
  const check = (patch: Partial<PlanItem>) => codes(checkServiceReadiness({ plan: makePlan([{ ...offer, ...patch }]), songs: [] }));
  assert.deepEqual(check({ goalRaisedCents: 100 }), ["oferta-meta-sem-valor"]);
  assert.deepEqual(check({ goalCents: 0 }), ["oferta-meta-sem-valor"]);
  assert.deepEqual(check({ goalCents: 1000, goalRaisedCents: 100 }), []);
  assert.deepEqual(check({}), []);
});

test("evento sem data/hora e data inválida são avisos, evento completo passa", () => {
  const event: PlanItem = { id: "e", type: "event", title: "Evento", durationSec: 60 };
  const check = (patch: Partial<PlanItem>) => codes(checkServiceReadiness({ plan: makePlan([{ ...event, ...patch }]), songs: [] }));
  assert.deepEqual(check({}), ["evento-sem-data-hora"]);
  assert.deepEqual(check({ eventStartsAt: "2027-01-01" }), ["evento-sem-data-hora"]);
  assert.deepEqual(check({ eventStartsAt: "2027-99-01T12:00" }), ["evento-data-hora-invalida"]);
  assert.deepEqual(check({ eventStartsAt: "2027-01-01T12:00:00Z", eventEndsAt: "2027-01-01T11:00:00Z" }), ["evento-data-hora-invalida"]);
  assert.deepEqual(check({ eventStartsAt: "2027-01-01T12:00:00Z" }), []);
});
