"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  BUILTIN_TRANSLATION_ID,
  BIBLE_BOOKS,
  loadBook,
  fetchChapter,
  fetchPassage,
  fetchPassages,
  formatReference,
  importedBookProvider,
  paginatePassage,
  parseImportedTranslation,
  parseReference,
  parseReferences,
  searchBibleByKeyword,
  type BiblePassage,
  type BibleReference,
  type BiblePageMode,
  type BibleReader,
  type BookData,
  type BookProvider,
  type KeywordSearchResult,
  type PassageSource,
} from "@/lib/bible";
import {
  addHistory,
  BIBLE_LIMITS,
  translationInfo,
  verseOfDayReference,
} from "@/lib/bible-library";
import {
  loadImportedBibleTexts,
  getStorageContext,
  removeImportedBibleText,
  saveImportedBibleText,
  isActiveStorageKey,
  STORAGE_KEYS,
  type ImportedBibleTexts,
} from "@/lib/repository";
import type { BibleSettings, VerseOfDayProjection } from "@/lib/types";
import { storageContextId } from "@/lib/namespace";

/**
 * Estado da Bíblia no operador (Fase 2; profissional na Fase 10):
 * trecho encontrado (referência, lista, capítulo ou palavra-chave),
 * tela atual, projeção, comparação de traduções, capítulo navegável,
 * versículo do dia e os dados pessoais em `Settings.bible`
 * (favoritos/histórico/listas via lib/bible-library.ts).
 *
 * A tradução selecionada manda na leitura/projeção; a de comparação só
 * aparece na prévia. Texto importado fica no IndexedDB do contexto local.
 * Se não estiver disponível neste computador, avisa e mantém a projeção
 * atual; não troca para outra versão sem escolha explícita do operador.
 */
const EMPTY_IMPORTED_TEXTS: ImportedBibleTexts = {};

