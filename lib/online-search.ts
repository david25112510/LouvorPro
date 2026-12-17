import { createSong } from "./library";
import { foldText, newId, normalizeSectionName, splitLongLine } from "./lyrics";
import type { Phrase, Song } from "./types";

/**
 * Busca de música online (decisão D32 + adendo Vagalume) — núcleo
 * puro + clientes das duas fontes, sem React e sem rede real nos
 * testes (o `fetch` é injetável e a suíte usa fonte simulada).
 *
 * Fontes (documentações conferidas em 2026-12-17):
 * - **Vagalume** (destaque/padrão na tela):
 *   https://api.vagalume.com.br/docs/letras/ — exige chave de API
 *   própria e gratuita (cadastro em
 *   https://auth.vagalume.com.br/settings/api/), CORS permitido no
 *   navegador, `GET /search.php?art=&mus=&extra=alb&apikey=` com
 *   `type` exact/aprox/song_notfound/notfound, `art{name,url}` e
 *   `mus[]{id,name,lang,url,text,translate[],alb}`. Rate limit pode
 *   voltar `{captcha:true, serial, captcha_img}`; a requisição
 *   seguinte leva `serial` + `udig` (números digitados). Termos:
 *   uso acompanhando o link para o conteúdo no Vagalume, sem
 *   transferir direitos de exibição — por isso o link da música é
 *   guardado na origem registrada e exibido no resultado/prévia.
 *   A página "Buscas em geral" (busca por termo/trecho) não pôde
 *   ser confirmada na documentação acessível em 2026-12-17, então
 *   NENHUM endpoint de termo é usado: no Vagalume a busca é
 *   artista + música (o `search.php` documentado); termo solto
 *   continua na LRCLIB. Sem scraping.
 * - **LRCLIB** (https://lrclib.net/docs): API gratuita, sem chave e
 *   sem conta, CORS aberto, `GET /api/search` com `q` ou
 *   `track_name` (+ `artist_name`), máximo de 20 resultados.
 *   Identificação pelo `X-User-Agent` documentado. Rate limit por
 *   IP com `429` + `Retry-After`, honrado com pausa local.
 *
 * Chamada direta do navegador do operador — sem proxy do servidor:
 * funciona no servidor local da igreja, na nuvem e no desktop
 * (exportação estática, sem API própria); o limite por IP fica por
 * igreja, em vez de todas dividirem o IP do servidor. O preço são
 * dois hosts nomeados no `connect-src` administrativo/desktop
 * (`https://api.vagalume.com.br` e `https://lrclib.net`,
 * lib/security.ts e src-tauri/tauri.conf.json); projeção e API
 * seguem fechadas. A imagem do captcha vem de
 * `www.vagalume.com.br`, já coberta pelo `img-src https:` existente.
 *
 * A chave do Vagalume é do operador e fica SOMENTE neste aparelho
 * (chave de armazenamento própria, fora de Settings/backup/sync/
 * nuvem/exportação — ver VAGALUME_API_KEY_STORAGE_KEY abaixo).
 * Nunca vai para código-fonte nem para log; mensagens de erro
 * nunca a ecoam, e o cache em memória não a usa como chave.
 *
 * Nada aqui salva música: importar monta um rascunho para revisão no
 * editor (components/library/OnlineSearchPanel.tsx). É importação
 * pontual do operador, uma música por vez — sem redistribuir acervo,
 * sem scraping e sem letra de terceiros gravada no repositório.
 */

export const LRCLIB_ORIGIN = "https://lrclib.net";
export const VAGALUME_API_ORIGIN = "https://api.vagalume.com.br";
export const VAGALUME_SITE_ORIGIN = "https://www.vagalume.com.br";
/** Onde o operador cria a chave gratuita (link mostrado na tela). */
export const VAGALUME_API_KEY_URL =
  "https://auth.vagalume.com.br/settings/api/";

/** Fonte da busca online; o Vagalume é o padrão/destaque na tela. */
export type OnlineSearchSource = "vagalume" | "lrclib";
export const DEFAULT_ONLINE_SEARCH_SOURCE: OnlineSearchSource = "vagalume";
export const LRCLIB_CLIENT_ID =
  "LouvorPro v0.1.0 (https://github.com/david25112510/LouvorPro)";

export const ONLINE_SEARCH_LIMITS = {
  /** Teto de cada campo de busca digitado pelo operador. */
  queryChars: 200,
  /** A API devolve no máximo 20; o cliente também corta em 20. */
  results: 20,
  /** Título/artista/álbum saneados cabem no schema da música (500). */
  fieldChars: 500,
  /** Letra maior que isto é cortada e sinalizada, nunca aceita inteira. */
  lyricsChars: 30_000,
  /** Frases do rascunho (schema aceita até 2.000). */
  phrases: 1_000,
  /** Corpo da resposta maior que isto é recusado sem parse. */
  responseChars: 2_000_000,
  /** Tempo máximo de uma busca antes de desistir com aviso. */
  timeoutMs: 12_000,
  /** Cache curto em memória: repetir a mesma busca não bate na fonte. */
  cacheTtlMs: 5 * 60_000,
  /** Intervalo mínimo entre buscas reais (rate limiting próprio). */
  minIntervalMs: 600,
} as const;

