"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BUILTIN_TRANSLATION_ID,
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
  type BookProvider,
  type KeywordSearchResult,
  type PassageSource,
} from "@/lib/bible";
import {
  addHistory,
  translationInfo,
  verseOfDayReference,
} from "@/lib/bible-library";
import {
  loadImportedBibleTexts,
  removeImportedBibleText,
  saveImportedBibleText,
  isActiveStorageKey,
  STORAGE_KEYS,
  type ImportedBibleTexts,
} from "@/lib/repository";
import type { BibleSettings, VerseOfDayProjection } from "@/lib/types";

/**
 * Estado da Bíblia no operador (Fase 2; profissional na Fase 10):
 * trecho encontrado (referência, lista, capítulo ou palavra-chave),
 * tela atual, projeção, comparação de traduções, capítulo navegável,
 * versículo do dia e os dados pessoais em `Settings.bible`
 * (favoritos/histórico/listas via lib/bible-library.ts).
 *
 * A tradução selecionada manda na leitura/projeção; a de comparação só
 * aparece na prévia. Texto de tradução importada vive neste navegador:
 * se a seleção aponta para uma importada sem texto aqui (backup/nuvem
 * de outro computador), cai para a Bíblia Livre com aviso — nunca
 * projeta texto inventado nem trava o culto.
 */
