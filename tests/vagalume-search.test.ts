import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { serializeBackup } from "../lib/backup";
import { DEVICE_STORAGE_KEYS, scopedStorageKey } from "../lib/namespace";
import {
  buildVagalumeSearchUrl,
  createOnlineSearcher,
  draftSongFromOnline,
  loadVagalumeApiKey,
  normalizeVagalumeApiKey,
  parseVagalumeCaptcha,
  parseVagalumeResults,
  previewPhrases,
  removeVagalumeApiKey,
  safeVagalumeUrl,
  saveVagalumeApiKey,
  vagalumeLanguage,
  OnlineSearchError,
  DEFAULT_ONLINE_SEARCH_SOURCE,
  VAGALUME_API_KEY_STORAGE_KEY,
  type ApiKeyStorage,
} from "../lib/online-search";
import { MIRRORED_STORAGE_KEYS, STORAGE_KEYS } from "../lib/repository";
import { DEFAULT_SETTINGS, songSchema } from "../lib/schemas";
import { serializeSongFile } from "../lib/song-io";
import type { SyncSnapshot } from "../lib/sync";

/**
 * Busca online no Vagalume (D32, adendo) com fonte SIMULADA: nenhuma
 * rede real, nenhuma letra de terceiros e nenhuma chave real — a
 * chave abaixo é fictícia e os textos foram escritos para este teste.
 */

const FAKE_KEY = "chave-ficticia-de-teste-123";
const FICTIONAL_LYRICS = [
  "Acordo cedo e vejo a luz entrar",
  "Pela janela do meu quarto",
  "",
  "Canto alto sem medo de errar",
].join("\n");
const FICTIONAL_TRANSLATION = [
  "Acordo cedo em outra língua inventada",
  "Pela janela traduzida",
].join("\n");

function exactPayload() {
  return {
    type: "exact",
    art: {
      id: "artista-ficticio",
      name: "Ministério Fictício",
      url: "https://www.vagalume.com.br/ministerio-ficticio/",
    },
    mus: [
      {
        id: "musica-ficticia-1",
        name: "Luz da Janela",
        lang: 1,
        url: "https://www.vagalume.com.br/ministerio-ficticio/luz-da-janela.html",
        text: FICTIONAL_LYRICS,
        alb: {
          id: "album-ficticio",
          name: "Álbum Inventado",
          url: "https://www.vagalume.com.br/ministerio-ficticio/discografia/album-inventado.html",
          year: "2024",
        },
        translate: [
          {
            id: "traducao-ficticia-1",
            lang: 2,
            url: "https://www.vagalume.com.br/ministerio-ficticio/luz-da-janela-traducao.html",
            text: FICTIONAL_TRANSLATION,
          },
        ],
      },
    ],
  };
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

function memoryStorage(): ApiKeyStorage & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    get: (key) => map.get(key) ?? null,
    set: (key, value) => void map.set(key, value),
    remove: (key) => void map.delete(key),
  };
}

test("vagalume é a fonte padrão e a URL leva art+mus+extra=alb+apikey", () => {
  assert.equal(DEFAULT_ONLINE_SEARCH_SOURCE, "vagalume");
  const url = buildVagalumeSearchUrl(
    { title: "Luz da Janela", artist: "Ministério Fictício" },
    FAKE_KEY,
  );
  const parsed = new URL(url);
  assert.equal(parsed.origin, "https://api.vagalume.com.br");
  assert.equal(parsed.pathname, "/search.php");
  assert.equal(parsed.searchParams.get("art"), "Ministério Fictício");
  assert.equal(parsed.searchParams.get("mus"), "Luz da Janela");
  assert.equal(parsed.searchParams.get("extra"), "alb");
  assert.equal(parsed.searchParams.get("apikey"), FAKE_KEY);
});

