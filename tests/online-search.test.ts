import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createSong } from "../lib/library";
import {
  buildOnlineSearchUrl,
  createOnlineSearcher,
  draftSongFromOnline,
  findExistingDuplicate,
  parseOnlineResults,
  phrasesFromOnlineLyrics,
  previewPhrases,
  sanitizeOnlineText,
  stripSyncedTimestamps,
  OnlineSearchError,
  type OnlineSongResult,
} from "../lib/online-search";
import { songSchema } from "../lib/schemas";
import { contentSecurityPolicy } from "../lib/security";

/**
 * Busca de música online (D32) com fonte SIMULADA: nenhuma rede real
 * na suíte e nenhuma letra de terceiros — todos os textos abaixo são
 * fictícios, escritos para este teste.
 */

const FICTIONAL_LYRICS = [
  "[Verso 1]",
  "Acordo cedo e vejo a luz entrar",
  "Pela janela do meu quarto",
  "",
  "Chorus:",
  "Canto alto sem medo de errar",
  "Canto alto (2x)",
  "",
  "[Ponte]",
  "Se a noite vier, eu fico",
].join("\n");

function fictionalPayload() {
  return [
    {
      id: 101,
      trackName: "Luz da Janela",
      artistName: "Ministério Fictício",
      albumName: "Álbum Inventado",
      duration: 214,
      instrumental: false,
      plainLyrics: FICTIONAL_LYRICS,
      syncedLyrics: null,
    },
    {
      id: 102,
      trackName: "Só Instrumental Inventado",
      artistName: "Ministério Fictício",
      albumName: "",
      duration: 90,
      instrumental: true,
      plainLyrics: null,
      syncedLyrics: null,
    },
  ];
}

function fakeResponse(
  body: unknown,
  init: { status?: number; headers?: Record<string, string> } = {},
) {
  const status = init.status ?? 200;
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: (name: string) => init.headers?.[name] ?? null,
    },
    text: async () =>
      typeof body === "string" ? body : JSON.stringify(body),
  };
}

test("busca: URL estruturada título+artista, só título e só artista", () => {
  assert.equal(
    buildOnlineSearchUrl({ title: "Luz da Janela", artist: "Ministério Fictício" }),
    "https://lrclib.net/api/search?track_name=Luz+da+Janela&artist_name=Minist%C3%A9rio+Fict%C3%ADcio",
  );
  assert.match(buildOnlineSearchUrl({ title: "Luz" }), /track_name=Luz$/);
  assert.match(buildOnlineSearchUrl({ artist: "Ministério" }), /\?q=Minist/);
  assert.throws(
    () => buildOnlineSearchUrl({ title: "  ", artist: "" }),
    (error: unknown) =>
      error instanceof OnlineSearchError && error.kind === "consulta-vazia",
  );
});

test("busca: resultados saneados com título/artista/álbum/duração", () => {
  const results = parseOnlineResults(fictionalPayload());
  assert.equal(results.length, 2);
  assert.equal(results[0].title, "Luz da Janela");
  assert.equal(results[0].artist, "Ministério Fictício");
  assert.equal(results[0].album, "Álbum Inventado");
  assert.equal(results[0].durationSec, 214);
  assert.ok(results[0].lyrics?.includes("Acordo cedo"));
  assert.equal(results[1].instrumental, true);
  assert.equal(results[1].lyrics, undefined);
});

test("busca: sem resultado é lista vazia, não erro", async () => {
  const searcher = createOnlineSearcher({
    fetchFn: async () => fakeResponse([]),
  });
  assert.deepEqual(await searcher.search({ title: "Nada Inventado" }), []);
});

test("busca: cliente se identifica com X-User-Agent e usa GET", async () => {
  let seenUrl = "";
  let seenInit:
    | { method: string; headers: Record<string, string> }
    | undefined;
  const searcher = createOnlineSearcher({
    fetchFn: async (url, init) => {
      seenUrl = url;
      seenInit = init;
      return fakeResponse(fictionalPayload());
    },
  });
  const results = await searcher.search({ title: "Luz da Janela" });
  assert.equal(results.length, 2);
  assert.ok(seenUrl.startsWith("https://lrclib.net/api/search?"));
  assert.equal(seenInit?.method, "GET");
  assert.match(seenInit?.headers["X-User-Agent"] ?? "", /LouvorPro/);
});

