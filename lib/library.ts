import { foldText, newId, normalizeSectionName } from "./lyrics";
import type { Phrase, Song } from "./types";

/**
 * Biblioteca de louvores (Fase 5) — lógica pura, sem React nem storage.
 *
 * Busca/filtros/ordenação, ordem de execução (arranjo de seções),
 * favoritos/arquivo/lixeira, duplicação, histórico de alterações e
 * contagem de uso. A tela (components/library) só apresenta; o estado
 * continua sendo a lista de músicas do useAppState, então local, nuvem,
 * backup e sync entre abas carregam os campos novos sem caminho novo.
 */

export const TRASH_RETENTION_DAYS = 30;
export const RECENT_USE_DAYS = 90;

/** Campos da Fase 5 com padrão seguro, para montar música nova. */
export function songDefaults(): Pick<
  Song,
  | "composers"
  | "language"
  | "tags"
  | "categories"
  | "favorite"
  | "archived"
  | "useCount"
  | "arrangement"
  | "history"
> {
  return {
    composers: [],
    language: "pt-BR",
    tags: [],
    categories: [],
    favorite: false,
    archived: false,
    useCount: 0,
    arrangement: [],
    history: [],
  };
}

export function createSong(
  input: Partial<Song> & Pick<Song, "title" | "phrases">,
  now: string = new Date().toISOString(),
): Song {
  return {
    ...songDefaults(),
    id: newId("musica"),
    createdAt: now,
    updatedAt: now,
    ...input,
    history: input.history ?? [{ at: now, summary: "Música criada" }],
  };
}

/** Acrescenta entrada ao histórico (teto de 100) sem mutar a música. */
export function withHistory(
  song: Song,
  summary: string,
  at: string = new Date().toISOString(),
): Song {
  return {
    ...song,
    history: [...song.history, { at, summary }].slice(-100),
  };
}

function listChanged(a: string[], b: string[]): boolean {
  return a.length !== b.length || a.some((item, index) => item !== b[index]);
}

/**
 * Resumo legível do que mudou entre duas versões da música, para o
 * histórico. Sem mudança relevante, devolve null (não registra ruído).
 */
export function describeSongChanges(before: Song, after: Song): string | null {
  const parts: string[] = [];
  if (before.title !== after.title) parts.push("título");
  if (before.alternateTitle !== after.alternateTitle)
    parts.push("título alternativo");
  if (before.artist !== after.artist) parts.push("intérprete/ministério");
  if (listChanged(before.composers, after.composers)) parts.push("compositores");
  if (before.album !== after.album || before.year !== after.year)
    parts.push("álbum/ano");
  if (before.language !== after.language) parts.push("idioma");
  if (before.musicalKey !== after.musicalKey) parts.push("tom");
  if (before.bpm !== after.bpm || before.timeSignature !== after.timeSignature)
    parts.push("andamento/compasso");
  if (before.durationSec !== after.durationSec) parts.push("duração");
  if (listChanged(before.tags, after.tags)) parts.push("etiquetas");
  if (listChanged(before.categories, after.categories)) parts.push("categorias");
  if (before.notes !== after.notes) parts.push("observações");
  if (
    before.ccli !== after.ccli ||
    before.copyright !== after.copyright ||
    before.lyricsSource !== after.lyricsSource
  ) {
    parts.push("CCLI/direitos/fonte");
  }
  if (listChanged(before.arrangement, after.arrangement))
    parts.push("ordem de execução");
  if (before.themeId !== after.themeId) parts.push("tema");
  const phrasesChanged =
    before.phrases.length !== after.phrases.length ||
    before.phrases.some((phrase, index) => {
      const other = after.phrases[index];
      return (
        !other ||
        phrase.text !== other.text ||
        phrase.section !== other.section ||
        Boolean(phrase.custom) !== Boolean(other.custom)
      );
    });
  if (phrasesChanged) parts.push("letra/frases");
  if (parts.length === 0) return null;
  return `Alterado: ${parts.join(", ")}`;
}

// ---- Estado na biblioteca: ativa, arquivada, lixeira ----

