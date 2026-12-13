"use client";

import { useEffect } from "react";

export interface KeyboardShortcuts {
  /** Operador ou projeção nesta tela: espaço/setas/tema/emergência valem. */
  navigationEnabled: boolean;
  /** B/Ctrl+K (busca na Bíblia) vale fora da projeção nesta tela. */
  bibleSearchEnabled: boolean;
  onNext: () => void;
  onPrev: () => void;
  onCycleTheme: () => void;
  onToggleEmergency: () => void;
  onBibleSearch: () => void;
}

/**
 * Atalhos do operador, com as proteções da Fase 1 da evolução:
 * segurar a tecla (repeat) ou usar Ctrl/Alt/Meta não dispara nada
 * (exceto Ctrl+K), digitar em campo não avança a letra e espaço com
 * botão focado clica o botão em vez de avançar.
 */
export function useKeyboardShortcuts(shortcuts: KeyboardShortcuts): void {
  const {
    navigationEnabled,
    bibleSearchEnabled,
    onNext,
    onPrev,
    onCycleTheme,
    onToggleEmergency,
    onBibleSearch,
  } = shortcuts;

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // Ctrl+K (busca na Bíblia) é o único atalho com modificador.
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        if (event.repeat) return;
        event.preventDefault();
        onBibleSearch();
        return;
      }
      // Segurar a tecla ou usar Ctrl/Alt/Meta não dispara atalho nenhum.
      if (event.repeat || event.ctrlKey || event.altKey || event.metaKey) {
        return;
      }
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      // B (busca na Bíblia) funciona de qualquer aba do operador.
      if (event.key.toLowerCase() === "b" && bibleSearchEnabled) {
        onBibleSearch();
        return;
      }
      // Avançar/voltar/tema/emergência só no Operador ou na projeção
      // nesta tela — espaço na aba Músicas não mexe na letra.
      if (!navigationEnabled) return;
      // Espaço com botão focado clicaria o botão E avançaria: o clique
      // do botão vence, o atalho não dispara.
      const buttonFocused =
        target?.tagName === "BUTTON" || target?.closest?.("button") != null;
      if (event.code === "Space" && buttonFocused) return;
      if (event.code === "Space" || event.code === "ArrowRight") {
        event.preventDefault();
        onNext();
      } else if (event.code === "ArrowLeft") {
        event.preventDefault();
        onPrev();
      } else if (event.key.toLowerCase() === "t") {
        onCycleTheme();
      } else if (event.key.toLowerCase() === "e") {
        onToggleEmergency();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    bibleSearchEnabled,
    navigationEnabled,
    onBibleSearch,
    onCycleTheme,
    onNext,
    onPrev,
    onToggleEmergency,
  ]);
}