test("prévia: primeiras frases com seção e total", () => {
  const [result] = parseOnlineResults(fictionalPayload());
  const preview = previewPhrases(result, 3);
  assert.equal(preview.total, 5);
  assert.deepEqual(
    preview.phrases.map((phrase) => [phrase.section, phrase.text]),
    [
      ["Verso 1", "Acordo cedo e vejo a luz entrar"],
      ["Verso 1", "Pela janela do meu quarto"],
      ["Refrão", "Canto alto sem medo de errar"],
    ],
  );
});

test("divisão: cabeçalhos explícitos viram seção, frase comum não", () => {
  const phrases = phrasesFromOnlineLyrics(FICTIONAL_LYRICS);
  assert.deepEqual(
    phrases.map((phrase) => phrase.section),
    ["Verso 1", "Verso 1", "Refrão", "Refrão", "Ponte"],
  );
  // "(2x)" sozinho e bloco repetido sem cabeçalho não ganham rótulo.
  const semCabecalho = phrasesFromOnlineLyrics(
    "Linha inventada um\n(2x)\nLinha inventada um",
  );
  assert.deepEqual(
    semCabecalho.map((phrase) => phrase.section),
    [undefined, undefined, undefined],
  );
  assert.equal(semCabecalho[1].text, "(2x)");
});

test("divisão: letra sincronizada perde os carimbos LRC", () => {
  const synced = "[ti:Luz]\n[00:12.50] Acordo cedo\n[00:16.00] Vejo a luz";
  assert.equal(stripSyncedTimestamps(synced), "\nAcordo cedo\nVejo a luz");
  const [result] = parseOnlineResults([
    {
      id: 7,
      trackName: "Sincronizada Inventada",
      artistName: "Alguém",
      duration: 60,
      instrumental: false,
      plainLyrics: null,
      syncedLyrics: synced,
    },
  ]);
  assert.ok(result.lyrics?.includes("Acordo cedo"));
  assert.ok(!result.lyrics?.includes("00:12"));
});

test("importação: rascunho preenchido, origem registrada, schema aceita", () => {
  const [result] = parseOnlineResults(fictionalPayload());
  const draft = draftSongFromOnline(result, "2026-12-17T12:00:00.000Z");
  assert.equal(draft.title, "Luz da Janela");
  assert.equal(draft.artist, "Ministério Fictício");
  assert.equal(draft.album, "Álbum Inventado");
  assert.equal(draft.durationSec, 214);
  assert.equal(draft.phrases.length, 5);
  assert.match(draft.lyricsSource ?? "", /LRCLIB \(lrclib\.net\)/);
  assert.match(draft.lyricsSource ?? "", /17\/12\/2026/);
  assert.match(draft.history[0].summary, /busca online \(LRCLIB\)/);
  // Retrocompatível: o rascunho passa pelo schema que lê
  // local/backup/sync/nuvem — nenhum campo novo foi criado.
  const parsed = songSchema.parse(JSON.parse(JSON.stringify(draft)));
  assert.equal(parsed.lyricsSource, draft.lyricsSource);
  assert.equal(parsed.phrases.length, 5);
});

test("duplicada: mesmo título/artista sem acento; lixeira não conta", () => {
  const existing = createSong({
    title: "luz da janela",
    artist: "Ministerio Ficticio",
    phrases: [{ id: "f1", text: "Frase inventada" }],
  });
  const [result] = parseOnlineResults(fictionalPayload());
  assert.equal(findExistingDuplicate(result, [existing])?.id, existing.id);
  const trashed = { ...existing, deletedAt: "2026-12-17T00:00:00.000Z" };
  assert.equal(findExistingDuplicate(result, [trashed]), undefined);
  const otherArtist = { ...existing, artist: "Outro Ministério" };
  assert.equal(findExistingDuplicate(result, [otherArtist]), undefined);
});

