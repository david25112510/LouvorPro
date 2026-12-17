import { createSong } from "./library";
import { foldText, newId, normalizeSectionName, splitLongLine } from "./lyrics";
import type { Phrase, Song } from "./types";

/**
 * Busca de música online (decisão D32) — núcleo puro + cliente da
 * LRCLIB, sem React e sem rede real nos testes (o `fetch` é
 * injetável e a suíte usa fonte simulada).
 *
 * Fonte: LRCLIB (https://lrclib.net/docs, conferida em 2026-12-17).
 * API gratuita, sem chave e sem conta, CORS aberto
 * (`Access-Control-Allow-Origin: *`), `GET /api/search` com `q` ou
 * `track_name` (+ `artist_name`), máximo de 20 resultados, campos
 * trackName/artistName/albumName/duration/plainLyrics/syncedLyrics/
 * instrumental. A doc pede identificação do cliente: no navegador o
 * `User-Agent` não é editável, então vai o alternativo documentado
 * `X-User-Agent`. Rate limit por IP com `429` + `Retry-After`, que
 * este cliente honra (pausa local até o prazo, sem martelar).
 *
 * Chamada direta do navegador do operador — sem proxy do servidor:
 * funciona no servidor local da igreja, na nuvem e no desktop
 * (exportação estática, sem API própria); o limite por IP fica por
 * igreja, em vez de todas dividirem o IP do servidor. O preço é um
 * único host nomeado no `connect-src` administrativo/desktop
 * (`https://lrclib.net`, lib/security.ts e src-tauri/tauri.conf.json);
 * projeção e API seguem fechadas.
 *
 * Nada aqui salva música: importar monta um rascunho para revisão no
 * editor (components/library/OnlineSearchPanel.tsx). É importação
 * pontual do operador, uma música por vez — sem redistribuir acervo,
 * sem scraping e sem letra de terceiros gravada no repositório.
 */

export const LRCLIB_ORIGIN = "https://lrclib.net";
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

export interface OnlineSongResult {
  /** Id do registro na LRCLIB (estável na fonte). */
  id: number;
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
  | "sem-internet"
  | "tempo-esgotado"
  | "limite-da-fonte"
  | "fonte-fora-do-ar"
  | "resposta-invalida"
  | "cancelada";

export class OnlineSearchError extends Error {
  readonly kind: OnlineSearchErrorKind;
  /** Segundos a esperar, quando a fonte pediu (429/503). */
  readonly retryAfterSec?: number;

  constructor(
    kind: OnlineSearchErrorKind,
    message: string,
    retryAfterSec?: number,
  ) {
    super(message);
    this.name = "OnlineSearchError";
    this.kind = kind;
    this.retryAfterSec = retryAfterSec;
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
  const seen = new Set<number>();
  for (const item of payload) {
    if (results.length >= ONLINE_SEARCH_LIMITS.results) break;
    if (!item || typeof item !== "object") continue;
    const raw = item as Record<string, unknown>;
    const title = sanitizeField(raw.trackName ?? raw.name);
    if (!title) continue;
    const id =
      typeof raw.id === "number" && Number.isFinite(raw.id)
        ? Math.floor(raw.id)
        : results.length + 1;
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

/** Prévia da letra: primeiras frases, como vão entrar no editor. */
export function previewPhrases(
  result: OnlineSongResult,
  max = 12,
): { phrases: Phrase[]; total: number } {
  const all = result.lyrics ? phrasesFromOnlineLyrics(result.lyrics) : [];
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

/** Crédito de origem gravado na música (campo `lyricsSource`). */
export function onlineSourceCredit(now: Date = new Date()): string {
  const date = now.toLocaleDateString("pt-BR");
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
): Song {
  return createSong(
    {
      title: result.title,
      artist: result.artist,
      album: result.album,
      durationSec: result.durationSec,
      phrases: result.lyrics ? phrasesFromOnlineLyrics(result.lyrics) : [],
      lyricsSource: onlineSourceCredit(new Date(now)),
      history: [
        {
          at: now,
          summary: "Importada da busca online (LRCLIB) — revisar a letra",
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
  search(
    query: OnlineSearchQuery,
    signal?: AbortSignal,
  ): Promise<OnlineSongResult[]>;
  /** Segundos restantes da pausa pedida pela fonte (0 = livre). */
  cooldownRemainingSec(): number;
}

function retryAfterSec(headers: { get(name: string): string | null }): number {
  const raw = headers.get("Retry-After");
  const seconds = raw ? Number.parseInt(raw, 10) : Number.NaN;
  return Number.isFinite(seconds) && seconds > 0
    ? Math.min(seconds, 3600)
    : 60;
}

/**
 * Buscador com timeout, cancelamento, cache curto, intervalo mínimo
 * entre buscas reais e pausa honrando `Retry-After` (429/503). Erros
 * são tipados para a tela mostrar o estado honesto de cada um.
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
  let lastRequestAt = 0;
  let blockedUntil = 0;

  const cooldownRemainingSec = () =>
    Math.max(0, Math.ceil((blockedUntil - now()) / 1000));

  async function search(
    query: OnlineSearchQuery,
    signal?: AbortSignal,
  ): Promise<OnlineSongResult[]> {
    const url = buildOnlineSearchUrl(query);
    const cached = cache.get(url);
    if (cached && now() - cached.at < cacheTtlMs) return cached.results;

    const cooldown = cooldownRemainingSec();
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
    const wait = lastRequestAt + minIntervalMs - now();
    if (wait > 0) await sleep(wait);
    lastRequestAt = now();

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
        headers: {
          Accept: "application/json",
          // Identificação pedida pela doc da LRCLIB; no navegador o
          // User-Agent é proibido, X-User-Agent é o alternativo oficial.
          "X-User-Agent": LRCLIB_CLIENT_ID,
        },
        signal: controller.signal,
      });

      if (response.status === 429 || response.status === 503) {
        const waitSec = retryAfterSec(response.headers);
        blockedUntil = now() + waitSec * 1000;
        throw new OnlineSearchError(
          "limite-da-fonte",
          response.status === 429
            ? `Muitas buscas seguidas: a fonte pediu para aguardar ${waitSec}s.`
            : `A fonte está sobrecarregada. Aguarde ${waitSec}s e tente de novo.`,
          waitSec,
        );
      }
      if (!response.ok) {
        throw new OnlineSearchError(
          "fonte-fora-do-ar",
          `A fonte de letras respondeu com erro (${response.status}). Tente de novo em instantes — ou cadastre manualmente.`,
        );
      }

      const body = await response.text();
      if (body.length > ONLINE_SEARCH_LIMITS.responseChars) {
        throw new OnlineSearchError(
          "resposta-invalida",
          "A fonte devolveu uma resposta grande demais e ela foi recusada.",
        );
      }
      let payload: unknown;
      try {
        payload = JSON.parse(body);
      } catch {
        throw new OnlineSearchError(
          "resposta-invalida",
          "A fonte respondeu num formato inesperado. Tente de novo em instantes.",
        );
      }
      const results = parseOnlineResults(payload);
      cache.set(url, { at: now(), results });
      return results;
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
      throw new OnlineSearchError(
        "sem-internet",
        "Não consegui falar com a fonte de letras — pode ser a internet daqui ou a fonte fora do ar. O cadastro manual continua funcionando.",
      );
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
    }
  }

  return { search, cooldownRemainingSec };
}

/** Buscador compartilhado da tela (cache/pausa valem entre aberturas). */
export const onlineSearcher = createOnlineSearcher();
