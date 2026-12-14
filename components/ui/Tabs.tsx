"use client";

/**
 * Abas do design system: navegação principal do operador.
 * Teclado: setas movem entre abas, Home/End vão às pontas (padrão
 * WAI-ARIA de tablist com ativação automática).
 */

import { useId, useRef, type KeyboardEvent } from "react";

export interface TabItem<T extends string> {
  value: T;
  label: string;
}

export function Tabs<T extends string>({
  items,
  value,
  onChange,
  label,
  className = "",
  idPrefix,
}: {
  items: readonly TabItem<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Nome acessível do conjunto de abas. */
  label: string;
  className?: string;
  /**
   * Liga aba↔painel (id `aba-<prefixo>-<valor>` / aria-controls
   * `painel-<prefixo>-<valor>`); quem usa monta o tabpanel com esse id.
   */
  idPrefix?: string;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const generatedId = useId().replace(/[^a-zA-Z0-9]/g, "");
  const uid = idPrefix ?? generatedId;

  const onKeyDown = (event: KeyboardEvent, index: number) => {
    let next: number | null = null;
    if (event.key === "ArrowRight") next = (index + 1) % items.length;
    else if (event.key === "ArrowLeft")
      next = (index - 1 + items.length) % items.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = items.length - 1;
    if (next === null) return;
    event.preventDefault();
    onChange(items[next].value);
    refs.current[next]?.focus();
  };

  return (
    <div
      role="tablist"
      aria-label={label}
      className={`inline-flex flex-wrap gap-1 rounded-pilula border border-linha bg-superficie-fundo/80 p-1 ${className}`}
    >
      {items.map((item, index) => {
        const selected = item.value === value;
        return (
          <button
            key={item.value}
            ref={(el) => {
              refs.current[index] = el;
            }}
            type="button"
            role="tab"
            id={`aba-${uid}-${item.value}`}
            aria-controls={idPrefix ? `painel-${uid}-${item.value}` : undefined}
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(item.value)}
            onKeyDown={(event) => onKeyDown(event, index)}
            className={`min-h-11 rounded-pilula px-5 py-2.5 text-base font-semibold whitespace-nowrap transition duration-200 ease-suave active:scale-[0.98] ${
              selected
                ? "bg-dourado font-bold text-sobre-dourado shadow-brilho"
                : "text-texto-secundario hover:bg-superficie-alta hover:text-texto"
            }`}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}