test("offline: sem internet avisa sem chamar a fonte", async () => {
  let calls = 0;
  const searcher = createOnlineSearcher({
    isOnline: () => false,
    fetchFn: async () => {
      calls += 1;
      return fakeResponse([]);
    },
  });
  await assert.rejects(
    searcher.search({ title: "Luz" }),
    (error: unknown) =>
      error instanceof OnlineSearchError && error.kind === "sem-internet",
  );
  assert.equal(calls, 0);
});

test("offline: falha de rede vira aviso honesto, não quebra", async () => {
  const searcher = createOnlineSearcher({
    fetchFn: async () => {
      throw new TypeError("fetch failed");
    },
  });
  await assert.rejects(
    searcher.search({ title: "Luz" }),
    (error: unknown) =>
      error instanceof OnlineSearchError &&
      error.kind === "sem-internet" &&
      /cadastro manual/.test(error.message),
  );
});

test("429: honra Retry-After e pausa as próximas buscas", async () => {
  let calls = 0;
  let clock = 1_000_000;
  const searcher = createOnlineSearcher({
    now: () => clock,
    sleep: async () => {},
    fetchFn: async () => {
      calls += 1;
      return fakeResponse("{}", {
        status: 429,
        headers: { "Retry-After": "45" },
      });
    },
  });
  await assert.rejects(
    searcher.search({ title: "Luz" }),
    (error: unknown) =>
      error instanceof OnlineSearchError &&
      error.kind === "limite-da-fonte" &&
      error.retryAfterSec === 45,
  );
  assert.equal(searcher.cooldownRemainingSec(), 45);
  // Durante a pausa, nem chama a fonte de novo.
  await assert.rejects(
    searcher.search({ title: "Outra" }),
    (error: unknown) =>
      error instanceof OnlineSearchError && error.kind === "limite-da-fonte",
  );
  assert.equal(calls, 1);
  clock += 46_000;
  assert.equal(searcher.cooldownRemainingSec(), 0);
});

test("fonte fora do ar: 500 e JSON inválido têm aviso próprio", async () => {
  const erro500 = createOnlineSearcher({
    fetchFn: async () => fakeResponse("{}", { status: 500 }),
  });
  await assert.rejects(
    erro500.search({ title: "Luz" }),
    (error: unknown) =>
      error instanceof OnlineSearchError && error.kind === "fonte-fora-do-ar",
  );
  const invalido = createOnlineSearcher({
    fetchFn: async () => fakeResponse("<html>não é json</html>"),
  });
  await assert.rejects(
    invalido.search({ title: "Luz" }),
    (error: unknown) =>
      error instanceof OnlineSearchError &&
      error.kind === "resposta-invalida",
  );
});

test("timeout: busca lenta é interrompida com aviso", async () => {
  const searcher = createOnlineSearcher({
    timeoutMs: 20,
    fetchFn: (_url, init) =>
      new Promise((_resolve, reject) => {
        init.signal.addEventListener("abort", () =>
          reject(new DOMException("aborted", "AbortError")),
        );
      }),
  });
  await assert.rejects(
    searcher.search({ title: "Luz" }),
    (error: unknown) =>
      error instanceof OnlineSearchError && error.kind === "tempo-esgotado",
  );
});

test("cancelamento: abort do operador não vira erro de rede", async () => {
  const controller = new AbortController();
  const searcher = createOnlineSearcher({
    fetchFn: (_url, init) =>
      new Promise((_resolve, reject) => {
        init.signal.addEventListener("abort", () =>
          reject(new DOMException("aborted", "AbortError")),
        );
        controller.abort();
      }),
  });
  await assert.rejects(
    searcher.search({ title: "Luz" }, controller.signal),
    (error: unknown) =>
      error instanceof OnlineSearchError && error.kind === "cancelada",
  );
});

test("cache curto e intervalo mínimo: repetir não martela a fonte", async () => {
  let calls = 0;
  const sleeps: number[] = [];
  const searcher = createOnlineSearcher({
    now: () => 5_000_000,
    sleep: async (ms) => {
      sleeps.push(ms);
    },
    fetchFn: async () => {
      calls += 1;
      return fakeResponse(fictionalPayload());
    },
  });
  await searcher.search({ title: "Luz da Janela" });
  await searcher.search({ title: "Luz da Janela" });
  assert.equal(calls, 1, "segunda busca igual veio do cache");
  await searcher.search({ title: "Outra Inventada" });
  assert.equal(calls, 2);
  assert.ok(sleeps.length >= 1, "busca real seguinte esperou o intervalo");
});

