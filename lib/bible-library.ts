import {
  BUILTIN_TRANSLATION_ID,
  BUILTIN_TRANSLATIONS,
  bookByCode,
  formatReference,
  parseReference,
  type BibleReference,
  type BibleTranslationInfo,
} from "./bible";
import { newId } from "./lyrics";
import type {
  BibleBookmark,
  BibleFavorite,
  BibleHistoryEntry,
  BibleList,
  BibleListItem,
  BibleNote,
  BibleSavedReference,
  BibleSettings,
  BibleTranslationMeta,
  BibleVerseOfDaySettings,
} from "./types";

/**
 * Dados pessoais da Bíblia (Fase 10 da evolução, decisão D19): lógica
 * pura de favoritos, histórico (projetadas/lidas), marcadores,
 * anotações, listas/planos de leitura, versículo do dia e seleção de
 * tradução. Mora em `Settings.bible` (backup/nuvem/abas), saneado na
 * leitura como temas/áudio: campo quebrado volta ao padrão daquele
 * campo, item inválido é descartado, nada derruba o culto.
 *
 * Migração sem perda: o histórico antigo (lista de rótulos em
 * `louvorpro.bible-history.v1`) vira entradas "projetada" na primeira
 * leitura sem `Settings.bible`; cliente/backup antigos sem o campo
 * preservam os dados atuais (sinal `bibleAbsent`, como temas/áudio).
 *
 * Referências cruzadas: não há fonte livre estruturada acessível neste
 * ambiente para embutir — recurso declarado como pendência (D19), sem
 * inventar dado. Anotações do usuário cobrem o uso manual.
 */

export const BIBLE_LIMITS = {
  favorites: 500,
  history: 200,
  bookmarks: 200,
  notes: 500,
  lists: 100,
  listItems: 500,
  importedTranslations: 20,
} as const;

export function defaultBibleSettings(): BibleSettings {
  return {
    translationId: BUILTIN_TRANSLATION_ID,
    projectionMode: "blocos",
    responsiveStart: "dirigente",
    favorites: [],
    history: [],
    bookmarks: [],
    notes: [],
    lists: [],
    verseOfDay: { enabled: false, mode: "fixa" },
    importedTranslations: [],
  };
}


/** Remove chaves undefined (comparação/backup limpos, sem ruído). */
function stripUndefined<T extends Record<string, unknown>>(value: T): T {
  for (const key of Object.keys(value)) {
    if (value[key] === undefined) delete value[key];
  }
  return value;
}

function cleanText(value: unknown, max: number): string | undefined {
  if (typeof value !== "string") return undefined;
  const cleaned = value.trim().slice(0, max);
  return cleaned || undefined;
}

function cleanInt(value: unknown, min: number, max: number): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
  const rounded = Math.round(value);
  return rounded >= min && rounded <= max ? rounded : undefined;
}

function cleanIso(value: unknown): string {
  return typeof value === "string" && value.length <= 40 && !Number.isNaN(Date.parse(value))
    ? value
    : new Date(0).toISOString();
}

/** Referência guardada saneada; sem rótulo legível, o item é descartado. */
function normalizeSavedReference(
  value: unknown,
): BibleSavedReference | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const reference = cleanText(raw.reference, 200);
  if (!reference) return null;
  const bookCode =
    typeof raw.bookCode === "string" && bookByCode(raw.bookCode)
      ? raw.bookCode
      : undefined;
  return stripUndefined({
    id: cleanText(raw.id, 120) ?? newId("biblia"),
    reference,
    bookCode,
    chapter: cleanInt(raw.chapter, 1, 200),
    verseStart: cleanInt(raw.verseStart, 1, 300),
    verseEnd: cleanInt(raw.verseEnd, 1, 300),
    chapterEnd: cleanInt(raw.chapterEnd, 1, 200),
    translationId: cleanText(raw.translationId, 80),
    createdAt: cleanIso(raw.createdAt),
  }) as BibleSavedReference;
}

