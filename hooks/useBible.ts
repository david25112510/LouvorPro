"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  fetchPassage,
  paginateVerses,
  parseReference,
  type BiblePassage,
  type BibleReference,
} from "@/lib/bible";
import { loadBibleHistory, saveBibleHistory } from "@/lib/repository";

/**
 * Estado da Bíblia no operador (Fase 2 do MVP): trecho encontrado, tela
 * atual, se está no telão e histórico recente. A navegação por
 * espaço/setas com a Bíblia projetada usa bibleNext/biblePrev.
 */
export function useBible() {
  const [passage, setPassage] = useState<BiblePassage | null>(null);
  const [page, setPage] = useState(0);
  const [projecting, setProjecting] = useState(false);
  const [history, setHistory] = useState<string[]>(() => loadBibleHistory());
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    saveBibleHistory(history);
  }, [history]);

  const pages = useMemo(
    () => (passage ? paginateVerses(passage.verses) : []),
    [passage],
  );
  const safePage = Math.min(page, Math.max(0, pages.length - 1));

  const remember = useCallback((label: string) => {
    setHistory((current) =>
      [label, ...current.filter((item) => item !== label)].slice(0, 12),
    );
  }, []);

  /** Busca a referência digitada; devolve a mensagem de erro, se houver. */
  const search = useCallback(async (input: string): Promise<string | null> => {
    const parsed = parseReference(input);
    if (!parsed.ok) return parsed.error;
    const result = await fetchPassage(parsed.reference);
    if (!result.ok) return result.error;
    setPassage(result.passage);
    setPage(0);
    return null;
  }, []);

  const project = useCallback(() => {
    if (!passage) return;
    setProjecting(true);
    remember(passage.label);
  }, [passage, remember]);

  /** Anda um versículo para frente/trás dentro do capítulo, mantendo o tamanho do trecho. */
  const shiftVerse = useCallback(
    async (delta: number): Promise<string | null> => {
      if (!passage) return null;
      const ref: BibleReference = passage.reference;
      const start = (ref.verseStart ?? 1) + delta;
      const size = passage.verses.length;
      if (start < 1) return "Já está no primeiro versículo do capítulo.";
      if (start + size - 1 > passage.chapterVerseCount) {
        return "Já está no último versículo do capítulo.";
      }
      const result = await fetchPassage({
        ...ref,
        verseStart: start,
        verseEnd: size > 1 ? start + size - 1 : undefined,
      });
      if (!result.ok) return result.error;
      setPassage(result.passage);
      setPage(0);
      if (projecting) remember(result.passage.label);
      return null;
    },
    [passage, projecting, remember],
  );

  /** Espaço/seta com a Bíblia no telão: próxima tela do trecho ou próximo versículo. */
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

  return {
    passage,
    pages,
    page: safePage,
    setPage,
    projecting,
    setProjecting,
    stopProjecting,
    history,
    inputRef,
    search,
    project,
    shiftVerse,
    next,
    prev,
  };
}
