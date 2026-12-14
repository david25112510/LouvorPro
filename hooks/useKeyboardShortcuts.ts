"use client";

import { useEffect } from "react";
import { resolveShortcutAction } from "@/lib/operator";
import { shouldIgnoreShortcut } from "@/lib/accessibility";
import type { ShortcutAction, ShortcutMap } from "@/lib/types";

export interface KeyboardShortcuts {
  /** Atalhos personalizados do operador (ação → tecla). */
  shortcuts: ShortcutMap;
  /** Operador ou projeção nesta tela: navegação/comandos valem. */
  navigationEnabled: boolean;
  /** Busca na Bíblia (tecla configurada e Ctrl+K) vale fora da projeção. */
  bibleSearchEnabled: boolean;
  onAction: (action: ShortcutAction) => void;
}

/**
 * Atalhos do operador (personalizáveis na Fase 4), com as proteções da
 * Fase 1 da evolução preservadas: segurar a tecla (repeat) ou usar
 * Ctrl/Alt/Meta não dispara nada (exceto o Ctrl+K fixo da Bíblia),
 * digitar em campo não avança a letra e espaço/Enter com botão focado
 * clica o botão em vez de disparar o atalho — nenhum avanço involuntário.
 */
export function useKeyboardShortcuts(shortcuts: KeyboardShortcuts): void {
  const { shortcuts: map, navigationEnabled, bibleSearchEnabled, onAction } =
    shortcuts;

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // Ctrl+K (busca na Bíblia) é o único atalho com modificador, fixo.
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        if (event.repeat || !bibleSearchEnabled) return;
        event.preventDefault();
        onAction("bibleSearch");
        return;
      }
      // Segurar a tecla ou usar Ctrl/Alt/Meta não dispara atalho nenhum.
      if (event.repeat || event.ctrlKey || event.altKey || event.metaKey) {
        return;
      }
      const target = event.target as HTMLElement | null;
      // Fase 18 (acessibilidade): a guarda pura decide — digitando
      // em campo nenhum atalho dispara; Espaço/Enter em controle
      // focado é do controle; setas dentro de abas são das abas.
      const editable = Boolean(
        target &&
          (target.tagName === "INPUT" ||
            target.tagName === "TEXTAREA" ||
            target.tagName === "SELECT" ||
            target.isContentEditable),
      );
      if (editable) return;
      const action = resolveShortcutAction(map, event.code);
      if (!action) return;
      // Busca na Bíblia funciona de qualquer aba do operador; o resto só
      // no Operador ou na projeção nesta tela — espaço na aba Músicas
      // não mexe na letra.
      if (action === "bibleSearch") {
        if (!bibleSearchEnabled) return;
      } else if (!navigationEnabled) {
        return;
      }
      const activatable = Boolean(
        target?.closest?.(
          "button, a[href], summary, [role='button'], [role='tab'], [role='switch'], [role='checkbox']",
        ),
      );
      const arrowNavigable = Boolean(
        target?.closest?.("[role='tablist'], [role='listbox'], [role='slider']"),
      );
      if (
        shouldIgnoreShortcut(
          {
            tagName: target?.tagName ?? null,
            editable,
            activatable,
            arrowNavigable,
          },
          event.code,
        )
      ) {
        return;
      }
      // Teclas que rolam a página ou têm ação do navegador não vazam.
      if (
        event.code === "Space" ||
        event.code.startsWith("Arrow") ||
        event.code.startsWith("Page") ||
        event.code === "Home" ||
        event.code === "End" ||
        /^F([1-9]|1[0-2])$/.test(event.code)
      ) {
        event.preventDefault();
      }
      onAction(action);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [bibleSearchEnabled, map, navigationEnabled, onAction]);
}