export function useBible(
  settings: BibleSettings,
  onSettingsChange: (
    update: (current: BibleSettings) => BibleSettings,
  ) => void,
  contextId: string = storageContextId(getStorageContext()),
) {
  const [draft, setDraft] = useState<{ contextId: string; value: BiblePassage | null }>({ contextId, value: null });
  const passage = draft.contextId === contextId ? draft.value : null;
  const setPassage = useCallback((value: BiblePassage | null) => setDraft({ contextId, value }), [contextId]);
  const [comparePassage, setComparePassage] = useState<BiblePassage | null>(
    null,
  );
  const [chapterPassage, setChapterPassage] = useState<BiblePassage | null>(
    null,
  );
  const [page, setPage] = useState(0);
  // Reading/searching is a draft; only explicit project commands replace
  // the content published to the outputs. Keep live mode/page separate.
  const [projectionState, setProjectionState] = useState<{
    passage: BiblePassage; page: number; mode: BiblePageMode; reader: BibleReader; contextId: string;
  } | null>(null);
  const currentProjection = projectionState?.contextId === contextId ? projectionState : null;
  const projecting = currentProjection !== null;
  const projectionRequest = useRef(0);
  const draftRequest = useRef(0);
  const compareRequest = useRef(0);
  const chapterRequest = useRef(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [importedState, setImportedState] = useState<{ contextId: string; texts: ImportedBibleTexts; ready: boolean }>({ contextId, texts: {}, ready: false });
  const importedTexts = importedState.contextId === contextId ? importedState.texts : EMPTY_IMPORTED_TEXTS;
  const importedReady = importedState.contextId === contextId && importedState.ready;
  const [keywordResults, setKeywordResults] = useState<KeywordSearchResult[]>(
    [],
  );
  const [keywordQuery, setKeywordQuery] = useState("");
  const [keywordSearching, setKeywordSearching] = useState(false);
  const [keywordProgress, setKeywordProgress] = useState<{
    booksDone: number;
    booksTotal: number;
  } | null>(null);
  const [keywordTruncated, setKeywordTruncated] = useState(false);
  const [keywordFailedBooks, setKeywordFailedBooks] = useState(0);
  const [nextVerse, setNextVerse] = useState<{
    label: string;
    text: string;
  } | null>(null);
  const [verseOfDay, setVerseOfDay] = useState<VerseOfDayProjection | null>(
    null,
  );
  const inputRef = useRef<HTMLInputElement>(null);
  const keywordAbortRef = useRef<AbortController | null>(null);
  const settingsRef = useRef(settings);
  useLayoutEffect(() => {
    settingsRef.current = settings;
  }, [settings]);
  const lastContext = useRef(contextId);
  useLayoutEffect(() => {
    if (lastContext.current === contextId) return;
    lastContext.current = contextId;
    ++projectionRequest.current; ++draftRequest.current; ++compareRequest.current; ++chapterRequest.current;
    keywordAbortRef.current?.abort();
    // Reset ephemeral Bible state before the new account paints; durable text stays scoped.
    setProjectionState(null);
    setComparePassage(null); setChapterPassage(null); setKeywordResults([]); setNotice(null); setPage(0);
  }, [contextId]);

  // Load the account-scoped durable store. Guard delayed reads and
  // react to another tab importing/removing a version (small ping only).
  useEffect(() => {
    let cancelled = false;
    const context = getStorageContext();
    const reload = async () => {
      const texts = await loadImportedBibleTexts(context);
      if (!cancelled && storageContextId(getStorageContext()) === storageContextId(context)) {
        setImportedState({ contextId, texts, ready: true });
      }
    };
    void reload();
    const onStorage = (event: StorageEvent) => {
      if (isActiveStorageKey(event.key, STORAGE_KEYS.bibleTranslationsPing) ||
          isActiveStorageKey(event.key, STORAGE_KEYS.bibleTranslationsV2)) void reload();
    };
    window.addEventListener("storage", onStorage);
    return () => { cancelled = true; window.removeEventListener("storage", onStorage); };
  }, [contextId]);

  const updateSettings = useCallback(
    (update: (current: BibleSettings) => BibleSettings) => {
      onSettingsChange(update);
    },
    [onSettingsChange],
  );

  /** Never substitute a different version silently; missing local text is an explicit error. */
  const resolveSource = useCallback(
    (translationId: string): PassageSource & { missingText: boolean } => {
      const info = translationInfo(settingsRef.current, translationId);
      if (info.id !== translationId) return { provider: async () => { throw new Error("Versão ausente"); }, translationId, missingText: true };
      if (info.source === "embutida") {
        return {
          translationId: info.id,
          translationName: info.name,
          translationCredit: info.credit,
          missingText: false,
        };
      }
      const books = importedTexts[info.id];
      if (!books || Object.keys(books).length === 0) {
        return {
          provider: async () => { throw new Error("Texto ausente"); },
          translationId: info.id,
          translationName: info.name,
          translationCredit: info.credit,
          missingText: true,
        };
      }
      const provider: BookProvider = importedBookProvider(books);
      return {
        provider,
        translationId: info.id,
        translationName: info.name,
        translationCredit: info.credit,
        missingText: false,
      };
    },
    [importedTexts],
  );

  const missingNotice = useCallback((translationId: string) => {
    const info = translationInfo(settingsRef.current, translationId);
    return `A tradução "${info.id === translationId ? info.name : translationId}" não tem texto disponível neste computador. Importe o arquivo novamente ou selecione a Bíblia Livre.`;
  }, []);

  const pages = useMemo(
    () =>
      passage
        ? paginatePassage(
            passage.verses,
            settings.projectionMode,
            settings.responsiveStart,
          )
        : [],
    [passage, settings.projectionMode, settings.responsiveStart],
  );
  const safePage = Math.min(page, Math.max(0, pages.length - 1));

  const recordHistory = useCallback(
    (references: BibleReference[], kind: "projetada" | "lida", translationId = settingsRef.current.translationId) => {
      updateSettings((current) => ({ ...current, history: references.reduce((acc, ref) => addHistory(acc, ref, kind), { ...current, translationId }).history }));
    },
    [updateSettings],
  );

  const loadCompare = useCallback(
    async (references: BibleReference[]) => {
      const generation = ++compareRequest.current;
      const context = storageContextId(getStorageContext());
      const compareId = settingsRef.current.compareTranslationId;
      if (!compareId) {
        setComparePassage(null);
        return;
      }
      const source = resolveSource(compareId);
      if (source.missingText) {
        setComparePassage(null);
        setNotice(missingNotice(compareId));
        return;
      }
      const result = await fetchPassages(references, source);
      if (generation === compareRequest.current && context === storageContextId(getStorageContext()) && compareId === settingsRef.current.compareTranslationId) {
        setComparePassage(result.ok ? result.passage : null);
      }
    },
    [missingNotice, resolveSource],
  );

  /** Abre referências estruturadas na prévia (sem projetar ainda). */
  const openReferences = useCallback(
    async (
      references: BibleReference[],
      options: { recordRead?: boolean } = {},
    ): Promise<string | null> => {
      const generation = ++draftRequest.current;
      const context = storageContextId(getStorageContext());
      const translation = settingsRef.current.translationId;
      const source = resolveSource(translation);
      if (source.missingText) return missingNotice(translation);
      const result = await fetchPassages(references, source);
      if (!result.ok) return result.error;
      if (generation !== draftRequest.current || context !== storageContextId(getStorageContext()) || translation !== settingsRef.current.translationId) return "A seleção mudou; abra o trecho novamente.";
      setPassage(result.passage);
      setPage(0);
      setNotice(
        source.missingText
          ? missingNotice(settingsRef.current.translationId)
          : null,
      );
      if (options.recordRead !== false) recordHistory(references, "lida");
      void loadCompare(references);
      return null;
    },
    [loadCompare, missingNotice, recordHistory, resolveSource, setPassage],
  );

  /** Busca a referência digitada (aceita lista); devolve o erro, se houver. */
  const search = useCallback(
    async (input: string): Promise<string | null> => {
      const parsed = parseReferences(input);
      if (!parsed.ok) return parsed.error;
      return openReferences(parsed.references);
    },
    [openReferences],
  );

  /** Capítulo navegável para leitura no operador (não mexe no telão). */
  const openChapter = useCallback(
    async (bookCode: string, chapter: number): Promise<string | null> => {
      const generation = ++chapterRequest.current;
      const context = storageContextId(getStorageContext());
      const translation = settingsRef.current.translationId;
      const source = resolveSource(translation);
      if (source.missingText) return missingNotice(translation);
      const result = await fetchChapter(bookCode, chapter, source);
      if (generation !== chapterRequest.current || context !== storageContextId(getStorageContext()) || translation !== settingsRef.current.translationId) return "A seleção mudou; abra o capítulo novamente.";
      if (!result.ok) return result.error;
      setChapterPassage(result.passage);
      if (source.missingText) {
        setNotice(missingNotice(settingsRef.current.translationId));
      }
      recordHistory([result.passage.reference], "lida");
      return null;
    },
    [missingNotice, recordHistory, resolveSource],
  );

  /** Busca por palavra-chave progressiva, com progresso e cancelamento. */
  const searchKeyword = useCallback(
    async (query: string): Promise<string | null> => {
      const trimmed = query.trim();
      if (trimmed.length < 2) {
        return "Digite pelo menos 2 letras para buscar por palavra-chave.";
      }
      const context = storageContextId(getStorageContext());
      const translation = settingsRef.current.translationId;
      const source = resolveSource(translation);
      if (source.missingText) return missingNotice(translation);
      keywordAbortRef.current?.abort();
      const controller = new AbortController();
      keywordAbortRef.current = controller;
      setKeywordSearching(true);
      setKeywordQuery(trimmed);
      setKeywordResults([]);
      setKeywordTruncated(false);
      setKeywordFailedBooks(0);
      setKeywordProgress(null);
      try {
        const outcome = await searchBibleByKeyword(trimmed, {
          provider: source.provider,
          bookCodes: translationInfo(settingsRef.current, settingsRef.current.translationId).bookCodes,
          signal: controller.signal,
          onProgress: (progress) => {
            if (controller.signal.aborted || keywordAbortRef.current !== controller || context !== storageContextId(getStorageContext()) || translation !== settingsRef.current.translationId) return;
            setKeywordProgress({
              booksDone: progress.booksDone,
              booksTotal: progress.booksTotal,
            });
            setKeywordResults(progress.results);
          },
        });
        if (controller.signal.aborted || keywordAbortRef.current !== controller || context !== storageContextId(getStorageContext()) || translation !== settingsRef.current.translationId) return null;
        setKeywordResults(outcome.results);
        setKeywordTruncated(outcome.truncated);
        setKeywordFailedBooks(outcome.failedBooks.length);
        if (source.missingText) {
          setNotice(missingNotice(settingsRef.current.translationId));
        }
        return null;
      } finally {
        if (keywordAbortRef.current === controller) {
          keywordAbortRef.current = null;
          setKeywordSearching(false);
          setKeywordProgress(null);
        }
      }
    },
    [missingNotice, resolveSource],
  );

  const cancelKeywordSearch = useCallback(() => {
    keywordAbortRef.current?.abort();
  }, []);

  const publishPassage = useCallback((value: BiblePassage, startPage = 0) => {
    setProjectionState({ contextId, passage: value, page: startPage,
      mode: settingsRef.current.projectionMode, reader: settingsRef.current.responsiveStart });
    recordHistory(value.references, "projetada", value.translationId);
  }, [contextId, recordHistory]);

  const project = useCallback(() => {
    ++projectionRequest.current;
    if (passage && passage.translationId === settingsRef.current.translationId) publishPassage(passage, safePage);
  }, [passage, safePage, publishPassage]);

  /** Direct project only after a successful read; never sends a stale draft. */
  const projectReference = useCallback(async (input: string): Promise<string | null> => {
    const parsed = parseReferences(input);
    if (!parsed.ok) return parsed.error;
    const generation = ++projectionRequest.current;
    const draftGeneration = ++draftRequest.current;
    const context = storageContextId(getStorageContext());
    const translation = settingsRef.current.translationId;
    const source = resolveSource(translation);
    if (source.missingText) return missingNotice(translation);
    const result = await fetchPassages(parsed.references, source);
    if (!result.ok) return result.error;
    if (generation !== projectionRequest.current || context !== storageContextId(getStorageContext()) || translation !== settingsRef.current.translationId) return "A seleção mudou; escolha o texto novamente.";
    if (draftGeneration === draftRequest.current) {
      setPassage(result.passage);
      setPage(0);
      setNotice(null);
      void loadCompare(parsed.references);
    }
    recordHistory(parsed.references, "lida");
    publishPassage(result.passage);
    return null;
  }, [loadCompare, missingNotice, publishPassage, recordHistory, resolveSource, setPassage]);

  const browseShift = useCallback(async (value: BiblePassage, delta: number) => {
    if (value.references.length !== 1) return { ok: false as const, error: "Navegue pelas telas do trecho." };
    const ref = value.reference;
    if (ref.chapterEnd !== undefined) return { ok: false as const, error: "Trecho entre capítulos: navegue pelas telas do trecho." };
    const source = resolveSource(value.translationId);
    if (source.missingText) return { ok: false as const, error: missingNotice(value.translationId) };
    if (ref.verseStart === undefined) {
      const chapter = ref.chapter + delta;
      if (chapter < 1) return { ok: false as const, error: "Já está no primeiro capítulo do livro." };
      return fetchChapter(ref.bookCode, chapter, source);
    }
    const start = ref.verseStart + delta;
    const size = value.verses.length;
    if (start < 1) return { ok: false as const, error: "Já está no primeiro versículo do capítulo." };
    if (start + size - 1 > value.chapterVerseCount) return { ok: false as const, error: "Já está no último versículo do capítulo." };
    return fetchPassage({ ...ref, verseStart: start, verseEnd: size > 1 ? start + size - 1 : undefined }, source);
  }, [missingNotice, resolveSource]);

  /** Buttons in the Bible browser advance only the draft, never the outputs. */
  const shiftVerse = useCallback(async (delta: number): Promise<string | null> => {
    if (!passage) return null;
    const generation = ++draftRequest.current;
    const context = storageContextId(getStorageContext());
    const result = await browseShift(passage, delta);
    if (!result.ok) return result.error;
    if (generation !== draftRequest.current || context !== storageContextId(getStorageContext()) || passage.translationId !== settingsRef.current.translationId) return "A seleção mudou; abra o trecho novamente.";
    setPassage(result.passage);
    setPage(0);
    void loadCompare(result.passage.references);
    return null;
  }, [passage, browseShift, loadCompare, setPassage]);

  const projectedPassage = currentProjection?.passage ?? null;
  const projectedMode = currentProjection?.mode;
  const projectedReader = currentProjection?.reader;
  const projectedPages = useMemo(() => projectedPassage && projectedMode && projectedReader
    ? paginatePassage(projectedPassage.verses, projectedMode, projectedReader)
    : [], [projectedPassage, projectedMode, projectedReader]);
  const projectedPage = currentProjection?.page ?? 0;
  const setProjectedPage = useCallback((next: number) => {
    ++projectionRequest.current;
    setProjectionState((state) => state ? { ...state, page: Math.max(0, Math.min(next, paginatePassage(state.passage.verses, state.mode, state.reader).length - 1)) } : null);
  }, []);
  const shiftProjected = useCallback(async (delta: number) => {
    if (!currentProjection) return;
    const generation = ++projectionRequest.current;
    const context = storageContextId(getStorageContext());
    const result = await browseShift(currentProjection.passage, delta);
    if (generation !== projectionRequest.current || context !== storageContextId(getStorageContext())) return;
    if (!result.ok) { setNotice(result.error); return; }
    // Late requests cannot replace a newer explicit projection.
    setProjectionState((current) => current === currentProjection
      ? { ...current, passage: result.passage, page: 0 } : current);
    recordHistory(result.passage.references, "projetada", result.passage.translationId);
  }, [currentProjection, browseShift, recordHistory]);

  /** Global Next/Previous controls operate on the projected passage. */
  const next = useCallback(() => {
    if (projectedPage + 1 < projectedPages.length) setProjectedPage(projectedPage + 1);
    else void shiftProjected(1);
  }, [projectedPage, projectedPages.length, setProjectedPage, shiftProjected]);
  const prev = useCallback(() => {
    if (projectedPage > 0) setProjectedPage(projectedPage - 1);
    else void shiftProjected(-1);
  }, [projectedPage, setProjectedPage, shiftProjected]);
  const stopProjecting = useCallback(() => { ++projectionRequest.current; setProjectionState(null); }, []);

  // Próximo versículo depois do trecho (retorno do palco: atual/próximo).
  useEffect(() => {
    let cancelled = false;
    const compute = async () => {
      if (
        !passage ||
        passage.references.length !== 1 ||
        passage.reference.verseStart === undefined ||
        passage.reference.chapterEnd !== undefined
      ) {
        if (!cancelled) setNextVerse(null);
        return;
      }
      const ref = passage.reference;
      const end = ref.verseEnd ?? ref.verseStart ?? 1;
      if (end >= passage.chapterVerseCount) {
        if (!cancelled) setNextVerse(null);
        return;
      }
      const nextRef: BibleReference = {
        ...ref,
        verseStart: end + 1,
        verseEnd: undefined,
      };
      const source = resolveSource(passage.translationId);
      const result = await fetchPassage(nextRef, source);
      if (cancelled) return;
      setNextVerse(
        result.ok
          ? {
              label: formatReference(nextRef),
              text: result.passage.verses.map((verse) => verse.text).join(" "),
            }
          : null,
      );
    };
    void compute();
    return () => {
      cancelled = true;
    };
  }, [passage, resolveSource]);

  /** Atual/próximo para o retorno: próxima tela ou próximo versículo. */
  const nextPreview = useMemo(() => {
    if (!passage) return null;
    if (safePage + 1 < pages.length) {
      const verses = pages[safePage + 1];
      return {
        label: verses[0]?.referenceLabel ?? passage.label,
        text: verses.map((verse) => verse.text).join(" "),
      };
    }
    return nextVerse;
  }, [nextVerse, pages, passage, safePage]);

  const [projectedNextVerse, setProjectedNextVerse] = useState<{ passage: BiblePassage; label: string; text: string } | null>(null);
  useEffect(() => {
    let cancelled = false;
    const compute = async () => {
      const current = projectedPassage;
      if (!current || current.references.length !== 1 || current.reference.verseStart === undefined || current.reference.chapterEnd !== undefined) {
        if (!cancelled) setProjectedNextVerse(null);
        return;
      }
      const end = current.reference.verseEnd ?? current.reference.verseStart;
      if (end >= current.chapterVerseCount) { if (!cancelled) setProjectedNextVerse(null); return; }
      const ref = { ...current.reference, verseStart: end + 1, verseEnd: undefined };
      const result = await fetchPassage(ref, resolveSource(current.translationId));
      if (!cancelled) setProjectedNextVerse(result.ok ? { passage: current, label: result.passage.label, text: result.passage.verses.map((verse) => verse.text).join(" ") } : null);
    };
    void compute();
    return () => { cancelled = true; };
  }, [projectedPassage, resolveSource]);
  const projectedNextPreview = useMemo(() => {
    const verses = projectedPages[projectedPage + 1];
    return verses ? { label: verses[0]?.referenceLabel ?? projectedPassage!.label, text: verses.map((v) => v.text).join(" ") } : projectedNextVerse?.passage === projectedPassage ? projectedNextVerse : null;
  }, [projectedPages, projectedPage, projectedPassage, projectedNextVerse]);

  // Changing the selected version only refreshes the draft. Keep the
  // live projection unchanged until an explicit project command.
  useEffect(() => {
    if (!passage || passage.translationId === settings.translationId || !importedReady) return;
    let cancelled = false;
    const generation = ++draftRequest.current;
    const load = async () => {
      const source = resolveSource(settings.translationId);
      if (source.missingText) { if (!cancelled) { setPassage(null); setNotice(missingNotice(settings.translationId)); } return; }
      const result = await fetchPassages(passage.references, source);
      if (cancelled || generation !== draftRequest.current) return;
      if (!result.ok) { setPassage(null); setNotice(result.error); return; }
      setPassage(result.passage); setPage(0); setNotice(null);
      void loadCompare(result.passage.references);
    };
    void load();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refresh only on translation/availability changes, not while browsing
  }, [settings.translationId, importedReady, importedTexts]);

  /** Books/chapters/verse numbers from the actual selected version. */
  const bookCodes = translationInfo(settings, settings.translationId).bookCodes ?? BIBLE_BOOKS.map((book) => book.code);
  const getBook = useCallback(async (code: string): Promise<BookData | null> => {
    const source = resolveSource(settingsRef.current.translationId);
    if (source.missingText) return null;
    try { return await (source.provider ?? loadBook)(code); } catch { return null; }
  }, [resolveSource]);

  // Comparação ligada/trocada recarrega a prévia comparada.
  useEffect(() => {
    if (passage) void loadCompare(passage.references);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só na troca da comparação
  }, [settings.compareTranslationId]);

  // Versículo do dia para a tela de espera/logo.
  const verseOfDayRef = verseOfDayReference(settings);
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (!verseOfDayRef) {
        if (!cancelled) setVerseOfDay(null);
        return;
      }
      const parsed = parseReference(verseOfDayRef);
      if (!parsed.ok) {
        if (!cancelled) setVerseOfDay(null);
        return;
      }
      const source = resolveSource(settingsRef.current.translationId);
      const result = await fetchPassage(parsed.reference, source);
      if (cancelled) return;
      if (!result.ok) {
        setVerseOfDay(null);
        return;
      }
      const verses = result.passage.verses.slice(0, 3);
      setVerseOfDay({
        label: result.passage.label,
        version: result.passage.translationName,
        credit: result.passage.translationCredit,
        text: verses.map((verse) => verse.text).join(" "),
      });
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [resolveSource, settings.translationId, verseOfDayRef]);

  /** Import one version atomically, commit metadata only after durable text. */
  const importTranslation = useCallback(async (fileText: string): Promise<{ error: string | null; warnings: string[]; savedText: boolean }> => {
    const parsed = parseImportedTranslation(fileText);
    if (!parsed.ok) return { error: parsed.error, warnings: [], savedText: false };
    const { info, books } = parsed.translation;
    const context = getStorageContext();
    const actual = await loadImportedBibleTexts(context);
    const registered = settingsRef.current.importedTranslations;
    if (Object.hasOwn(actual, info.id)) return { error: "Já existe uma tradução com este nome neste computador. Para importar outra edição, altere o nome do arquivo JSON; o texto anterior foi preservado.", warnings: [], savedText: false };
    if (registered.some((m) => m.id === info.id && (m.name !== info.name || m.credit !== info.credit))) return { error: "Este nome já está registrado para outra edição. Use um nome distinto no arquivo JSON.", warnings: [], savedText: false };
    if (!registered.some((m) => m.id === info.id) && registered.length >= BIBLE_LIMITS.importedTranslations) return { error: `Limite de ${BIBLE_LIMITS.importedTranslations} traduções. Remova uma tradução antes de importar outra.`, warnings: [], savedText: false };
    const result = await saveImportedBibleText(info.id, books, context);
    if (!result.ok) return { error: result.error, warnings: [], savedText: false };
    if (storageContextId(getStorageContext()) !== storageContextId(context)) return { error: "Conta alterada durante a importação. O arquivo foi guardado no contexto original; volte a ele para conferir.", warnings: [], savedText: false };
    const texts = await loadImportedBibleTexts(context);
    if (storageContextId(getStorageContext()) !== storageContextId(context)) return { error: "Conta alterada durante a importação. Volte ao contexto original para conferir o texto guardado.", warnings: [], savedText: false };
    setImportedState({ contextId, texts, ready: true });
    updateSettings((current) => ({ ...current, translationId: info.id,
      compareTranslationId: current.compareTranslationId === info.id ? undefined : current.compareTranslationId,
      importedTranslations: [{ id: info.id, name: info.name, language: info.language, credit: info.credit, license: info.license,
        bookCodes: info.bookCodes ?? Object.keys(books), importedAt: new Date().toISOString() },
      ...current.importedTranslations.filter((meta) => meta.id !== info.id)],
    }));
    return { error: null, warnings: parsed.warnings, savedText: true };
  }, [contextId, updateSettings]);

  const removeTranslation = useCallback(async (translationId: string): Promise<string | null> => {
    const context = getStorageContext();
    const result = await removeImportedBibleText(translationId, context);
    if (!result.ok) return result.error;
    if (storageContextId(getStorageContext()) !== storageContextId(context)) return "Conta alterada durante a remoção; confira no contexto original.";
    const texts = await loadImportedBibleTexts(context);
    if (storageContextId(getStorageContext()) !== storageContextId(context)) return "Conta alterada durante a remoção; confira no contexto original.";
    setImportedState({ contextId, texts, ready: true });
    updateSettings((current) => ({ ...current,
      translationId: current.translationId === translationId ? BUILTIN_TRANSLATION_ID : current.translationId,
      compareTranslationId: current.compareTranslationId === translationId ? undefined : current.compareTranslationId,
      importedTranslations: current.importedTranslations.filter((meta) => meta.id !== translationId),
    }));
    return null;
  }, [contextId, updateSettings]);

  const hasImportedText = useCallback((translationId: string) => Boolean(importedTexts[translationId] && Object.keys(importedTexts[translationId]).length), [importedTexts]);

  return {
    settings,
    updateSettings,
    passage,
    comparePassage,
    chapterPassage,
    pages,
    page: safePage,
    setPage,
    projecting,
    projectedPassage,
    projectedPages,
    projectedPage,
    projectedMode,
    projectedNextPreview,
    setProjectedPage,
    stopProjecting,
    notice,
    setNotice,
    inputRef,
    search,
    openReferences,
    openChapter,
    project,
    projectReference,
    shiftVerse,
    next,
    prev,
    nextPreview,
    verseOfDay,
    keywordResults,
    keywordQuery,
    keywordSearching,
    keywordProgress,
    keywordTruncated,
    keywordFailedBooks,
    searchKeyword,
    cancelKeywordSearch,
    importTranslation,
    removeTranslation,
    hasImportedText,
    importedReady,
    bookCodes,
    getBook,
  };
}

export type UseBible = ReturnType<typeof useBible>;