function normalizeList<T extends BibleSavedReference>(
  value: unknown,
  max: number,
  extra: (raw: Record<string, unknown>, base: BibleSavedReference) => T | null,
): T[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const items: T[] = [];
  for (const entry of value) {
    const base = normalizeSavedReference(entry);
    if (!base || seen.has(base.id)) continue;
    const rawItem = extra(entry as Record<string, unknown>, base);
    const item = rawItem
      ? (stripUndefined(rawItem as unknown as Record<string, unknown>) as T)
      : null;
    if (!item) continue;
    seen.add(base.id);
    items.push(item);
    if (items.length >= max) break;
  }
  return items;
}

function normalizeImportedTranslations(value: unknown): BibleTranslationMeta[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const metas: BibleTranslationMeta[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== "object") continue;
    const raw = entry as Record<string, unknown>;
    const id = cleanText(raw.id, 80);
    const name = cleanText(raw.name, 120);
    const credit = cleanText(raw.credit, 300);
    if (!id || !name || !credit || id === BUILTIN_TRANSLATION_ID || seen.has(id)) {
      continue;
    }
    const bookCodes = Array.isArray(raw.bookCodes)
      ? [...new Set(raw.bookCodes.filter(
          (code): code is string =>
            typeof code === "string" && Boolean(bookByCode(code)),
        ))]
      : [];
    seen.add(id);
    metas.push(stripUndefined({
      id,
      name,
      language: cleanText(raw.language, 20),
      credit,
      license: cleanText(raw.license, 300),
      bookCodes,
      importedAt: cleanIso(raw.importedAt),
    }) as BibleTranslationMeta);
    if (metas.length >= BIBLE_LIMITS.importedTranslations) break;
  }
  return metas;
}

function normalizeVerseOfDay(value: unknown): BibleVerseOfDaySettings {
  const raw =
    value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  return stripUndefined({
    enabled: raw.enabled === true,
    mode: raw.mode === "lista" ? "lista" : "fixa",
    reference: cleanText(raw.reference, 200),
    listId: cleanText(raw.listId, 120),
  }) as BibleVerseOfDaySettings;
}

/**
 * `Settings.bible` saneado campo a campo. `legacyHistory` (rótulos do
 * histórico antigo) só entra quando ainda não há histórico novo —
 * migração da Fase 2 sem perda nem duplicação.
 */