export function isTrashed(song: Song): boolean {
  return Boolean(song.deletedAt);
}

/** Pode ir para o culto/setlist/projeção: nem arquivada, nem na lixeira. */
export function isActiveSong(song: Song): boolean {
  return !song.archived && !song.deletedAt;
}

export function archiveSong(
  song: Song,
  archived: boolean,
  now: string = new Date().toISOString(),
): Song {
  return withHistory(
    { ...song, archived, updatedAt: now },
    archived ? "Arquivada" : "Desarquivada",
    now,
  );
}

/** Exclusão suave: vai para a lixeira, restaurável. */
export function trashSong(
  song: Song,
  now: string = new Date().toISOString(),
): Song {
  return withHistory(
    { ...song, deletedAt: now, updatedAt: now },
    "Movida para a lixeira",
    now,
  );
}

export function restoreSong(
  song: Song,
  now: string = new Date().toISOString(),
): Song {
  const restored = { ...song, updatedAt: now };
  delete restored.deletedAt;
  return withHistory(restored, "Restaurada da lixeira", now);
}

/** Dias restantes na lixeira antes do prazo sugerido de limpeza. */
export function trashDaysLeft(
  song: Song,
  now: Date = new Date(),
): number | null {
  if (!song.deletedAt) return null;
  const deleted = Date.parse(song.deletedAt);
  if (Number.isNaN(deleted)) return null;
  const elapsedDays = (now.getTime() - deleted) / 86_400_000;
  return Math.max(0, Math.ceil(TRASH_RETENTION_DAYS - elapsedDays));
}

/** Esvazia a lixeira (exclusão definitiva só das que já estavam nela). */
export function emptyTrash(songs: readonly Song[]): Song[] {
  return songs.filter((song) => !isTrashed(song));
}

export function toggleFavorite(
  song: Song,
  now: string = new Date().toISOString(),
): Song {
  return { ...song, favorite: !song.favorite, updatedAt: now };
}

/**
 * Duplica com ids novos (música e frases), título marcado, uso zerado e
 * fora da lixeira/arquivo — a cópia nasce pronta para editar.
 */
export function duplicateSong(
  song: Song,
  now: string = new Date().toISOString(),
): Song {
  return {
    ...song,
    id: newId("musica"),
    title: `${song.title} (cópia)`.slice(0, 500),
    composers: [...song.composers],
    tags: [...song.tags],
    categories: [...song.categories],
    arrangement: [...song.arrangement],
    phrases: song.phrases.map((phrase) => ({
      ...phrase,
      id: newId("frase"),
    })),
    favorite: false,
    archived: false,
    deletedAt: undefined,
    lastUsedAt: undefined,
    useCount: 0,
    createdAt: now,
    updatedAt: now,
    history: [{ at: now, summary: `Duplicada de "${song.title}"` }],
  };
}

/** Registra uma utilização (entrou no telão): conta e marca a data. */
export function registerSongUse(
  song: Song,
  now: string = new Date().toISOString(),
): Song {
  return {
    ...song,
    useCount: song.useCount + 1,
    lastUsedAt: now,
    updatedAt: now,
  };
}

// ---- Seções e ordem de execução ----

export interface SectionGroup {
  /** Rótulo normalizado, ex.: "Verso 1". Frases sem seção: "". */
  section: string;
  phrases: Phrase[];
}

/** Agrupa frases por rótulo de seção (normalizado), na ordem em que surgem. */
export function sectionGroups(phrases: readonly Phrase[]): SectionGroup[] {
  const groups: SectionGroup[] = [];
  const byName = new Map<string, SectionGroup>();
  for (const phrase of phrases) {
    const section = phrase.section
      ? normalizeSectionName(phrase.section)
      : "";
    let group = byName.get(section);
    if (!group) {
      group = { section, phrases: [] };
      byName.set(section, group);
      groups.push(group);
    }
    group.phrases.push(phrase);
  }
  return groups;
}

/** Rótulos de seção presentes na música (sem o grupo sem seção). */
export function songSections(song: Song): string[] {
  return sectionGroups(song.phrases)
    .map((group) => group.section)
    .filter(Boolean);
}