test("vagalume exige artista E música (termo solto é na LRCLIB)", () => {
  for (const query of [{ title: "Luz" }, { artist: "Ministério" }]) {
    assert.throws(
      () => buildVagalumeSearchUrl(query, FAKE_KEY),
      (error: unknown) =>
        error instanceof OnlineSearchError &&
        error.kind === "consulta-incompleta" &&
        /LRCLIB/.test(error.message),
    );
  }
  assert.throws(
    () => buildVagalumeSearchUrl({}, FAKE_KEY),
    (error: unknown) =>
      error instanceof OnlineSearchError &&
      error.kind === "consulta-vazia",
  );
});

test("exact: resultado com álbum/ano/idioma/link e tradução separada", () => {
  const [result] = parseVagalumeResults(exactPayload());
  assert.equal(result.source, "vagalume");
  assert.equal(result.match, "exact");
  assert.equal(result.title, "Luz da Janela");
  assert.equal(result.artist, "Ministério Fictício");
  assert.equal(result.album, "Álbum Inventado");
  assert.equal(result.year, 2024);
  assert.equal(result.language, "pt-BR");
  assert.equal(result.languageLabel, "Português (Brasil)");
  assert.equal(
    result.sourceUrl,
    "https://www.vagalume.com.br/ministerio-ficticio/luz-da-janela.html",
  );
  assert.ok(result.lyrics?.includes("Acordo cedo"));
  assert.equal(result.translations.length, 1);
  assert.equal(result.translations[0].language, "en");
  assert.equal(result.translations[0].languageLabel, "Inglês");
  // Tradução não se mistura ao original.
  assert.ok(!result.lyrics?.includes("outra língua"));
  assert.ok(result.translations[0].lyrics.includes("outra língua"));
});

test("aprox: vários candidatos marcados como aproximados", () => {
  const payload = exactPayload();
  payload.type = "aprox";
  payload.mus.push({
    ...payload.mus[0],
    id: "musica-ficticia-2",
    name: "Luz da Janela (outra versão inventada)",
    translate: [],
  });
  const results = parseVagalumeResults(payload);
  assert.equal(results.length, 2);
  assert.ok(results.every((result) => result.match === "aprox"));
});

test("notfound e song_notfound são lista vazia, não erro", async () => {
  assert.deepEqual(parseVagalumeResults({ type: "notfound" }), []);
  assert.deepEqual(
    parseVagalumeResults({ type: "song_notfound", art: { name: "X" } }),
    [],
  );
  const searcher = createOnlineSearcher({
    fetchFn: async () => fakeResponse({ type: "notfound" }),
  });
  assert.deepEqual(
    await searcher.searchVagalume(
      { title: "Nada", artist: "Ninguém Inventado" },
      FAKE_KEY,
    ),
    [],
  );
});

test("idiomas: códigos da API mapeados, desconhecido sem inventar", () => {
  assert.deepEqual(vagalumeLanguage(1), {
    language: "pt-BR",
    label: "Português (Brasil)",
  });
  assert.deepEqual(vagalumeLanguage("2"), {
    language: "en",
    label: "Inglês",
  });
  assert.deepEqual(vagalumeLanguage(9), {
    language: "pt-PT",
    label: "Português (Portugal)",
  });
  assert.deepEqual(vagalumeLanguage(999999), {
    language: undefined,
    label: "Outro idioma",
  });
  assert.deepEqual(vagalumeLanguage(42), {});
  assert.deepEqual(vagalumeLanguage("x"), {});
});

test("importação: rascunho com origem+link do Vagalume, schema aceita", () => {
  const [result] = parseVagalumeResults(exactPayload());
  const draft = draftSongFromOnline(result, "2026-12-17T12:00:00.000Z");
  assert.equal(draft.title, "Luz da Janela");
  assert.equal(draft.album, "Álbum Inventado");
  assert.equal(draft.year, 2024);
  assert.equal(draft.language, "pt-BR");
  assert.equal(draft.phrases.length, 3);
  assert.match(
    draft.lyricsSource ?? "",
    /^Vagalume \(vagalume\.com\.br\) — importada em 17\/12\/2026 — https:\/\/www\.vagalume\.com\.br\/ministerio-ficticio\/luz-da-janela\.html$/,
  );
  assert.match(draft.history[0].summary, /busca online \(Vagalume\)/);
  const parsed = songSchema.parse(JSON.parse(JSON.stringify(draft)));
  assert.equal(parsed.lyricsSource, draft.lyricsSource);
});