export function normalizeBibleSettings(
  value: unknown,
  legacyHistory: string[] = [],
): BibleSettings {
  const defaults = defaultBibleSettings();
  const raw =
    value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const importedTranslations = normalizeImportedTranslations(
    raw.importedTranslations,
  );
  const knownIds = new Set([
    BUILTIN_TRANSLATION_ID,
    ...importedTranslations.map((meta) => meta.id),
  ]);
  const translationId =
    typeof raw.translationId === "string" && knownIds.has(raw.translationId)
      ? raw.translationId
      : defaults.translationId;
  const compareTranslationId =
    typeof raw.compareTranslationId === "string" &&
    knownIds.has(raw.compareTranslationId) &&
    raw.compareTranslationId !== translationId
      ? raw.compareTranslationId
      : undefined;

  let history = normalizeList<BibleHistoryEntry>(
    raw.history,
    BIBLE_LIMITS.history,
    (entry, base) => ({
      ...base,
      kind: entry.kind === "lida" ? "lida" : "projetada",
    }),
  );
  if (history.length === 0 && legacyHistory.length > 0) {
    history = legacyHistory
      .filter((label) => typeof label === "string" && label.trim())
      .slice(0, BIBLE_LIMITS.history)
      .map((label) => savedFromLabel(label.trim(), "projetada"));
  }

  const lists: BibleList[] = [];
  if (Array.isArray(raw.lists)) {
    const seen = new Set<string>();
    for (const entry of raw.lists) {
      if (!entry || typeof entry !== "object") continue;
      const item = entry as Record<string, unknown>;
      const id = cleanText(item.id, 120) ?? newId("lista-biblia");
      const name = cleanText(item.name, 120);
      if (!name || seen.has(id)) continue;
      seen.add(id);
      lists.push({
        id,
        name,
        kind: item.kind === "plano" ? "plano" : "lista",
        items: normalizeList<BibleListItem>(
          item.items,
          BIBLE_LIMITS.listItems,
          (rawItem, base) => ({
            ...base,
            note: cleanText(rawItem.note, 1000),
            day: cleanInt(rawItem.day, 1, 366),
            doneAt:
              typeof rawItem.doneAt === "string" &&
              !Number.isNaN(Date.parse(rawItem.doneAt))
                ? rawItem.doneAt
                : undefined,
          }),
        ),
        createdAt: cleanIso(item.createdAt),
        updatedAt: cleanIso(item.updatedAt),
      });
      if (lists.length >= BIBLE_LIMITS.lists) break;
    }
  }

  return stripUndefined({
    translationId,
    compareTranslationId,
    projectionMode:
      raw.projectionMode === "versiculo" || raw.projectionMode === "responsiva"
        ? raw.projectionMode
        : "blocos",
    responsiveStart:
      raw.responsiveStart === "congregacao" ? "congregacao" : "dirigente",
    favorites: normalizeList<BibleFavorite>(
      raw.favorites,
      BIBLE_LIMITS.favorites,
      (entry, base) => ({ ...base, note: cleanText(entry.note, 1000) }),
    ),
    history,
    bookmarks: normalizeList<BibleBookmark>(
      raw.bookmarks,
      BIBLE_LIMITS.bookmarks,
      (entry, base) => ({ ...base, label: cleanText(entry.label, 120) }),
    ),
    notes: normalizeList<BibleNote>(
      raw.notes,
      BIBLE_LIMITS.notes,
      (entry, base) => {
        const text = cleanText(entry.text, 4000);
        return text ? { ...base, text, updatedAt: cleanIso(entry.updatedAt) } : null;
      },
    ),
    lists,
    verseOfDay: normalizeVerseOfDay(raw.verseOfDay),
    importedTranslations,
  }) as BibleSettings;
}

/** Entrada guardada a partir de uma referência estruturada. */
export function savedFromReference(
  ref: BibleReference,
  translationId?: string,
  now: string = new Date().toISOString(),
): BibleSavedReference {
  return {
    id: newId("biblia"),
    reference: formatReference(ref),
    bookCode: ref.bookCode,
    chapter: ref.chapter,
    verseStart: ref.verseStart,
    verseEnd: ref.verseEnd,
    chapterEnd: ref.chapterEnd,
    translationId,
    createdAt: now,
  };
}

/** Entrada guardada a partir do rótulo (migração do histórico antigo). */
export function savedFromLabel(
  label: string,
  kind: BibleHistoryEntry["kind"],
  now: string = new Date(0).toISOString(),
): BibleHistoryEntry {
  const parsed = parseReference(label);
  const base = parsed.ok
    ? savedFromReference(parsed.reference, undefined, now)
    : {
        id: newId("biblia"),
        reference: label.slice(0, 200),
        createdAt: now,
      };
  return { ...base, kind };
}

/** Chave de identidade de uma referência (favorito/nota duplicados). */
export function referenceKey(input: {
  bookCode?: string;
  chapter?: number;
  verseStart?: number;
  verseEnd?: number;
  chapterEnd?: number;
  reference?: string;
}): string {
  if (input.bookCode && input.chapter) {
    return [
      input.bookCode,
      input.chapter,
      input.verseStart ?? "",
      input.verseEnd ?? "",
      input.chapterEnd ?? "",
    ].join(":");
  }
  return `rotulo:${(input.reference ?? "").trim().toLowerCase()}`;
}

export function isFavorite(
  settings: BibleSettings,
  ref: BibleReference,
): boolean {
  const key = referenceKey(ref);
  return settings.favorites.some((favorite) => referenceKey(favorite) === key);
}