test("texto malicioso: HTML/script da fonte vira texto puro", () => {
  const malicious = [
    "<script>alert('x')</script>Frase inventada",
    "<img src=x onerror=alert(1)>Outra frase",
    "Tom &amp; Jerry &lt;3",
    "Controle\u0007invisível\u202e aqui",
  ].join("\n");
  const clean = sanitizeOnlineText(malicious, 10_000);
  assert.ok(!clean.includes("<script"));
  assert.ok(!clean.includes("onerror"));
  assert.ok(!clean.includes("<img"));
  assert.ok(clean.includes("Frase inventada"));
  assert.ok(clean.includes("Tom & Jerry <3"));
  assert.ok(!clean.includes("\u0007"));
  assert.ok(!clean.includes("\u202e"));

  const [result] = parseOnlineResults([
    {
      id: 9,
      trackName: "<b>Título</b> Inventado",
      artistName: "Artista<script>alert(1)</script>",
      duration: 10,
      instrumental: false,
      plainLyrics: malicious,
      syncedLyrics: null,
    },
  ]);
  assert.equal(result.title, "Título Inventado");
  assert.ok(!result.artist?.includes("script"));
  // "<3" decodificado é texto visível e seguro (React renderiza
  // como texto); marcação de verdade não sobra.
  assert.ok(!result.lyrics?.includes("<script"));
  assert.ok(!result.lyrics?.includes("<img"));
  assert.ok(!result.lyrics?.includes("onerror"));
});

test("limites: no máximo 20 resultados e letra cortada sinalizada", () => {
  const many = Array.from({ length: 30 }, (_, index) => ({
    id: index + 1,
    trackName: `Inventada ${index + 1}`,
    artistName: "Alguém",
    duration: 60,
    instrumental: false,
    plainLyrics: "Frase inventada",
    syncedLyrics: null,
  }));
  assert.equal(parseOnlineResults(many).length, 20);

  const [longa] = parseOnlineResults([
    {
      id: 1,
      trackName: "Longa Inventada",
      artistName: "Alguém",
      duration: 60,
      instrumental: false,
      plainLyrics: "a".repeat(40_000),
      syncedLyrics: null,
    },
  ]);
  assert.equal(longa.lyricsTruncated, true);
  assert.ok((longa.lyrics?.length ?? 0) <= 30_000);
});

test("CSP: Vagalume+LRCLIB só no administrativo, nunca na projeção", () => {
  assert.match(
    contentSecurityPolicy("administrativo"),
    /connect-src 'self' https:\/\/api\.vagalume\.com\.br https:\/\/lrclib\.net/,
  );
  assert.doesNotMatch(contentSecurityPolicy("projecao"), /lrclib|vagalume/);
  assert.doesNotMatch(contentSecurityPolicy("api"), /lrclib|vagalume/);
});

test("painel: aria-live, revisão antes de salvar e duplicada com escolha", () => {
  const panel = readFileSync(
    "components/library/OnlineSearchPanel.tsx",
    "utf8",
  );
  assert.match(panel, /aria-live="polite"/);
  assert.match(panel, /Importar para revisar/);
  assert.match(panel, /Abrir existente/);
  assert.match(panel, /Importar mesmo assim/);
  assert.match(panel, /Ver prévia da letra/);
  // Importar entrega rascunho; quem salva é o editor na biblioteca.
  assert.match(panel, /onReviewDraft\(draftSongFromOnline/);
  assert.doesNotMatch(panel, /onChange\(/);

  const library = readFileSync("components/library/Library.tsx", "utf8");
  assert.match(library, /Revisar música importada/);
  assert.match(library, /não está na biblioteca/);
  assert.match(library, /Fonte: \$\{song\.lyricsSource\}/);
});

test("resultado sem letra não importa (instrumental/só metadados)", () => {
  const results: OnlineSongResult[] = parseOnlineResults(fictionalPayload());
  assert.equal(results[1].lyrics, undefined);
  const draft = draftSongFromOnline(results[1]);
  assert.equal(draft.phrases.length, 0, "editor bloqueia salvar sem frases");
});
