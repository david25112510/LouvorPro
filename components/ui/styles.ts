/**
 * Receitas de classes do design system (Fase 3 da evolução).
 *
 * Antes este arquivo era o "design system mínimo" importado direto pelas
 * telas. Agora ele é interno: os componentes de `components/ui/` montam
 * suas variantes a partir daqui, e as telas usam os componentes — nunca
 * estas strings soltas. Tokens em `lib/design-tokens.ts` /
 * `app/globals.css`; guia em `docs/DESIGN-SYSTEM.md`.
 */

export const buttonBase =
  "inline-flex items-center justify-center gap-2 rounded-pilula font-semibold whitespace-nowrap transition duration-200 ease-suave select-none active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 disabled:active:scale-100";

export const buttonVariants = {
  /** Ação principal da operação (avançar, projetar, salvar): dourado. */
  primary:
    "border border-dourado bg-dourado font-bold text-sobre-dourado shadow-brilho hover:bg-alerta hover:border-alerta",
  /** Ação secundária sobre a noite. */
  secondary:
    "border border-linha-forte bg-superficie-alta text-texto hover:border-dourado/60 hover:bg-superficie-alta/70",
  /** Ação discreta, sem caixa (listas, fechar, cancelar). */
  ghost:
    "border border-transparent bg-transparent text-texto-secundario hover:bg-superficie-alta hover:text-texto",
  /** Ação destrutiva (excluir). */
  danger:
    "border border-perigo/50 bg-perigo/10 text-perigo-texto hover:bg-perigo/20",
} as const;

export type ButtonVariant = keyof typeof buttonVariants;

export const buttonSizes = {
  sm: "min-h-11 px-3.5 py-1.5 text-sm",
  md: "min-h-11 px-5 py-2.5 text-base",
  lg: "min-h-12 px-7 py-3.5 text-lg",
} as const;

export type ButtonSize = keyof typeof buttonSizes;

/** Campo de formulário (input/textarea/select) sobre a superfície rebaixada. */
export const fieldBase =
  "min-h-11 w-full rounded-campo border border-linha bg-superficie-fundo px-4 py-3 text-base text-texto placeholder:text-placeholder transition duration-200 ease-suave outline-none hover:border-linha-forte focus:border-dourado focus:ring-2 focus:ring-dourado/30 disabled:cursor-not-allowed disabled:opacity-50";

export const fieldError =
  "border-perigo/60 focus:border-perigo focus:ring-perigo/30";

export const cardBase =
  "rounded-cartao border border-linha bg-superficie/90 shadow-cartao backdrop-blur-sm";

export const cardTones = {
  default: cardBase,
  raised:
    "rounded-cartao border border-linha-forte bg-superficie-alta shadow-elevado",
  inset: "rounded-cartao border border-linha/70 bg-superficie-fundo",
} as const;

export type CardTone = keyof typeof cardTones;

/**
 * Compatibilidade: nomes antigos mantidos para não quebrar importadores
 * fora das telas migradas. Código novo usa os componentes de
 * `components/ui/`; não importe estas constantes em telas.
 *
 * @deprecated Use `Button`/`Input` de `@/components/ui`.
 */
export const btn = `${buttonBase} ${buttonVariants.secondary} ${buttonSizes.md}`;
/** @deprecated Use `Button variant="primary"`. */
export const btnPrimary = `${buttonBase} ${buttonVariants.primary} ${buttonSizes.md}`;
/** @deprecated Use `Button size="sm"`. */
export const btnSmall = `${buttonBase} ${buttonVariants.secondary} ${buttonSizes.sm}`;
/** @deprecated Use `Input`/`Textarea`/`Select`. */
export const input = fieldBase;