/** Tradução oferecida pela fonte — opção separada, nunca misturada. */
export interface OnlineTranslation {
  /** Código de idioma para a música (ex.: "pt-BR"), quando conhecido. */
  language?: string;
  /** Rótulo legível (ex.: "Português (Brasil)"). */
  languageLabel: string;
  /** Link da tradução na fonte, quando a fonte informa (validado). */
  url?: string;
  /** Letra traduzida saneada (texto puro). */
  lyrics: string;
  lyricsTruncated: boolean;
}

export interface OnlineSongResult {
  /** Id do registro na fonte (estável nela), como texto. */
  id: string;
  /** Fonte de onde veio o resultado. */
  source: OnlineSearchSource;
  /** Link da música na fonte (Vagalume: termo de uso exige o link). */
  sourceUrl?: string;
  /** Idioma da letra (ex.: "pt-BR"), quando a fonte informa. */
  language?: string;
  languageLabel?: string;
  /** Ano do álbum, quando a fonte informa. */
  year?: number;
  /** Vagalume: "exact" (achou) ou "aprox" (candidato aproximado). */
  match?: "exact" | "aprox";
  /** Traduções disponíveis (só Vagalume); importar é escolha à parte. */
  translations: OnlineTranslation[];
  title: string;
  artist?: string;
  album?: string;
  durationSec?: number;
  instrumental: boolean;
  /** Letra saneada (texto puro, sem HTML), quando a fonte tem. */
  lyrics?: string;
  /** true quando a letra passou do teto e foi cortada. */
  lyricsTruncated: boolean;
}

export type OnlineSearchErrorKind =
  | "consulta-vazia"
  | "consulta-incompleta"
  | "sem-chave"
  | "chave-invalida"
  | "captcha"
  | "sem-internet"
  | "tempo-esgotado"
  | "limite-da-fonte"
  | "fonte-fora-do-ar"
  | "resposta-invalida"
  | "cancelada";

/** Desafio de captcha do Vagalume (rate limit), já saneado. */
export interface OnlineCaptchaChallenge {
  serial: string;
  /** Imagem dos números (só https://www.vagalume.com.br); pode faltar. */
  imageUrl?: string;
}

export class OnlineSearchError extends Error {
  readonly kind: OnlineSearchErrorKind;
  /** Segundos a esperar, quando a fonte pediu (429/503). */
  readonly retryAfterSec?: number;
  /** Desafio a resolver, quando kind === "captcha". */
  readonly captcha?: OnlineCaptchaChallenge;

  constructor(
    kind: OnlineSearchErrorKind,
    message: string,
    retryAfterSec?: number,
    captcha?: OnlineCaptchaChallenge,
  ) {
    super(message);
    this.name = "OnlineSearchError";
    this.kind = kind;
    this.retryAfterSec = retryAfterSec;
    this.captcha = captcha;
  }
}

// ------------------------------------------------------------ sanitização

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

function decodeEntities(text: string): string {
  return text.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (whole, body) => {
    if (body.startsWith("#")) {
      const code = body[1] === "x" || body[1] === "X"
        ? Number.parseInt(body.slice(2), 16)
        : Number.parseInt(body.slice(1), 10);
      return Number.isFinite(code) && code >= 32 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : "";
    }
    return NAMED_ENTITIES[body.toLowerCase()] ?? whole;
  });
}

/**
 * Texto da fonte vira texto puro e nada mais: blocos de script/style
 * somem inteiros, qualquer tag é removida, entidades são decodificadas
 * depois da remoção (para `&lt;script&gt;` virar texto visível, nunca
 * marcação), controles e caracteres de direção invisíveis são
 * retirados. A tela renderiza como texto do React — sem HTML.
 */
export function sanitizeOnlineText(value: unknown, maxChars: number): string {
  if (typeof value !== "string") return "";
  const withoutBlocks = value
    .replace(/<(script|style|iframe|object|embed)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<(script|style|iframe|object|embed)\b[^>]*\/?>/gi, " ");
  const withoutTags = withoutBlocks.replace(/<[^>]*>/g, " ");
  const decoded = decodeEntities(withoutTags);
  const clean = decoded
    // Controles (menos \n e \t), DEL, bidi overrides e zero-width.
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, "")
    .replace(/\r\n?/g, "\n");
  return clean.slice(0, Math.max(0, maxChars));
}