/** Alterna favorito da referência; devolve o novo estado (sem mutar). */
export function toggleFavorite(
  settings: BibleSettings,
  ref: BibleReference,
  now: string = new Date().toISOString(),
): BibleSettings {
  const key = referenceKey(ref);
  const exists = settings.favorites.some(
    (favorite) => referenceKey(favorite) === key,
  );
  return {
    ...settings,
    favorites: exists
      ? settings.favorites.filter(
          (favorite) => referenceKey(favorite) !== key,
        )
      : [
          {
            ...savedFromReference(ref, settings.translationId, now),
          },
          ...settings.favorites,
        ].slice(0, BIBLE_LIMITS.favorites),
  };
}

export function removeFavorite(
  settings: BibleSettings,
  favoriteId: string,
): BibleSettings {
  return {
    ...settings,
    favorites: settings.favorites.filter((item) => item.id !== favoriteId),
  };
}

/**
 * Registra no histórico (projetada/lida): a mesma referência no mesmo
 * tipo sobe para o topo em vez de duplicar; teto com descarte do mais
 * antigo.
 */
export function addHistory(
  settings: BibleSettings,
  ref: BibleReference,
  kind: BibleHistoryEntry["kind"],
  now: string = new Date().toISOString(),
): BibleSettings {
  const entry: BibleHistoryEntry = {
    ...savedFromReference(ref, settings.translationId, now),
    kind,
  };
  const key = referenceKey(entry);
  return {
    ...settings,
    history: [
      entry,
      ...settings.history.filter(
        (item) => !(item.kind === kind && referenceKey(item) === key),
      ),
    ].slice(0, BIBLE_LIMITS.history),
  };
}

export function clearHistory(settings: BibleSettings): BibleSettings {
  return { ...settings, history: [] };
}

export function addBookmark(
  settings: BibleSettings,
  ref: BibleReference,
  label?: string,
  now: string = new Date().toISOString(),
): BibleSettings {
  const bookmark: BibleBookmark = {
    ...savedFromReference(ref, settings.translationId, now),
    label: label?.trim().slice(0, 120) || undefined,
  };
  return {
    ...settings,
    bookmarks: [bookmark, ...settings.bookmarks].slice(
      0,
      BIBLE_LIMITS.bookmarks,
    ),
  };
}

export function removeBookmark(
  settings: BibleSettings,
  bookmarkId: string,
): BibleSettings {
  return {
    ...settings,
    bookmarks: settings.bookmarks.filter((item) => item.id !== bookmarkId),
  };
}

/** Nota da passagem (uma por referência); texto vazio remove a nota. */
export function upsertNote(
  settings: BibleSettings,
  ref: BibleReference,
  text: string,
  now: string = new Date().toISOString(),
): BibleSettings {
  const key = referenceKey(ref);
  const cleaned = text.trim().slice(0, 4000);
  const others = settings.notes.filter(
    (note) => referenceKey(note) !== key,
  );
  if (!cleaned) return { ...settings, notes: others };
  const existing = settings.notes.find((note) => referenceKey(note) === key);
  const note: BibleNote = existing
    ? { ...existing, text: cleaned, updatedAt: now }
    : {
        ...savedFromReference(ref, settings.translationId, now),
        text: cleaned,
        updatedAt: now,
      };
  return {
    ...settings,
    notes: [note, ...others].slice(0, BIBLE_LIMITS.notes),
  };
}

export function noteForReference(
  settings: BibleSettings,
  ref: BibleReference,
): BibleNote | undefined {
  const key = referenceKey(ref);
  return settings.notes.find((note) => referenceKey(note) === key);
}

export function createBibleList(
  settings: BibleSettings,
  name: string,
  kind: BibleList["kind"],
  now: string = new Date().toISOString(),
): { settings: BibleSettings; list: BibleList } {
  const list: BibleList = {
    id: newId("lista-biblia"),
    name: name.trim().slice(0, 120) || (kind === "plano" ? "Plano de leitura" : "Lista"),
    kind,
    items: [],
    createdAt: now,
    updatedAt: now,
  };
  return {
    list,
    settings: {
      ...settings,
      lists: [list, ...settings.lists].slice(0, BIBLE_LIMITS.lists),
    },
  };
}