export interface ArrangementCheck {
  /** Tokens do arranjo que não casam com nenhuma seção da letra. */
  unknown: string[];
  /** Seções da letra fora do arranjo (não serão projetadas). */
  unused: string[];
}

export function checkArrangement(song: Song): ArrangementCheck {
  const sections = songSections(song);
  const known = new Set(sections.map((section) => foldText(section)));
  const used = new Set(
    song.arrangement.map((token) => foldText(normalizeSectionName(token))),
  );
  return {
    unknown: song.arrangement.filter(
      (token) => !known.has(foldText(normalizeSectionName(token))),
    ),
    unused: sections.filter((section) => !used.has(foldText(section))),
  };
}

/**
 * Frases na ordem de execução: sem arranjo, a ordem natural; com
 * arranjo, cada token repete as frases daquela seção (V1 R V2 R…).
 * Token desconhecido é ignorado aqui (a tela avisa via checkArrangement)
 * e seção fora do arranjo não projeta — é para isso que o arranjo serve.
 * Se o arranjo não casa com nada, volta à ordem natural: o telão nunca
 * fica vazio por um arranjo quebrado.
 */
export function executionPhrases(song: Song): Phrase[] {
  if (song.arrangement.length === 0) return song.phrases;
  const groups = new Map(
    sectionGroups(song.phrases).map((group) => [
      foldText(group.section),
      group.phrases,
    ]),
  );
  const ordered: Phrase[] = [];
  for (const token of song.arrangement) {
    const phrases = groups.get(foldText(normalizeSectionName(token)));
    if (phrases) ordered.push(...phrases);
  }
  return ordered.length > 0 ? ordered : song.phrases;
}

/**
 * Interpreta o arranjo digitado: "Verso 1, Refrão, V2, R, Ponte, R"
 * (separadores: vírgula, ponto e vírgula, seta ou quebra de linha).
 */
export function parseArrangement(raw: string): string[] {
  return raw
    .split(/[,;>\n]+/)
    .map((token) => normalizeSectionName(token))
    .filter(Boolean)
    .slice(0, 100);
}

export function formatArrangement(arrangement: readonly string[]): string {
  return arrangement.join(", ");
}

// ---- Busca, filtros e ordenação ----

/**
 * Índice de busca memoizado por identidade da música (Fase 18).
 * Antes, cada tecla digitada reconstruía o texto buscável de TODAS
 * as músicas (título + letra inteira, sem acento): com 2.000 músicas
 * eram ~110 ms por busca neste ambiente — o campo engasgava. As
 * músicas são imutáveis no app (editar cria objeto novo), então o
 * WeakMap por objeto é seguro e o índice da versão antiga é coletado
 * sozinho. Medições em docs/PERFORMANCE.md.
 */
const searchTextCache = new WeakMap<Song, string>();
const foldedTitleCache = new WeakMap<Song, string>();

/** Texto buscável da música, já sem acento/caixa (memoizado). */
export function songSearchText(song: Song): string {
  const cached = searchTextCache.get(song);
  if (cached !== undefined) return cached;
  const text = foldText(
    [
      song.title,
      song.alternateTitle ?? "",
      song.artist ?? "",
      ...song.composers,
      song.album ?? "",
      ...song.tags,
      ...song.categories,
      song.musicalKey ?? "",
      song.ccli ?? "",
      ...song.phrases.map((phrase) => phrase.text),
    ].join("\n"),
  );
  searchTextCache.set(song, text);
  return text;
}

/** Termos da busca já dobrados (sem acento/caixa), uma vez só. */
export function queryTerms(query: string): string[] {
  return foldText(query).split(" ").filter(Boolean);
}

/** Todos os termos casam com o texto buscável (memoizado)? */
export function songMatchesTerms(song: Song, terms: readonly string[]): boolean {
  if (terms.length === 0) return true;
  const haystack = songSearchText(song);
  return terms.every((term) => haystack.includes(term));
}

/** Busca instantânea tolerante a acentos; todos os termos precisam casar. */
export function songMatchesQuery(song: Song, query: string): boolean {
  return songMatchesTerms(song, queryTerms(query));
}