/** Campo curto (título/artista/álbum): uma linha, espaços colapsados. */
function sanitizeField(value: unknown): string {
  return sanitizeOnlineText(value, ONLINE_SEARCH_LIMITS.fieldChars)
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Letra sincronizada (LRC) sem os carimbos `[mm:ss.xx]` e sem os
 * metadados `[ti:...]`/`[ar:...]` — só o texto das linhas.
 */
export function stripSyncedTimestamps(synced: string): string {
  return synced
    .split(/\r?\n/)
    .map((line) =>
      line
        .replace(/\[\d{1,3}:\d{2}(?:[.:]\d{1,3})?\]/g, "")
        .replace(/^\s*\[[a-zA-Z#]+:[^\]]*\]\s*$/, "")
        .trim(),
    )
    .join("\n");
}

// ------------------------------------------------- letra → frases/seções

/**
 * Cabeçalho de seção explícito no texto da fonte: `[Verse 1]`,
 * `(Chorus)`, `Bridge:`, `Refrão 2` sozinho na linha, ou
 * `[Verse 1: Nome]` (vale o trecho antes dos dois-pontos). Só nomes
 * conhecidos (lib/lyrics.ts) viram seção — bloco repetido sem
 * cabeçalho NÃO ganha rótulo inventado; fica sem seção para o
 * operador marcar na revisão.
 */
const SECTION_HEADER =
  /^\s*(?:\[\s*([^\]]+?)\s*\]|\(\s*([^\)]+?)\s*\)|([^\[\]()]{2,40}?))\s*:?\s*$/;

const KNOWN_SECTION =
  /^(intro|introducao|abertura|verso|verse|estrofe|pre[-\s]?refrao|pre[-\s]?chorus|refrao|chorus|coro|ponte|bridge|coro final|refrao final|final|outro|instrumental|solo|espontaneo|spontaneous|ministerio|v|r|c|p)(\s+\d+)?$/;

function sectionHeaderOf(line: string): string | undefined {
  const match = line.match(SECTION_HEADER);
  if (!match) return undefined;
  const squareBracketed = match[1] !== undefined;
  const raw = (match[1] ?? match[2] ?? match[3] ?? "").split(":")[0].trim();
  if (!raw) return undefined;
  // Sem colchetes retos, só aceita nome conhecido sozinho na linha —
  // uma frase da letra (ou um "(2x)") nunca vira cabeçalho por engano.
  // Com colchetes retos vale o comportamento do parser existente:
  // rótulo livre vira seção com o nome que a fonte deu.
  if (!KNOWN_SECTION.test(foldText(raw))) {
    return squareBracketed ? normalizeSectionName(raw) : undefined;
  }
  return normalizeSectionName(raw);
}

/**
 * Letra da fonte → frases no formato existente, com as mesmas regras
 * do cadastro manual (`parseLyrics`/`splitLongLine` em lib/lyrics.ts):
 * uma linha por frase, linha longa quebrada, cabeçalho explícito vira
 * seção das frases seguintes. A montagem é própria (em vez de delegar
 * o texto inteiro ao parser) para um "(2x)" sozinho continuar frase,
 * e não virar seção inventada.
 */
export function phrasesFromOnlineLyrics(lyrics: string): Phrase[] {
  const phrases: Phrase[] = [];
  let section: string | undefined;
  for (const line of lyrics.split(/\r?\n/)) {
    const text = line.trim();
    if (!text) continue;
    const header = sectionHeaderOf(text);
    if (header) {
      section = header;
      continue;
    }
    for (const chunk of splitLongLine(text)) {
      phrases.push({ id: newId("frase"), text: chunk, section });
      if (phrases.length >= ONLINE_SEARCH_LIMITS.phrases) return phrases;
    }
  }
  return phrases;
}

// ------------------------------------------------------------ resultados

function cleanDuration(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
  const seconds = Math.round(value);
  return seconds >= 1 && seconds <= 7200 ? seconds : undefined;
}

/**
 * Resposta da LRCLIB (desconhecida, de terceiro) → resultados
 * saneados e limitados. Registro sem título é descartado; letra
 * ausente/instrumental continua listável, só não importa.
 */
export function parseOnlineResults(payload: unknown): OnlineSongResult[] {
  if (!Array.isArray(payload)) {
    throw new OnlineSearchError(
      "resposta-invalida",
      "A fonte respondeu num formato inesperado. Tente de novo em instantes.",
    );
  }
  const results: OnlineSongResult[] = [];
  const seen = new Set<string>();
  for (const item of payload) {
    if (results.length >= ONLINE_SEARCH_LIMITS.results) break;
    if (!item || typeof item !== "object") continue;
    const raw = item as Record<string, unknown>;
    const title = sanitizeField(raw.trackName ?? raw.name);
    if (!title) continue;
    const id =
      typeof raw.id === "number" && Number.isFinite(raw.id)
        ? String(Math.floor(raw.id))
        : `lrclib-${results.length + 1}`;
    if (seen.has(id)) continue;
    seen.add(id);

    const plain =
      typeof raw.plainLyrics === "string" && raw.plainLyrics.trim()
        ? raw.plainLyrics
        : typeof raw.syncedLyrics === "string" && raw.syncedLyrics.trim()
          ? stripSyncedTimestamps(raw.syncedLyrics)
          : "";
    const lyrics = plain
      ? sanitizeOnlineText(plain, ONLINE_SEARCH_LIMITS.lyricsChars)
          .replace(/[ \t]+\n/g, "\n")
          .replace(/\n{3,}/g, "\n\n")
          .trim()
      : "";
    results.push({
      id,
      source: "lrclib",
      translations: [],
      title,
      artist: sanitizeField(raw.artistName) || undefined,
      album: sanitizeField(raw.albumName) || undefined,
      durationSec: cleanDuration(raw.duration),
      instrumental: raw.instrumental === true,
      lyrics: lyrics || undefined,
      lyricsTruncated: plain.length > ONLINE_SEARCH_LIMITS.lyricsChars,
    });
  }
  return results;
}

/**
 * Prévia da letra: primeiras frases, como vão entrar no editor.
 * `lyricsOverride` pré-visualiza uma tradução sem misturá-la ao
 * original.
 */
export function previewPhrases(
  result: OnlineSongResult,
  max = 12,
  lyricsOverride?: string,
): { phrases: Phrase[]; total: number } {
  const lyrics = lyricsOverride ?? result.lyrics;
  const all = lyrics ? phrasesFromOnlineLyrics(lyrics) : [];
  return { phrases: all.slice(0, max), total: all.length };
}

// ------------------------------------------------------------ duplicada

/**
 * Música já na biblioteca com o mesmo título (sem acento/caixa) e
 * intérprete compatível (igual, ou um dos lados sem intérprete).
 * Lixeira não conta: importar de novo é o caminho de volta.
 */
export function findExistingDuplicate(
  result: Pick<OnlineSongResult, "title" | "artist">,
  songs: readonly Song[],
): Song | undefined {
  const title = foldText(result.title);
  const artist = foldText(result.artist ?? "");
  return songs.find(
    (song) =>
      !song.deletedAt &&
      foldText(song.title) === title &&
      (!artist || !song.artist || foldText(song.artist) === artist),
  );
}

// ------------------------------------------------------------ rascunho

/**
 * Crédito de origem gravado na música (campo `lyricsSource`).
 * Vagalume: "Vagalume (vagalume.com.br) — importada em <data>" +
 * link da música no Vagalume (termo de uso da API: acompanhar o
 * link para o conteúdo). Tradução importada é declarada como tal,
 * com o link dela quando houver.
 */
export function onlineSourceCredit(
  result: Pick<OnlineSongResult, "source" | "sourceUrl">,
  now: Date = new Date(),
  translation?: OnlineTranslation,
): string {
  const date = now.toLocaleDateString("pt-BR");
  if (result.source === "vagalume") {
    const base = `Vagalume (vagalume.com.br) — importada em ${date}`;
    const link = translation?.url ?? result.sourceUrl;
    const kind = translation
      ? ` — tradução (${translation.languageLabel})`
      : "";
    return link ? `${base}${kind} — ${link}` : `${base}${kind}`;
  }
  return `LRCLIB (lrclib.net) — importada em ${date}`;
}

/**
 * Resultado → rascunho de música para REVISÃO no editor. Quem chama
 * nunca salva direto: o operador confere título/artista/letra e só
 * então salva (ou cancela e nada entra na biblioteca).
 */
export function draftSongFromOnline(
  result: OnlineSongResult,
  now: string = new Date().toISOString(),
  options: { translation?: OnlineTranslation } = {},
): Song {
  const translation = options.translation;
  const lyrics = translation?.lyrics ?? result.lyrics;
  const sourceName = result.source === "vagalume" ? "Vagalume" : "LRCLIB";
  return createSong(
    {
      title: result.title,
      artist: result.artist,
      album: result.album,
      year: result.year,
      // Idioma que a fonte declarou (tradução manda no dela); sem
      // declaração, o padrão pt-BR do cadastro — o operador ajusta.
      language: translation?.language ?? result.language ?? "pt-BR",
      durationSec: result.durationSec,
      phrases: lyrics ? phrasesFromOnlineLyrics(lyrics) : [],
      lyricsSource: onlineSourceCredit(result, new Date(now), translation),
      history: [
        {
          at: now,
          summary: translation
            ? `Importada da busca online (${sourceName}, tradução ${translation.languageLabel}) — revisar a letra`
            : `Importada da busca online (${sourceName}) — revisar a letra`,
        },
      ],
    },
    now,
  );
}

// ------------------------------------------------------------ cliente

export interface OnlineSearchQuery {
  title?: string;
  artist?: string;
}

/** URL da busca: título+artista estruturados; só artista vai como `q`. */
export function buildOnlineSearchUrl(query: OnlineSearchQuery): string {
  const title = (query.title ?? "")
    .trim()
    .slice(0, ONLINE_SEARCH_LIMITS.queryChars);
  const artist = (query.artist ?? "")
    .trim()
    .slice(0, ONLINE_SEARCH_LIMITS.queryChars);
  if (!title && !artist) {
    throw new OnlineSearchError(
      "consulta-vazia",
      "Digite o nome da música e/ou do artista para buscar.",
    );
  }
  const params = new URLSearchParams();
  if (title) {
    params.set("track_name", title);
    if (artist) params.set("artist_name", artist);
  } else {
    params.set("q", artist);
  }
  return `${LRCLIB_ORIGIN}/api/search?${params.toString()}`;
}


// ------------------------------------------------------------ Vagalume

/**
 * Códigos de idioma da API do Vagalume (doc de letras): 1 pt-BR,
 * 2 inglês, 3 espanhol, 4 francês, 5 alemão, 6 italiano, 7
 * holandês, 8 japonês, 9 pt-PT, 999999 outros.
 */
const VAGALUME_LANGUAGES: Record<
  number,
  { language?: string; label: string }
> = {
  1: { language: "pt-BR", label: "Português (Brasil)" },
  2: { language: "en", label: "Inglês" },
  3: { language: "es", label: "Espanhol" },
  4: { language: "fr", label: "Francês" },
  5: { language: "de", label: "Alemão" },
  6: { language: "it", label: "Italiano" },
  7: { language: "nl", label: "Holandês" },
  8: { language: "ja", label: "Japonês" },
  9: { language: "pt-PT", label: "Português (Portugal)" },
  999999: { label: "Outro idioma" },
};

export function vagalumeLanguage(code: unknown): {
  language?: string;
  label?: string;
} {
  const numeric =
    typeof code === "number"
      ? code
      : typeof code === "string"
        ? Number.parseInt(code, 10)
        : Number.NaN;
  const found = VAGALUME_LANGUAGES[numeric];
  return found ? { language: found.language, label: found.label } : {};
}

/**
 * URL vinda da fonte só é aceita se for https do próprio Vagalume —
 * link de terceiro disfarçado na resposta nunca vira link clicável
 * nem entra na origem registrada.
 */
export function safeVagalumeUrl(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim().slice(0, 500);
  try {
    const url = new URL(trimmed);
    if (
      url.protocol === "https:" &&
      (url.hostname === "www.vagalume.com.br" ||
        url.hostname === "vagalume.com.br") &&
      !url.username &&
      !url.password
    ) {
      return url.toString();
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function cleanLyrics(value: unknown): {
  lyrics?: string;
  truncated: boolean;
} {
  if (typeof value !== "string" || !value.trim()) {
    return { truncated: false };
  }
  const lyrics = sanitizeOnlineText(value, ONLINE_SEARCH_LIMITS.lyricsChars)
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return {
    lyrics: lyrics || undefined,
    truncated: value.length > ONLINE_SEARCH_LIMITS.lyricsChars,
  };
}

/**
 * Resposta de captcha do Vagalume (`{captcha:true, serial,
 * captcha_img}`), saneada — ou null se não for captcha. A imagem
 * só é aceita do domínio do Vagalume (a doc manda usar a URL
 * informada, sem montar a própria); serial é texto curto seguro.
 */
export function parseVagalumeCaptcha(
  payload: unknown,
): OnlineCaptchaChallenge | null {
  if (!payload || typeof payload !== "object") return null;
  const raw = payload as Record<string, unknown>;
  if (raw.captcha !== true) return null;
  const serial =
    typeof raw.serial === "number" && Number.isFinite(raw.serial)
      ? String(Math.floor(raw.serial))
      : typeof raw.serial === "string"
        ? raw.serial.trim()
        : "";
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(serial)) {
    // Captcha sem serial utilizável: desafio vazio sinaliza a pausa
    // honesta na tela, sem inventar requisição.
    return { serial: "" };
  }
  return { serial, imageUrl: safeVagalumeUrl(raw.captcha_img) };
}

/**
 * Resposta do `search.php` do Vagalume → resultados saneados.
 * `notfound` (artista) e `song_notfound` (música) são lista vazia,
 * não erro; `exact`/`aprox` trazem `mus[]` (aprox pode trazer
 * vários candidatos). Traduções viram opção separada. Álbum/ano
 * vêm de `extra=alb`. Nada de HTML da fonte sobrevive.
 */
export function parseVagalumeResults(payload: unknown): OnlineSongResult[] {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new OnlineSearchError(
      "resposta-invalida",
      "O Vagalume respondeu num formato inesperado. Tente de novo em instantes.",
    );
  }
  const raw = payload as Record<string, unknown>;
  const type = typeof raw.type === "string" ? raw.type : "";
  if (type === "notfound" || type === "song_notfound") return [];
  if (type !== "exact" && type !== "aprox") {
    // Erro declarado pela fonte sem `type`: chave recusada tem
    // mensagem própria — sem ecoar o texto da fonte (nem a chave).
    const declared =
      typeof raw.error === "string"
        ? raw.error
        : typeof raw.message === "string"
          ? raw.message
          : "";
    if (/key|chave|auth|credencial|credential/i.test(declared)) {
      throw new OnlineSearchError(
        "chave-invalida",
        "O Vagalume recusou a chave de API deste aparelho. Confira se ela foi copiada inteira ou crie uma nova — a busca na LRCLIB segue funcionando sem chave.",
      );
    }
    throw new OnlineSearchError(
      "resposta-invalida",
      "O Vagalume respondeu num formato inesperado. Tente de novo em instantes.",
    );
  }
  const art =
    raw.art && typeof raw.art === "object"
      ? (raw.art as Record<string, unknown>)
      : {};
  const artist = sanitizeField(art.name) || undefined;
  const songs = Array.isArray(raw.mus) ? raw.mus : [];
  const results: OnlineSongResult[] = [];
  const seen = new Set<string>();
  for (const item of songs) {
    if (results.length >= ONLINE_SEARCH_LIMITS.results) break;
    if (!item || typeof item !== "object") continue;
    const song = item as Record<string, unknown>;
    const title = sanitizeField(song.name);
    if (!title) continue;
    const id =
      typeof song.id === "string" && song.id.trim()
        ? sanitizeField(song.id).slice(0, 120)
        : `vagalume-${results.length + 1}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const lang = vagalumeLanguage(song.lang);
    const alb =
      song.alb && typeof song.alb === "object"
        ? (song.alb as Record<string, unknown>)
        : {};
    const yearRaw =
      typeof alb.year === "string"
        ? Number.parseInt(alb.year, 10)
        : typeof alb.year === "number"
          ? alb.year
          : Number.NaN;
    const { lyrics, truncated } = cleanLyrics(song.text);
    const translations: OnlineTranslation[] = [];
    const rawTranslations = Array.isArray(song.translate)
      ? song.translate
      : [];
    for (const entry of rawTranslations) {
      if (translations.length >= 5) break;
      if (!entry || typeof entry !== "object") continue;
      const tr = entry as Record<string, unknown>;
      const trLyrics = cleanLyrics(tr.text);
      if (!trLyrics.lyrics) continue;
      const trLang = vagalumeLanguage(tr.lang);
      translations.push({
        language: trLang.language,
        languageLabel: trLang.label ?? "Outro idioma",
        url: safeVagalumeUrl(tr.url),
        lyrics: trLyrics.lyrics,
        lyricsTruncated: trLyrics.truncated,
      });
    }
    results.push({
      id,
      source: "vagalume",
      sourceUrl: safeVagalumeUrl(song.url),
      language: lang.language,
      languageLabel: lang.label,
      year:
        Number.isFinite(yearRaw) && yearRaw >= 1000 && yearRaw <= 2100
          ? Math.floor(yearRaw)
          : undefined,
      match: type,
      translations,
      title,
      artist,
      album: sanitizeField(alb.name) || undefined,
      instrumental: false,
      lyrics,
      lyricsTruncated: truncated,
    });
  }
  return results;
}

/** Resposta do captcha: serial do desafio + números digitados. */
export interface VagalumeCaptchaAnswer {
  serial: string;
  udig: string;
}

/**
 * URL da busca no Vagalume (`search.php` documentado, com
 * `extra=alb` para álbum/ano). Exige artista E música: sem os dois
 * o endpoint documentado não devolve candidatos — termo solto é na
 * LRCLIB. A chave vai só nesta URL da requisição direta ao
 * Vagalume; nunca é registrada em log nem usada como chave de cache.
 */
export function buildVagalumeSearchUrl(
  query: OnlineSearchQuery,
  apiKey: string,
  captcha?: VagalumeCaptchaAnswer,
): string {
  const title = (query.title ?? "")
    .trim()
    .slice(0, ONLINE_SEARCH_LIMITS.queryChars);
  const artist = (query.artist ?? "")
    .trim()
    .slice(0, ONLINE_SEARCH_LIMITS.queryChars);
  if (!title && !artist) {
    throw new OnlineSearchError(
      "consulta-vazia",
      "Digite o nome da música e o artista para buscar no Vagalume.",
    );
  }
  if (!title || !artist) {
    throw new OnlineSearchError(
      "consulta-incompleta",
      "No Vagalume a busca precisa do nome da música E do artista/ministério. Para buscar só por um termo, troque a fonte para a LRCLIB.",
    );
  }
  const key = normalizeVagalumeApiKey(apiKey);
  if (!key) {
    throw new OnlineSearchError(
      apiKey.trim() ? "chave-invalida" : "sem-chave",
      apiKey.trim()
        ? "A chave de API guardada neste aparelho parece incompleta. Confira a cópia ou remova e cole de novo."
        : "Para buscar no Vagalume falta a chave de API gratuita deste aparelho. Crie a sua e cole aqui — ou busque na LRCLIB, que não pede chave.",
    );
  }
  const params = new URLSearchParams();
  params.set("art", artist);
  params.set("mus", title);
  params.set("extra", "alb");
  if (captcha) {
    if (
      !/^[A-Za-z0-9_-]{1,64}$/.test(captcha.serial) ||
      !/^\d{1,10}$/.test(captcha.udig.trim())
    ) {
      throw new OnlineSearchError(
        "captcha",
        "Digite os números da imagem para continuar a busca no Vagalume.",
      );
    }
    params.set("serial", captcha.serial);
    params.set("udig", captcha.udig.trim());
  }
  params.set("apikey", key);
  return `${VAGALUME_API_ORIGIN}/search.php?${params.toString()}`;
}

// ------------------------------------------- chave de API (só aparelho)

/**
 * Chave física da chave de API do Vagalume. É do APARELHO: está em
 * DEVICE_STORAGE_KEYS (lib/namespace.ts, sem namespace de conta) e
 * propositalmente FORA de STORAGE_KEYS/MIRRORED_STORAGE_KEYS
 * (lib/repository.ts), de Settings, do backup exportado, da fila/
 * snapshot de sync e de qualquer exportação. Quem tem acesso ao
 * navegador deste aparelho lê a chave — por isso ela é pessoal,
 * gratuita e revogável no site do Vagalume, e a tela oferece
 * remover. Nunca entra no código-fonte nem em log.
 */
export const VAGALUME_API_KEY_STORAGE_KEY =
  "louvorpro.vagalume-api-key.v1";

/** Formato aceito: texto curto sem espaços (a chave é um token). */
export function normalizeVagalumeApiKey(
  value: string | null | undefined,
): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return /^[A-Za-z0-9._~+/=-]{8,200}$/.test(trimmed) ? trimmed : null;
}

/** Armazenamento chave-valor mínimo (lib/platform/storage.ts). */
export interface ApiKeyStorage {
  get(key: string): string | null;
  set(key: string, value: string): void;
  remove(key: string): void;
}

export function loadVagalumeApiKey(storage: ApiKeyStorage): string | null {
  try {
    return normalizeVagalumeApiKey(
      storage.get(VAGALUME_API_KEY_STORAGE_KEY),
    );
  } catch {
    return null;
  }
}

/** Guarda a chave só neste aparelho; devolve false se não coube. */
export function saveVagalumeApiKey(
  storage: ApiKeyStorage,
  value: string,
): boolean {
  const key = normalizeVagalumeApiKey(value);
  if (!key) return false;
  try {
    storage.set(VAGALUME_API_KEY_STORAGE_KEY, key);
    return true;
  } catch {
    return false;
  }
}

export function removeVagalumeApiKey(storage: ApiKeyStorage): void {
  try {
    storage.remove(VAGALUME_API_KEY_STORAGE_KEY);
  } catch {
    // Remover é best-effort: sem acesso ao armazenamento, nada a fazer.
  }
}

type FetchFn = (
  input: string,
  init: {
    method: string;
    headers: Record<string, string>;
    signal: AbortSignal;
  },
) => Promise<{
  ok: boolean;
  status: number;
  headers: { get(name: string): string | null };
  text(): Promise<string>;
}>;

export interface OnlineSearcherOptions {
  fetchFn?: FetchFn;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  isOnline?: () => boolean;
  timeoutMs?: number;
  cacheTtlMs?: number;
  minIntervalMs?: number;
}

export interface OnlineSearcher {
  /** Busca na LRCLIB (sem chave; aceita termo solto). */
  search(
    query: OnlineSearchQuery,
    signal?: AbortSignal,
  ): Promise<OnlineSongResult[]>;
  /**
   * Busca no Vagalume (artista + música, chave do aparelho).
   * Rate limit volta como erro kind "captcha" com o desafio;
   * repetir com `captcha` {serial, udig} continua a mesma busca.
   */
  searchVagalume(
    query: OnlineSearchQuery,
    apiKey: string,
    signal?: AbortSignal,
    captcha?: VagalumeCaptchaAnswer,
  ): Promise<OnlineSongResult[]>;
  /** Segundos restantes da pausa pedida pela fonte (0 = livre). */
  cooldownRemainingSec(source?: OnlineSearchSource): number;
}

function retryAfterSec(headers: { get(name: string): string | null }): number {
  const raw = headers.get("Retry-After");
  const seconds = raw ? Number.parseInt(raw, 10) : Number.NaN;
  return Number.isFinite(seconds) && seconds > 0
    ? Math.min(seconds, 3600)
    : 60;
}

interface SourceState {
  lastRequestAt: number;
  blockedUntil: number;
}

/**
 * Buscador das duas fontes com timeout, cancelamento, cache curto,
 * intervalo mínimo entre buscas reais e pausa honrando
 * `Retry-After` (429/503) — estado separado por fonte, para a pausa
 * de uma não travar a outra. Erros são tipados para a tela mostrar
 * o estado honesto de cada um. O cache nunca guarda a chave do
 * Vagalume: a chave do mapa é fonte+consulta, sem credencial.
 */
export function createOnlineSearcher(
  options: OnlineSearcherOptions = {},
): OnlineSearcher {
  const fetchFn: FetchFn =
    options.fetchFn ??
    ((input, init) => fetch(input, init) as ReturnType<FetchFn>);
  const now = options.now ?? (() => Date.now());
  const sleep =
    options.sleep ??
    ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const isOnline =
    options.isOnline ??
    (() => typeof navigator === "undefined" || navigator.onLine !== false);
  const timeoutMs = options.timeoutMs ?? ONLINE_SEARCH_LIMITS.timeoutMs;
  const cacheTtlMs = options.cacheTtlMs ?? ONLINE_SEARCH_LIMITS.cacheTtlMs;
  const minIntervalMs =
    options.minIntervalMs ?? ONLINE_SEARCH_LIMITS.minIntervalMs;

  const cache = new Map<string, { at: number; results: OnlineSongResult[] }>();
  const states: Record<OnlineSearchSource, SourceState> = {
    vagalume: { lastRequestAt: 0, blockedUntil: 0 },
    lrclib: { lastRequestAt: 0, blockedUntil: 0 },
  };

  const cooldownRemainingSec = (source: OnlineSearchSource = "lrclib") =>
    Math.max(0, Math.ceil((states[source].blockedUntil - now()) / 1000));

  async function requestJson(
    source: OnlineSearchSource,
    url: string,
    headers: Record<string, string>,
    signal?: AbortSignal,
  ): Promise<unknown> {
    const state = states[source];
    const sourceName = source === "vagalume" ? "Vagalume" : "LRCLIB";
    const cooldown = cooldownRemainingSec(source);
    if (cooldown > 0) {
      throw new OnlineSearchError(
        "limite-da-fonte",
        `A fonte pediu uma pausa. Aguarde ${cooldown}s e tente de novo.`,
        cooldown,
      );
    }
    if (!isOnline()) {
      throw new OnlineSearchError(
        "sem-internet",
        "Sem internet neste aparelho. A busca online precisa de conexão — o cadastro manual continua funcionando.",
      );
    }
    if (signal?.aborted) {
      throw new OnlineSearchError("cancelada", "Busca cancelada.");
    }

    // Rate limiting próprio: buscas reais espaçadas, nunca em rajada.
    const wait = state.lastRequestAt + minIntervalMs - now();
    if (wait > 0) await sleep(wait);
    state.lastRequestAt = now();

    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    const onAbort = () => controller.abort();
    signal?.addEventListener("abort", onAbort, { once: true });

    try {
      const response = await fetchFn(url, {
        method: "GET",
        headers,
        signal: controller.signal,
      });

      if (response.status === 429 || response.status === 503) {
        const waitSec = retryAfterSec(response.headers);
        state.blockedUntil = now() + waitSec * 1000;
        throw new OnlineSearchError(
          "limite-da-fonte",
          response.status === 429
            ? `Muitas buscas seguidas: a fonte pediu para aguardar ${waitSec}s.`
            : `A fonte está sobrecarregada. Aguarde ${waitSec}s e tente de novo.`,
          waitSec,
        );
      }
      if (
        source === "vagalume" &&
        (response.status === 401 || response.status === 403)
      ) {
        throw new OnlineSearchError(
          "chave-invalida",
          "O Vagalume recusou a chave de API deste aparelho. Confira se ela foi copiada inteira ou crie uma nova — a busca na LRCLIB segue funcionando sem chave.",
        );
      }
      if (!response.ok) {
        throw new OnlineSearchError(
          "fonte-fora-do-ar",
          `A fonte de letras (${sourceName}) respondeu com erro (${response.status}). Tente de novo em instantes — ou cadastre manualmente.`,
        );
      }

      const body = await response.text();
      if (body.length > ONLINE_SEARCH_LIMITS.responseChars) {
        throw new OnlineSearchError(
          "resposta-invalida",
          "A fonte devolveu uma resposta grande demais e ela foi recusada.",
        );
      }
      try {
        return JSON.parse(body) as unknown;
      } catch {
        throw new OnlineSearchError(
          "resposta-invalida",
          "A fonte respondeu num formato inesperado. Tente de novo em instantes.",
        );
      }
    } catch (error) {
      if (error instanceof OnlineSearchError) throw error;
      if (signal?.aborted) {
        throw new OnlineSearchError("cancelada", "Busca cancelada.");
      }
      if (timedOut) {
        throw new OnlineSearchError(
          "tempo-esgotado",
          "A busca demorou demais e foi interrompida. Confira a conexão e tente de novo.",
        );
      }
      // fetch rejeita assim sem rede, DNS ou CORS: não dá para
      // distinguir com certeza, e a mensagem diz exatamente isso.
      // A URL (que no Vagalume leva a chave) nunca entra na mensagem.
      throw new OnlineSearchError(
        "sem-internet",
        "Não consegui falar com a fonte de letras — pode ser a internet daqui ou a fonte fora do ar. O cadastro manual continua funcionando.",
      );
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
    }
  }

  function cacheKey(source: OnlineSearchSource, query: OnlineSearchQuery) {
    const title = (query.title ?? "").trim().toLowerCase();
    const artist = (query.artist ?? "").trim().toLowerCase();
    return `${source}\n${title}\n${artist}`;
  }

  async function search(
    query: OnlineSearchQuery,
    signal?: AbortSignal,
  ): Promise<OnlineSongResult[]> {
    const url = buildOnlineSearchUrl(query);
    const key = cacheKey("lrclib", query);
    const cached = cache.get(key);
    if (cached && now() - cached.at < cacheTtlMs) return cached.results;
    const payload = await requestJson(
      "lrclib",
      url,
      {
        Accept: "application/json",
        // Identificação pedida pela doc da LRCLIB; no navegador o
        // User-Agent é proibido, X-User-Agent é o alternativo oficial.
        "X-User-Agent": LRCLIB_CLIENT_ID,
      },
      signal,
    );
    const results = parseOnlineResults(payload);
    cache.set(key, { at: now(), results });
    return results;
  }

  async function searchVagalume(
    query: OnlineSearchQuery,
    apiKey: string,
    signal?: AbortSignal,
    captcha?: VagalumeCaptchaAnswer,
  ): Promise<OnlineSongResult[]> {
    // Valida consulta e chave antes de qualquer rede (sem chave /
    // chave malformada / falta artista ou música: erro honesto).
    const url = buildVagalumeSearchUrl(query, apiKey, captcha);
    const key = cacheKey("vagalume", query);
    if (!captcha) {
      const cached = cache.get(key);
      if (cached && now() - cached.at < cacheTtlMs) return cached.results;
    }
    const payload = await requestJson(
      "vagalume",
      url,
      { Accept: "application/json" },
      signal,
    );
    const challenge = parseVagalumeCaptcha(payload);
    if (challenge) {
      throw new OnlineSearchError(
        "captcha",
        challenge.serial && challenge.imageUrl
          ? "O Vagalume pediu uma verificação rápida (limite de buscas): digite os números da imagem para continuar."
          : "O Vagalume pediu uma verificação de limite de buscas que não deu para mostrar aqui. Aguarde um pouco e tente de novo — ou busque na LRCLIB enquanto isso.",
        undefined,
        challenge,
      );
    }
    const results = parseVagalumeResults(payload);
    cache.set(key, { at: now(), results });
    return results;
  }

  return { search, searchVagalume, cooldownRemainingSec };
}

/** Buscador compartilhado da tela (cache/pausa valem entre aberturas). */
export const onlineSearcher = createOnlineSearcher();
