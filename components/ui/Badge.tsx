"use client";

/** Etiquetas e indicadores de estado do design system. */

import type { HTMLAttributes } from "react";

export type BadgeTone =
  | "neutro"
  | "dourado"
  | "sucesso"
  | "alerta"
  | "perigo"
  | "info"
  | "nevoa";

const TONES: Record<BadgeTone, string> = {
  neutro: "border-linha-forte bg-superficie-alta text-texto-secundario",
  dourado: "border-dourado/50 bg-dourado/15 text-dourado-luminoso",
  sucesso: "border-sucesso/40 bg-sucesso/10 text-sucesso-texto",
  alerta: "border-alerta/40 bg-alerta/10 text-alerta-texto",
  perigo: "border-perigo/40 bg-perigo/10 text-perigo-texto",
  info: "border-info/40 bg-info/10 text-info-texto",
  nevoa: "border-nevoa/40 bg-nevoa/10 text-nevoa",
};

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
}

export function Badge({ tone = "neutro", className = "", ...props }: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-pilula border px-2.5 py-0.5 text-xs font-bold tracking-wide uppercase ${TONES[tone]} ${className}`}
      {...props}
    />
  );
}

const DOT: Record<BadgeTone, string> = {
  neutro: "bg-texto-suave",
  dourado: "bg-dourado",
  sucesso: "bg-sucesso",
  alerta: "bg-alerta",
  perigo: "bg-perigo",
  info: "bg-info",
  nevoa: "bg-nevoa",
};

/**
 * Indicador de estado ao vivo (online, projetando, ouvindo o bumbo):
 * ponto luminoso + rótulo. `pulsing` anima o halo — respeita
 * prefers-reduced-motion via CSS global.
 */
export function StatusBadge({
  tone = "neutro",
  pulsing = false,
  label,
  className = "",
}: {
  tone?: BadgeTone;
  pulsing?: boolean;
  label: string;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-2 text-sm font-semibold text-texto-secundario ${className}`}
    >
      <span
        aria-hidden
        className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${DOT[tone]} ${
          pulsing && tone === "sucesso" ? "animate-pulsar-ponto" : ""
        }`}
      />
      {label}
    </span>
  );
}