test("tradução: prévia e importação próprias, origem declara tradução", () => {
  const [result] = parseVagalumeResults(exactPayload());
  const translation = result.translations[0];
  const preview = previewPhrases(result, 12, translation.lyrics);
  assert.equal(preview.total, 2);
  assert.match(preview.phrases[0].text, /outra língua/);
  const draft = draftSongFromOnline(result, "2026-12-17T12:00:00.000Z", {
    translation,
  });
  assert.equal(draft.language, "en");
  assert.equal(draft.phrases.length, 2);
  assert.match(draft.lyricsSource ?? "", /tradução \(Inglês\)/);
  assert.match(draft.lyricsSource ?? "", /luz-da-janela-traducao\.html$/);
  assert.match(draft.history[0].summary, /Vagalume, tradução Inglês/);
});

test("sem chave: erro honesto sem chamar a rede; LRCLIB segue livre", async () => {
  let calls = 0;
  const searcher = createOnlineSearcher({
    fetchFn: async () => {
      calls += 1;
      return fakeResponse([]);
    },
  });
  await assert.rejects(
    searcher.searchVagalume({ title: "Luz", artist: "Ministério" }, ""),
    (error: unknown) =>
      error instanceof OnlineSearchError &&
      error.kind === "sem-chave" &&
      /LRCLIB/.test(error.message),
  );
  assert.equal(calls, 0);
  // A outra fonte não depende da chave.
  assert.deepEqual(await searcher.search({ title: "Luz" }), []);
  assert.equal(calls, 1);
});

test("chave malformada ou recusada (401/erro declarado): sem expor a chave", async () => {
  const malformed = createOnlineSearcher({
    fetchFn: async () => fakeResponse(exactPayload()),
  });
  await assert.rejects(
    malformed.searchVagalume(
      { title: "Luz", artist: "Ministério" },
      "chave com espaços",
    ),
    (error: unknown) =>
      error instanceof OnlineSearchError &&
      error.kind === "chave-invalida" &&
      !error.message.includes("espaços"),
  );

  const refused = createOnlineSearcher({
    fetchFn: async () => fakeResponse("{}", { status: 401 }),
  });
  await assert.rejects(
    refused.searchVagalume({ title: "Luz", artist: "Ministério" }, FAKE_KEY),
    (error: unknown) =>
      error instanceof OnlineSearchError &&
      error.kind === "chave-invalida" &&
      !error.message.includes(FAKE_KEY),
  );

  const declared = createOnlineSearcher({
    fetchFn: async () =>
      fakeResponse({ error: `invalid apikey ${FAKE_KEY}` }),
  });
  await assert.rejects(
    declared.searchVagalume({ title: "Luz", artist: "Ministério" }, FAKE_KEY),
    (error: unknown) =>
      error instanceof OnlineSearchError &&
      error.kind === "chave-invalida" &&
      !error.message.includes(FAKE_KEY),
  );
});

test("captcha: desafio saneado e continuação com serial+udig", async () => {
  const seenUrls: string[] = [];
  let calls = 0;
  const searcher = createOnlineSearcher({
    sleep: async () => {},
    fetchFn: async (url) => {
      seenUrls.push(url);
      calls += 1;
      if (calls === 1) {
        return fakeResponse({
          captcha: true,
          serial: 1353907813,
          key2: "sAPI",
          captcha_img:
            "https://www.vagalume.com.br/control/web_dig_img.php?key2=sAPI&serial=1353907813",
        });
      }
      return fakeResponse(exactPayload());
    },
  });
  await assert.rejects(
    searcher.searchVagalume(
      { title: "Luz da Janela", artist: "Ministério Fictício" },
      FAKE_KEY,
    ),
    (error: unknown) =>
      error instanceof OnlineSearchError &&
      error.kind === "captcha" &&
      error.captcha?.serial === "1353907813" &&
      (error.captcha?.imageUrl ?? "").startsWith(
        "https://www.vagalume.com.br/control/",
      ) &&
      !error.message.includes(FAKE_KEY),
  );
  const results = await searcher.searchVagalume(
    { title: "Luz da Janela", artist: "Ministério Fictício" },
    FAKE_KEY,
    undefined,
    { serial: "1353907813", udig: "1234" },
  );
  assert.equal(results.length, 1);
  const second = new URL(seenUrls[1]);
  assert.equal(second.searchParams.get("serial"), "1353907813");
  assert.equal(second.searchParams.get("udig"), "1234");
});

