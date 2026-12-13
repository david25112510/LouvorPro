"use client";

/**
 * Dica contextual simples e acessível: aparece no hover e no foco de
 * teclado do elemento envolvido, ligada por aria-describedby.
 * Só para explicação curta — informação essencial fica visível na tela.
 */

import {
  cloneElement,
  useId,
  type ReactElement,
} from "react";

export function Tooltip({
  text,
  children,
}: {
  text: string;
  children: ReactElement<{ "aria-describedby"?: string }>;
}) {
  const id = `dica-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  return (
    <span className="group relative inline-flex">
      {cloneElement(children, { "aria-describedby": id })}
      <span
        role="tooltip"
        id={id}
        className="pointer-events-none absolute bottom-full left-1/2 z-40 mb-2 w-max max-w-56 -translate-x-1/2 rounded-campo border border-linha-forte bg-superficie-alta px-3 py-1.5 text-sm font-medium text-texto opacity-0 shadow-elevado transition duration-200 ease-suave group-hover:opacity-100 group-focus-within:opacity-100"
      >
        {text}
      </span>
    </span>
  );
}
