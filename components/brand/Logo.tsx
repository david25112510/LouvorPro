"use client";

/**
 * Identidade do LouvorPro (Fase 3 da evolução) — arte 100% original.
 *
 * O símbolo nasce da linguagem do telão aprovado: três feixes de luz
 * convergindo sob um halo, com partículas de poeira luminosa; o feixe
 * central é o dourado da palavra atual. Os arquivos vetoriais oficiais
 * (clara/escura/mono, símbolo, ícones) vivem em `public/brand/` e
 * `public/icons/`; este componente é a versão viva para a interface,
 * com o wordmark em texto real (Archivo embutida, acessível).
 * Nome provisório: "LouvorPro" não muda nesta fase.
 */

import { useId } from "react";

export type LogoVariant = "escura" | "clara" | "mono" | "mono-branca";

const TEXTO: Record<LogoVariant, string> = {
  escura: "text-texto",
  clara: "text-noite",
  mono: "text-noite",
  "mono-branca": "text-texto",
};

const PRO: Record<LogoVariant, string> = {
  escura: "text-dourado",
  clara: "text-dourado-escuro",
  mono: "text-noite",
  "mono-branca": "text-texto",
};

/** Símbolo isolado (feixes sob o halo). Decorativo: o nome vem do texto. */
export function LogoSymbol({
  variant = "escura",
  className = "h-10 w-10",
}: {
  variant?: LogoVariant;
  className?: string;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const mono =
    variant === "mono" ? "#0a0a12" : variant === "mono-branca" ? "#f5f3ec" : null;
  const halo = mono ?? `url(#halo-${uid})`;
  const feixeEsquerdo = mono ?? "#2dd4bf";
  const feixeCentro = mono ?? `url(#feixe-${uid})`;
  const feixeDireito = mono ?? "#a78bfa";
  const particula = mono ?? "#fde68a";

  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden focusable="false">
      {!mono && (
        <defs>
          <linearGradient id={`halo-${uid}`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#2dd4bf" />
            <stop offset="1" stopColor="#a78bfa" />
          </linearGradient>
          <linearGradient id={`feixe-${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#fde68a" />
            <stop offset="1" stopColor="#f59e0b" />
          </linearGradient>
        </defs>
      )}
      <path
        d="M11 38 A21 21 0 0 1 53 38"
        fill="none"
        stroke={halo}
        strokeWidth="4.5"
        strokeLinecap="round"
      />
      <polygon
        points="15,30 20.5,27.5 31,56 27,56"
        fill={feixeEsquerdo}
        stroke={feixeEsquerdo}
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <polygon
        points="49,30 43.5,27.5 33,56 37,56"
        fill={feixeDireito}
        stroke={feixeDireito}
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <polygon
        points="29.2,20 34.8,20 34,56 30,56"
        fill={feixeCentro}
        stroke={feixeCentro}
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <circle cx="47" cy="15" r="2.4" fill={particula} />
      <circle cx="16.5" cy="12.5" r="1.8" fill={particula} />
    </svg>
  );
}

/** Logo completa: símbolo + wordmark (e tagline opcional). */
export function Logo({
  variant = "escura",
  tagline,
  symbolClassName = "h-11 w-11",
  wordmarkClassName = "text-3xl",
}: {
  variant?: LogoVariant;
  tagline?: string;
  symbolClassName?: string;
  wordmarkClassName?: string;
}) {
  return (
    <span className="inline-flex items-center gap-3">
      <LogoSymbol variant={variant} className={symbolClassName} />
      <span className="flex flex-col">
        <span
          className={`font-display leading-none font-extrabold tracking-tight ${wordmarkClassName} ${TEXTO[variant]}`}
        >
          Louvor<span className={PRO[variant]}>Pro</span>
        </span>
        {tagline && (
          <span className="mt-1.5 text-sm text-texto-suave">{tagline}</span>
        )}
      </span>
    </span>
  );
}
