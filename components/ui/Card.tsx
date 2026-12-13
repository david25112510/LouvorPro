"use client";

/** Cartão/painel do design system — a superfície padrão do operador. */

import type { HTMLAttributes } from "react";
import { cardTones, type CardTone } from "./styles";

export interface CardProps extends HTMLAttributes<HTMLElement> {
  as?: "div" | "section" | "article";
  tone?: CardTone;
  /** Sem o respiro interno padrão (listas coladas nas bordas). */
  flush?: boolean;
}

export function Card({
  as: Tag = "div",
  tone = "default",
  flush = false,
  className = "",
  ...props
}: CardProps) {
  return (
    <Tag
      className={`${cardTones[tone]} ${flush ? "" : "p-5"} ${className}`}
      {...props}
    />
  );
}

/** Título de seção dentro de um cartão, com filete dourado de operação. */
export function CardTitle({
  className = "",
  ...props
}: HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h2
      className={`font-display flex items-center gap-2.5 text-lg font-bold tracking-tight text-texto before:h-5 before:w-1 before:rounded-full before:bg-dourado before:content-[''] ${className}`}
      {...props}
    />
  );
}