test("captcha: imagem de outro domínio e serial estranho não passam", () => {
  const foreign = parseVagalumeCaptcha({
    captcha: true,
    serial: "abc123",
    captcha_img: "https://exemplo-malicioso.test/img.php",
  });
  assert.equal(foreign?.serial, "abc123");
  assert.equal(foreign?.imageUrl, undefined);
  const weird = parseVagalumeCaptcha({
    captcha: true,
    serial: "a b<script>",
    captcha_img: "https://www.vagalume.com.br/control/x.php",
  });
  assert.equal(weird?.serial, "");
  assert.equal(parseVagalumeCaptcha({ type: "exact" }), null);
  // udig não numérico nem chega a montar requisição.
  assert.throws(
    () =>
      buildVagalumeSearchUrl({ title: "Luz", artist: "M" }, FAKE_KEY, {
        serial: "abc123",
        udig: "12a4",
      }),
    (error: unknown) =>
      error instanceof OnlineSearchError && error.kind === "captcha",
  );
});

test("offline e falha de rede: aviso honesto, sem vazar a chave", async () => {
  const offline = createOnlineSearcher({
    isOnline: () => false,
    fetchFn: async () => fakeResponse(exactPayload()),
  });
  await assert.rejects(
    offline.searchVagalume({ title: "Luz", artist: "Ministério" }, FAKE_KEY),
    (error: unknown) =>
      error instanceof OnlineSearchError &&
      error.kind === "sem-internet" &&
      !error.message.includes(FAKE_KEY),
  );
  const broken = createOnlineSearcher({
    fetchFn: async () => {
      throw new TypeError(`fetch failed ${FAKE_KEY}`);
    },
  });
  await assert.rejects(
    broken.searchVagalume({ title: "Luz", artist: "Ministério" }, FAKE_KEY),
    (error: unknown) =>
      error instanceof OnlineSearchError &&
      error.kind === "sem-internet" &&
      !error.message.includes(FAKE_KEY),
  );
});

test("sanitização: HTML/script e link estrangeiro da fonte não passam", () => {
  const payload = exactPayload();
  payload.mus[0].name = "<b>Luz</b> Inventada";
  payload.mus[0].url = "https://exemplo-malicioso.test/luz.html";
  payload.mus[0].text =
    "<script>alert('x')</script>Frase inventada\n<img src=x onerror=alert(1)>Outra frase";
  payload.mus[0].translate[0].url = "javascript:alert(1)";
  const [result] = parseVagalumeResults(payload);
  assert.equal(result.title, "Luz Inventada");
  assert.equal(result.sourceUrl, undefined);
  assert.equal(result.translations[0].url, undefined);
  assert.ok(!result.lyrics?.includes("<script"));
  assert.ok(!result.lyrics?.includes("onerror"));
  assert.equal(safeVagalumeUrl("http://www.vagalume.com.br/x.html"), undefined);
  assert.equal(
    safeVagalumeUrl("https://www.vagalume.com.br@malicioso.test/x"),
    undefined,
  );
});

