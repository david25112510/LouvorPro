"use client";

/**
 * Moldura de campo de formulário: label visível, dica e erro ligados ao
 * controle por id (aria-describedby / aria-invalid). Usada por Input,
 * Textarea e Select — nenhum campo do operador fica só com placeholder.
 */

import { useId, type ReactNode } from "react";

export interface FieldProps {
  label?: string;
  hint?: string;
  error?: string | null;
  /** Esconde o label visualmente mantendo-o para leitores de tela. */
  labelHidden?: boolean;
  className?: string;
  children: (ids: {
    id: string;
    describedBy: string | undefined;
    invalid: boolean;
  }) => ReactNode;
}

export function Field({
  label,
  hint,
  error,
  labelHidden = false,
  className = "",
  children,
}: FieldProps) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const id = `campo-${uid}`;
  const hintId = hint ? `${id}-dica` : undefined;
  const errorId = error ? `${id}-erro` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;

  return (
    <div className={className}>
      {label && (
        <label
          htmlFor={id}
          className={
            labelHidden
              ? "sr-only"
              : "mb-1.5 block text-sm font-semibold text-texto-secundario"
          }
        >
          {label}
        </label>
      )}
      {children({ id, describedBy, invalid: Boolean(error) })}
      {hint && !error && (
        <p id={hintId} className="mt-1.5 text-sm text-texto-suave">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} role="alert" className="mt-1.5 text-sm text-perigo-texto">
          {error}
        </p>
      )}
    </div>
  );
}