/**
 * Pré-aquece o índice de busca em fatias (o LouvorApp chama em
 * tempo ocioso): a primeira busca do operador não paga a montagem
 * do índice inteiro de uma vez. Devolve o próximo índice a aquecer.
 */
export function warmSongSearchIndex(
  songs: readonly Song[],
  start: number,
  count = 200,
): number {
  const end = Math.min(songs.length, Math.max(0, start) + Math.max(1, count));
  for (let index = Math.max(0, start); index < end; index += 1) {
    songSearchText(songs[index]);
  }
  return end;
}

function foldedTitle(song: Song): string {
  const cached = foldedTitleCache.get(song);
  if (cached !== undefined) return cached;
  const folded = foldText(song.title);
  foldedTitleCache.set(song, folded);
  return folded;
}

export type LibraryView =
  | "todas"
  | "favoritas"
  | "recentes"
  | "mais-utilizadas"
  | "arquivadas"
  | "lixeira";

export type LibrarySort =
  | "titulo"
  | "mais-utilizadas"
  | "ultima-utilizacao"
  | "atualizadas"
  | "criacao";

export interface LibraryFilters {
  query?: string;
  view?: LibraryView;
  category?: string;
  tag?: string;
  musicalKey?: string;
  language?: string;
  sort?: LibrarySort;
  /** Referência de "recentes" (testável); padrão: agora. */
  now?: Date;
}

function inView(song: Song, view: LibraryView, now: Date): boolean {
  switch (view) {
    case "lixeira":
      return isTrashed(song);
    case "arquivadas":
      return song.archived && !isTrashed(song);
    case "favoritas":
      return song.favorite && isActiveSong(song);
    case "recentes": {
      if (!isActiveSong(song) || !song.lastUsedAt) return false;
      const used = Date.parse(song.lastUsedAt);
      return (
        !Number.isNaN(used) &&
        now.getTime() - used <= RECENT_USE_DAYS * 86_400_000
      );
    }
    case "mais-utilizadas":
      return isActiveSong(song) && song.useCount > 0;
    default:
      return isActiveSong(song);
  }
}

// Um collator só (criar por comparação custava ~60 ms com 2.000
// músicas) e título dobrado memoizado como chave primária: a ordem
// continua alfabética sem acento/caixa, com o collator desempatando.
const titleCollator = new Intl.Collator("pt-BR", { sensitivity: "base" });
const byTitle = (a: Song, b: Song) => {
  const foldedA = foldedTitle(a);
  const foldedB = foldedTitle(b);
  if (foldedA < foldedB) return -1;
  if (foldedA > foldedB) return 1;
  return titleCollator.compare(a.title, b.title);
};

export function sortSongs(songs: Song[], sort: LibrarySort): Song[] {
  const sorted = [...songs];
  switch (sort) {
    case "mais-utilizadas":
      sorted.sort(
        (a, b) => b.useCount - a.useCount || byTitle(a, b),
      );
      break;
    case "ultima-utilizacao":
      sorted.sort(
        (a, b) =>
          (b.lastUsedAt ?? "").localeCompare(a.lastUsedAt ?? "") ||
          byTitle(a, b),
      );
      break;
    case "atualizadas":
      sorted.sort(
        (a, b) => b.updatedAt.localeCompare(a.updatedAt) || byTitle(a, b),
      );
      break;
    case "criacao":
      sorted.sort(
        (a, b) => b.createdAt.localeCompare(a.createdAt) || byTitle(a, b),
      );
      break;
    default:
      sorted.sort(byTitle);
  }
  return sorted;
}

/**
 * Filtros combináveis da biblioteca. A visão padrão ("todas") e as de
 * uso (favoritas/recentes/mais utilizadas) escondem arquivadas e
 * lixeira; arquivadas/lixeira têm visão própria. Sem ordenação
 * explícita, recentes/mais utilizadas já nascem ordenadas pelo uso.
 */
