"use client";

import { useEffect, useState } from "react";
import { Alert, Button, Card, CardTitle } from "@/components/ui";
import {
  DEFAULT_SHORTCUTS,
  SHORTCUT_ACTIONS,
  SHORTCUT_LABELS,
  shortcutLabel,
  validateShortcutBinding,
} from "@/lib/operator";
import type { ShortcutAction, ShortcutMap } from "@/lib/types";

/**
 * Atalhos personalizáveis (Fase 4): clicar em "Alterar" e apertar a
 * tecla nova. Conflito com outra ação é recusado com explicação (nada
 * muda), tecla reservada também; Esc cancela a captura. Ctrl+K (Bíblia)
 * e o apelido → para avançar são fixos e declarados na tela.
 */
export function ShortcutEditor({
  shortcuts,
  onChange,
}: {
  shortcuts: ShortcutMap;
  onChange: (shortcuts: ShortcutMap) => void;
}) {
  const [capturing, setCapturing] = useState<ShortcutAction | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!capturing) return;
    const onKey = (event: KeyboardEvent) => {
      // Captura antes do hook de atalhos: apertar a tecla nova não pode
      // disparar a ação antiga dela.
      event.preventDefault();
      event.stopPropagation();
      if (event.code === "Escape") {
        setCapturing(null);
        return;
      }
      // Modificador sozinho não é atalho: espera a tecla de verdade.
      if (
        event.code.startsWith("Shift") ||
        event.code.startsWith("Control") ||
        event.code.startsWith("Alt") ||
        event.code.startsWith("Meta")
      ) {
        return;
      }
      const result = validateShortcutBinding(
        shortcuts,
        capturing,
        event.code,
      );
      if (!result.ok) {
        setError(result.error);
      } else {
        setError(null);
        onChange(result.shortcuts);
      }
      setCapturing(null);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [capturing, onChange, shortcuts]);

  return (
    <Card>
      <CardTitle className="mb-2">Atalhos do teclado</CardTitle>
      <p className="mb-4 text-sm leading-relaxed text-texto-suave">
        Clique em Alterar e aperte a tecla nova (Esc cancela). Atalhos
        valem sem Ctrl/Alt; <strong>Ctrl+K</strong> busca na Bíblia e{" "}
        <strong>→</strong> também avança enquanto avançar for espaço.
        Segurar a tecla, digitar em campo ou apertar espaço com botão
        focado nunca avança a letra.
      </p>
      {error && (
        <Alert tone="alerta" className="mb-4" onDismiss={() => setError(null)}>
          {error}
        </Alert>
      )}
      <ul className="space-y-1.5">
        {SHORTCUT_ACTIONS.map((action) => (
          <li
            key={action}
            className="flex flex-wrap items-center gap-2 rounded-campo bg-superficie-fundo px-3 py-2"
          >
            <span className="min-w-40 flex-1 font-semibold">
              {SHORTCUT_LABELS[action]}
            </span>
            <kbd className="rounded-md border border-linha-forte bg-superficie-alta px-2 py-0.5 font-sans text-sm font-bold text-texto">
              {capturing === action
                ? "aperte uma tecla…"
                : shortcutLabel(shortcuts[action])}
            </kbd>
            <Button
              size="sm"
              aria-pressed={capturing === action}
              onClick={() => {
                setError(null);
                setCapturing(capturing === action ? null : action);
              }}
            >
              {capturing === action ? "Cancelar" : "Alterar"}
            </Button>
            {shortcuts[action] !== "" && (
              <Button
                size="sm"
                variant="ghost"
                aria-label={`Limpar atalho de ${SHORTCUT_LABELS[action]}`}
                onClick={() => {
                  const result = validateShortcutBinding(
                    shortcuts,
                    action,
                    "",
                  );
                  if (result.ok) onChange(result.shortcuts);
                }}
              >
                Limpar
              </Button>
            )}
          </li>
        ))}
      </ul>
      <Button
        className="mt-4"
        onClick={() => {
          setError(null);
          setCapturing(null);
          onChange({ ...DEFAULT_SHORTCUTS });
        }}
      >
        Restaurar atalhos padrão
      </Button>
    </Card>
  );
}