export function useBible(
  settings: BibleSettings,
  onSettingsChange: (
    update: (current: BibleSettings) => BibleSettings,
  ) => void,
) {
  const [passage, setPassage] = useState<BiblePassage | null>(null);
  const [comparePassage, setComparePassage] = useState<BiblePassage | null>(
    null,
  );
  const [chapterPassage, setChapterPassage] = useState<BiblePassage | null>(
    null,
  );
  const [page, setPage] = useState(0);
  const [projecting, setProjecting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [importedTexts, setImportedTexts] = useState<ImportedBibleTexts>(
    () => loadImportedBibleTexts(),
  );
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
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  // Outra aba importou/removeu tradução: relê o texto local.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (isActiveStorageKey(event.key, STORAGE_KEYS.bibleTranslations)) {
        setImportedTexts(loadImportedBibleTexts());
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const updateSettings = useCallback(
    (update: (current: BibleSettings) => BibleSettings) => {
      onSettingsChange(update);
    },
    [onSettingsChange],
  );

  /** Fonte de texto da tradução; importada sem texto aqui cai p/ BLIVRE. */
  const resolveSource = useCallback(
    (translationId: string): PassageSource & { missingText: boolean } => {
      const info = translationInfo(settingsRef.current, translationId);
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
        const builtin = translationInfo(
          settingsRef.current,
          BUILTIN_TRANSLATION_ID,
        );
        return {
          translationId: builtin.id,
          translationName: builtin.name,
          translationCredit: builtin.credit,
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
    return `A tradução "${info.name}" está cadastrada, mas o texto não está neste computador — mostrando a Bíblia Livre. Importe o arquivo de novo para usá-la aqui.`;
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
    (references: BibleReference[], kind: "projetada" | "lida") => {
      updateSettings((current) =>
        references.reduce((acc, ref) => addHistory(acc, ref, kind), current),
      );
    },
    [updateSettings],
  );

  const loadCompare = useCallback(
    async (references: BibleReference[]) => {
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
      setComparePassage(result.ok ? result.passage : null);
    },
    [missingNotice, resolveSource],
  );

  /** Abre referências estruturadas na prévia (sem projetar ainda). */
  const openReferences = useCallback(
    async (
      references: BibleReference[],
      options: { recordRead?: boolean } = {},
    ): Promise<string | null> => {
      const source = resolveSource(settingsRef.current.translationId);
      const result = await fetchPassages(references, source);
      if (!result.ok) return result.error;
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
    [loadCompare, missingNotice, recordHistory, resolveSource],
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
      const source = resolveSource(settingsRef.current.translationId);
      const result = await fetchChapter(bookCode, chapter, source);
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
      keywordAbortRef.current?.abort();
      const controller = new AbortController();
      keywordAbortRef.current = controller;
      const source = resolveSource(settingsRef.current.translationId);
      setKeywordSearching(true);
      setKeywordQuery(trimmed);
      setKeywordResults([]);
      setKeywordTruncated(false);
      setKeywordFailedBooks(0);
      setKeywordProgress(null);
      try {
        const outcome = await searchBibleByKeyword(trimmed, {
          provider: source.provider,
          signal: controller.signal,
          onProgress: (progress) => {
            setKeywordProgress({
              booksDone: progress.booksDone,
              booksTotal: progress.booksTotal,
            });
            setKeywordResults(progress.results);
          },
        });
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

  const project = useCallback(() => {
    if (!passage) return;
    setProjecting(true);
    recordHistory(passage.references, "projetada");
  }, [passage, recordHistory]);

  /** Projeta direto uma referência (resultado da busca, favorito, capítulo). */
  const projectReference = useCallback(
    async (input: string): Promise<string | null> => {
      const error = await search(input);
      if (error) return error;
      setProjecting(true);
      const parsed = parseReferences(input);
      if (parsed.ok) recordHistory(parsed.references, "projetada");
      return null;
    },
    [recordHistory, search],
  );

  /**
   * Anda um versículo (ou um capítulo, em capítulo inteiro) mantendo o
   * tamanho do trecho. Lista/trecho entre capítulos navega por telas.
   */
  const shiftVerse = useCallback(
    async (delta: number): Promise<string | null> => {
      if (!passage || passage.references.length !== 1) return null;
      const ref = passage.reference;
      if (ref.chapterEnd !== undefined) {
        return "Trecho entre capítulos: navegue pelas telas do trecho.";
      }
      if (ref.verseStart === undefined) {
        const chapter = ref.chapter + delta;
        if (chapter < 1) return "Já está no primeiro capítulo do livro.";
        const source = resolveSource(settingsRef.current.translationId);
        const result = await fetchChapter(ref.bookCode, chapter, source);
        if (!result.ok) return result.error;
        setPassage(result.passage);
        setPage(0);
        if (projecting) recordHistory([result.passage.reference], "projetada");
        void loadCompare([result.passage.reference]);
        return null;
      }
      const start = ref.verseStart + delta;
      const size = passage.verses.length;
      if (start < 1) return "Já está no primeiro versículo do capítulo.";
      if (start + size - 1 > passage.chapterVerseCount) {
        return "Já está no último versículo do capítulo.";
      }
      const nextRef: BibleReference = {
        ...ref,
        verseStart: start,
        verseEnd: size > 1 ? start + size - 1 : undefined,
      };
      const error = await openReferences([nextRef], { recordRead: false });
      if (!error && projecting) recordHistory([nextRef], "projetada");
      return error;
    },
    [
      loadCompare,
      openReferences,
      passage,
      projecting,
      recordHistory,
      resolveSource,
    ],
  );

  /** Espaço/seta com a Bíblia no telão: próxima tela ou próximo versículo. */
  const next = useCallback(() => {
    if (safePage + 1 < pages.length) {
      setPage(safePage + 1);
    } else {
      void shiftVerse(1);
    }
  }, [pages.length, safePage, shiftVerse]);

  const prev = useCallback(() => {
    if (safePage > 0) {
      setPage(safePage - 1);
    } else {
      void shiftVerse(-1);
    }
  }, [safePage, shiftVerse]);

  const stopProjecting = useCallback(() => setProjecting(false), []);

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
      const source = resolveSource(settingsRef.current.translationId);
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

  // Trocar de tradução recarrega o trecho aberto (mesma referência).
  const passageTranslationRef = useRef<string | null>(null);
  useEffect(() => {
    if (!passage) {
      passageTranslationRef.current = null;
      return;
    }
    const selected = settings.translationId;
    if (passageTranslationRef.current === null) {
      passageTranslationRef.current = passage.translationId;
      return;
    }
    if (passage.translationId === selected) {
      passageTranslationRef.current = selected;
      return;
    }
    passageTranslationRef.current = selected;
    void openReferences(passage.references, { recordRead: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só na troca de tradução
  }, [settings.translationId]);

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

  /** Importa tradução do usuário (texto fica neste navegador). */
  const importTranslation = useCallback(
    (
      fileText: string,
    ): { error: string | null; warnings: string[]; savedText: boolean } => {
      const parsed = parseImportedTranslation(fileText);
      if (!parsed.ok)
        return { error: parsed.error, warnings: [], savedText: false };
      const { info, books } = parsed.translation;
      const savedText = saveImportedBibleText(info.id, books);
      setImportedTexts(loadImportedBibleTexts());
      updateSettings((current) => ({
        ...current,
        translationId: info.id,
        importedTranslations: [
          {
            id: info.id,
            name: info.name,
            language: info.language,
            credit: info.credit,
            license: info.license,
            bookCodes: info.bookCodes ?? Object.keys(books),
            importedAt: new Date().toISOString(),
          },
          ...current.importedTranslations.filter(
            (meta) => meta.id !== info.id,
          ),
        ],
      }));
      return {
        error: savedText
          ? null
          : "A tradução foi cadastrada, mas o texto não coube no armazenamento deste navegador. Libere espaço ou importe uma tradução parcial (menos livros) — até lá, a Bíblia Livre continua valendo.",
        warnings: parsed.warnings,
        savedText,
      };
    },
    [updateSettings],
  );

  const removeTranslation = useCallback(
    (translationId: string) => {
      removeImportedBibleText(translationId);
      setImportedTexts(loadImportedBibleTexts());
      updateSettings((current) => ({
        ...current,
        translationId:
          current.translationId === translationId
            ? BUILTIN_TRANSLATION_ID
            : current.translationId,
        compareTranslationId:
          current.compareTranslationId === translationId
            ? undefined
            : current.compareTranslationId,
        importedTranslations: current.importedTranslations.filter(
          (meta) => meta.id !== translationId,
        ),
      }));
    },
    [updateSettings],
  );

  const hasImportedText = useCallback(
    (translationId: string) =>
      Boolean(
        importedTexts[translationId] &&
          Object.keys(importedTexts[translationId]).length > 0,
      ),
    [importedTexts],
  );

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
    setProjecting,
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
  };
}

export type UseBible = ReturnType<typeof useBible>;
