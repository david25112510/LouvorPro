"use client";

/**
 * Estados de tela do design system: vazio, carregando e erro.
 * Toda lista/painel novo usa um destes em vez de texto solto, para o
 * voluntário sempre saber o que aconteceu e qual é o próximo passo.
 */

import type { ReactNode } from "react";
import { LogoSymbol } from "@/components/brand/Logo";

export function EmptyState({
  title,
  description,
  action,
  className = "",
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`flex flex-col items-center gap-2 rounded-cartao border border-dashed border-linha-forte bg-superficie-fundo/60 px-6 py-8 text-center ${className}`}
    >
      <LogoSymbol className="h-9 w-9 opacity-50" />
      <p className="font-display font-bold text-texto">{title}</p>
      {description && (
        <p className="max-w-sm text-sm leading-relaxed text-texto-suave">
          {description}
        </p>
      )}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function LoadingState({
  label = "Carregando…",
  skeleton = false,
  className = "",
}: {
  label?: string;
  /** Barras pulsantes no lugar do spinner (listas e painéis). */
  skeleton?: boolean;
  className?: string;
}) {
  if (skeleton) {
    return (
      <div role="status" aria-label={label} className={`space-y-2.5 ${className}`}>
        {[92, 78, 85, 64].map((width) => (
          <div
            key={width}
            aria-hidden
            className="h-4 animate-pulse rounded-full bg-superficie-alta"
            style={{ width: `${width}%` }}
          />
        ))}
      </div>
    );
  }
  return (
    <div
      role="status"
      className={`flex items-center gap-3 text-texto-secundario ${className}`}
    >
      <svg
        className="h-5 w-5 animate-spin text-dourado"
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden
      >
        <circle
          cx="12"
          cy="12"
          r="10"
          stroke="currentColor"
          strokeOpacity="0.25"
          strokeWidth="3"
        />
        <path
          d="M22 12a10 10 0 0 0-10-10v3a7 7 0 0 1 7 7h3Z"
          fill="currentColor"
        />
      </svg>
      <span className="font-medium">{label}</span>
    </div>
  );
}

export function ErrorState({
  title,
  description,
  action,
  className = "",
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      role="alert"
      className={`flex flex-col items-center gap-2 rounded-cartao border border-perigo/40 bg-perigo/10 px-6 py-8 text-center ${className}`}
    >
      <span
        aria-hidden
        className="flex h-10 w-10 items-center justify-center rounded-full border border-perigo/50 bg-perigo/15 text-lg font-black text-perigo-texto"
      >
        !
      </span>
      <p className="font-display font-bold text-perigo-texto">{title}</p>
      {description && (
        <p className="max-w-sm text-sm leading-relaxed text-texto-secundario">
          {description}
        </p>
      )}
      {action && <div className="mt-2 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}