test("chave: guardar/ler/remover só na chave do aparelho", () => {
  const storage = memoryStorage();
  assert.equal(loadVagalumeApiKey(storage), null);
  assert.equal(saveVagalumeApiKey(storage, `  ${FAKE_KEY}  `), true);
  assert.equal(loadVagalumeApiKey(storage), FAKE_KEY);
  assert.deepEqual([...storage.map.keys()], [VAGALUME_API_KEY_STORAGE_KEY]);
  assert.equal(saveVagalumeApiKey(storage, "curta"), false);
  assert.equal(normalizeVagalumeApiKey("com espaço no meio"), null);
  removeVagalumeApiKey(storage);
  assert.equal(loadVagalumeApiKey(storage), null);
  // Chave do aparelho: sem namespace de conta, fora das chaves de
  // dados e do espelho IndexedDB do repository.
  assert.ok(DEVICE_STORAGE_KEYS.has(VAGALUME_API_KEY_STORAGE_KEY));
  assert.equal(
    scopedStorageKey(VAGALUME_API_KEY_STORAGE_KEY, {
      kind: "user",
      userId: "u1",
      churchId: "c1",
    }),
    VAGALUME_API_KEY_STORAGE_KEY,
  );
  assert.ok(
    !Object.values(STORAGE_KEYS).includes(
      VAGALUME_API_KEY_STORAGE_KEY as never,
    ),
  );
  assert.ok(!MIRRORED_STORAGE_KEYS.includes(VAGALUME_API_KEY_STORAGE_KEY));
});

test("chave fora de backup, sync e exportação de música", () => {
  const storage = memoryStorage();
  saveVagalumeApiKey(storage, FAKE_KEY);
  const [result] = parseVagalumeResults(exactPayload());
  const draft = draftSongFromOnline(result, "2026-12-17T12:00:00.000Z");
  const backup = serializeBackup(
    {
      songs: [draft],
      setlist: [],
      settings: DEFAULT_SETTINGS,
      services: [],
      activeServiceId: null,
    },
    "2026-12-17T12:00:00.000Z",
  );
  assert.ok(!backup.includes(FAKE_KEY));
  assert.ok(!backup.includes(VAGALUME_API_KEY_STORAGE_KEY));
  // O link do Vagalume, esse sim, viaja com a música (termo de uso).
  assert.ok(backup.includes("vagalume.com.br/ministerio-ficticio"));

  const snapshot: SyncSnapshot = {
    songs: [draft],
    setlist: [],
    settings: DEFAULT_SETTINGS,
    services: [],
    activeServiceId: null,
    updatedAt: "2026-12-17T12:00:00.000Z",
  };
  const syncText = JSON.stringify(snapshot);
  assert.ok(!syncText.includes(FAKE_KEY));
  assert.ok(!syncText.includes(VAGALUME_API_KEY_STORAGE_KEY));

  const songFile = serializeSongFile([draft], "musica", "2026-12-17T12:00:00.000Z");
  assert.ok(!songFile.includes(FAKE_KEY));
});

test("cache curto do Vagalume não guarda a chave nem remartela", async () => {
  let calls = 0;
  const searcher = createOnlineSearcher({
    now: () => 5_000_000,
    sleep: async () => {},
    fetchFn: async () => {
      calls += 1;
      return fakeResponse(exactPayload());
    },
  });
  const query = { title: "Luz da Janela", artist: "Ministério Fictício" };
  await searcher.searchVagalume(query, FAKE_KEY);
  await searcher.searchVagalume(query, FAKE_KEY);
  assert.equal(calls, 1, "segunda busca igual veio do cache");
});

test("painel: fonte padrão Vagalume, chave, captcha e link na tela", () => {
  const panel = readFileSync(
    "components/library/OnlineSearchPanel.tsx",
    "utf8",
  );
  assert.match(panel, /Vagalume \(recomendado\)/);
  assert.match(panel, /LRCLIB \(sem chave\)/);
  assert.match(panel, /DEFAULT_ONLINE_SEARCH_SOURCE/);
  assert.match(panel, /auth\.vagalume\.com\.br\/settings\/api/);
  assert.match(panel, /Adicionar Credencial/);
  assert.match(panel, /Remover chave/);
  assert.match(panel, /só neste aparelho/);
  assert.match(panel, /Números da imagem/);
  assert.match(panel, /Ver no Vagalume/);
  assert.match(panel, /Importar tradução para revisar/);
  assert.match(panel, /Resultado aproximado/);
  // A chave salva nunca é exibida de volta nem vai para log.
  assert.doesNotMatch(panel, /console\./);
  const lib = readFileSync("lib/online-search.ts", "utf8");
  assert.doesNotMatch(lib, /console\./);
});