export function removeBibleList(
  settings: BibleSettings,
  listId: string,
): BibleSettings {
  return {
    ...settings,
    lists: settings.lists.filter((list) => list.id !== listId),
    verseOfDay:
      settings.verseOfDay.listId === listId
        ? { ...settings.verseOfDay, listId: undefined }
        : settings.verseOfDay,
  };
}

function mapList(
  settings: BibleSettings,
  listId: string,
  now: string,
  change: (list: BibleList) => BibleList,
): BibleSettings {
  return {
    ...settings,
    lists: settings.lists.map((list) =>
      list.id === listId ? { ...change(list), updatedAt: now } : list,
    ),
  };
}

export function addToBibleList(
  settings: BibleSettings,
  listId: string,
  ref: BibleReference,
  now: string = new Date().toISOString(),
): BibleSettings {
  return mapList(settings, listId, now, (list) => {
    const item: BibleListItem = {
      ...savedFromReference(ref, settings.translationId, now),
      day:
        list.kind === "plano"
          ? Math.max(0, ...list.items.map((entry) => entry.day ?? 0)) + 1
          : undefined,
    };
    return {
      ...list,
      items: [...list.items, item].slice(0, BIBLE_LIMITS.listItems),
    };
  });
}

export function removeFromBibleList(
  settings: BibleSettings,
  listId: string,
  itemId: string,
  now: string = new Date().toISOString(),
): BibleSettings {
  return mapList(settings, listId, now, (list) => ({
    ...list,
    items: list.items.filter((item) => item.id !== itemId),
  }));
}

/** Plano de leitura: marca/desmarca item como lido. */
export function togglePlanItemDone(
  settings: BibleSettings,
  listId: string,
  itemId: string,
  now: string = new Date().toISOString(),
): BibleSettings {
  return mapList(settings, listId, now, (list) => ({
    ...list,
    items: list.items.map((item) =>
      item.id === itemId
        ? { ...item, doneAt: item.doneAt ? undefined : now }
        : item,
    ),
  }));
}

/** Progresso de um plano de leitura (lidos/total). */
export function planProgress(list: BibleList): { done: number; total: number } {
  return {
    done: list.items.filter((item) => item.doneAt).length,
    total: list.items.length,
  };
}

/** Traduções disponíveis para seleção (embutida + importadas cadastradas). */
export function availableTranslations(
  settings: BibleSettings,
): BibleTranslationInfo[] {
  return [
    ...BUILTIN_TRANSLATIONS,
    ...settings.importedTranslations.map((meta) => ({
      id: meta.id,
      name: meta.name,
      language: meta.language ?? "pt-BR",
      credit: meta.credit,
      license: meta.license ?? "Licença informada por quem importou",
      source: "importada" as const,
      bookCodes: meta.bookCodes,
    })),
  ];
}

export function translationInfo(
  settings: BibleSettings,
  translationId: string,
): BibleTranslationInfo {
  return (
    availableTranslations(settings).find((info) => info.id === translationId) ??
    BUILTIN_TRANSLATIONS[0]
  );
}

/**
 * Referência do versículo do dia: fixa escolhida ou giro pela lista
 * conforme o dia do ano (mesma referência o dia inteiro, troca à
 * meia-noite local). Sem configuração válida, null (logo sem versículo).
 */
export function verseOfDayReference(
  settings: BibleSettings,
  date: Date = new Date(),
): string | null {
  const config = settings.verseOfDay;
  if (!config.enabled) return null;
  if (config.mode === "fixa") {
    return config.reference?.trim() ? config.reference.trim() : null;
  }
  const list = settings.lists.find((item) => item.id === config.listId);
  if (!list || list.items.length === 0) return null;
  const start = new Date(date.getFullYear(), 0, 0);
  const dayOfYear = Math.floor(
    (date.getTime() - start.getTime()) / 86_400_000,
  );
  return list.items[dayOfYear % list.items.length].reference;
}