export function filterSongs(
  songs: readonly Song[],
  filters: LibraryFilters = {},
): Song[] {
  const view = filters.view ?? "todas";
  const now = filters.now ?? new Date();
  // Termos e facetas dobrados uma vez, não por música (Fase 18).
  const terms = queryTerms(filters.query ?? "");
  const wantedCategory = filters.category ? foldText(filters.category) : null;
  const wantedTag = filters.tag ? foldText(filters.tag) : null;
  const wantedKey = filters.musicalKey ? foldText(filters.musicalKey) : null;
  const wantedLanguage = filters.language ? foldText(filters.language) : null;
  const matches = (values: string[], wanted: string | null) =>
    wanted === null || values.some((value) => foldText(value) === wanted);
  const filtered = songs.filter(
    (song) =>
      inView(song, view, now) &&
      songMatchesTerms(song, terms) &&
      matches(song.categories, wantedCategory) &&
      matches(song.tags, wantedTag) &&
      matches(song.musicalKey ? [song.musicalKey] : [], wantedKey) &&
      matches([song.language], wantedLanguage),
  );
  const sort =
    filters.sort ??
    (view === "mais-utilizadas"
      ? "mais-utilizadas"
      : view === "recentes"
        ? "ultima-utilizacao"
        : "titulo");
  return sortSongs(filtered, sort);
}

export interface LibraryFacets {
  categories: string[];
  tags: string[];
  musicalKeys: string[];
  languages: string[];
}

/** Valores existentes para os selects de filtro (só músicas ativas). */
export function libraryFacets(songs: readonly Song[]): LibraryFacets {
  const collect = (values: string[]) =>
    [...new Set(values.filter(Boolean))].sort((a, b) =>
      a.localeCompare(b, "pt-BR", { sensitivity: "base" }),
    );
  const active = songs.filter(isActiveSong);
  return {
    categories: collect(active.flatMap((song) => song.categories)),
    tags: collect(active.flatMap((song) => song.tags)),
    musicalKeys: collect(
      active.map((song) => song.musicalKey ?? ""),
    ),
    languages: collect(active.map((song) => song.language)),
  };
}

/** Chave de duplicidade: título + intérprete, sem acento/caixa. */
export function duplicateKey(song: Pick<Song, "title" | "artist">): string {
  return `${foldText(song.title)}|${foldText(song.artist ?? "")}`;
}

/** Músicas importadas que já existem (mesmo título+intérprete ou mesmo id). */
export function findDuplicates(
  imported: readonly Song[],
  existing: readonly Song[],
): Song[] {
  const keys = new Set(existing.map(duplicateKey));
  const ids = new Set(existing.map((song) => song.id));
  return imported.filter(
    (song) => keys.has(duplicateKey(song)) || ids.has(song.id),
  );
}

/** "3:45" a partir de segundos; vazio quando não informado. */
export function formatDuration(durationSec?: number): string {
  if (!durationSec || durationSec <= 0) return "";
  const minutes = Math.floor(durationSec / 60);
  const seconds = durationSec % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

/** Interpreta "3:45", "225" (segundos) ou "3m45s"; inválido = undefined. */
export function parseDuration(raw: string): number | undefined {
  const text = raw.trim().toLowerCase();
  if (!text) return undefined;
  const colon = text.match(/^(\d+):([0-5]?\d)$/);
  if (colon) return Number(colon[1]) * 60 + Number(colon[2]);
  const minutes = text.match(/^(\d+)\s*m(?:in)?\s*(\d+)?\s*s?$/);
  if (minutes) return Number(minutes[1]) * 60 + Number(minutes[2] ?? 0);
  const seconds = text.match(/^(\d+)\s*s?$/);
  if (seconds) return Number(seconds[1]);
  return undefined;
}

/** Lista digitada separada por vírgula ("ceia, batismo") → itens limpos. */
export function parseCommaList(raw: string): string[] {
  const seen = new Set<string>();
  const list: string[] = [];
  for (const item of raw.split(",")) {
    const cleaned = item.trim();
    if (!cleaned || seen.has(cleaned.toLowerCase())) continue;
    seen.add(cleaned.toLowerCase());
    list.push(cleaned);
  }
  return list;
}
