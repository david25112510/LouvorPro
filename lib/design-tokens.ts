/**
 * Tokens oficiais do design system do LouvorPro (Fase 3 da evolução).
 *
 * A identidade nasce da linguagem do telão aprovado em 12/12/2026:
 * noite profunda, névoa luminosa, feixes de luz, halo, partículas e a
 * palavra atual em dourado. As cores abaixo derivam dos 5 temas de
 * `lib/themes.ts` — o dourado da palavra atual vira a cor de ação da
 * interface, e as matizes dos temas viram acentos.
 *
 * Estes valores são a fonte da verdade em TypeScript (vitrine
 * `/design-system`, gráficos, canvas). O espelho para utilitários do
 * Tailwind vive em `app/globals.css` (`@theme`): mudou aqui, muda lá —
 * e vice-versa. Guia completo em `docs/DESIGN-SYSTEM.md`.
 */

export const CORES = {
  /** Fundo da aplicação — a noite do telão. */
  noite: "#0a0a12",
  /** Fundo mais profundo (tema roxo índigo), para gradientes de ambiente. */
  noiteProfunda: "#07051c",
  /** Painéis e cartões sobre a noite. */
  superficie: "#15151f",
  /** Superfície elevada (hover, itens, menus). */
  superficieAlta: "#1c1c2a",
  /** Superfície rebaixada (campos, listas internas). */
  superficieFundo: "#0e0e18",
  /** Bordas discretas. */
  linha: "#2a2a3e",
  /** Bordas de destaque/hover. */
  linhaForte: "#3d3d57",
  /** Texto principal (branco quente do telão). */
  texto: "#f5f3ec",
  /** Texto secundário. */
  textoSecundario: "#c9c7d6",
  /** Texto suave/legendas — ainda AA sobre noite e superfície. */
  textoSuave: "#a3a1b5",
  /** Placeholder de campos — AA sobre a superfície rebaixada. */
  placeholder: "#8e8ca3",
  /** Dourado oficial: ação primária, foco, palavra atual. */
  dourado: "#f59e0b",
  /** Dourado luminoso (highlight dos temas): foco visível e destaques. */
  douradoLuminoso: "#fde68a",
  /** Dourado escuro (bordas/hover sobre claro). */
  douradoEscuro: "#b45309",
  /** Texto sobre o dourado. */
  sobreDourado: "#331a02",
  /** Névoa do tema verde-azulado. */
  nevoa: "#2dd4bf",
  /** Luz do tema roxo índigo. */
  violetaLuz: "#a78bfa",
  /** Luz do tema rosa vinho. */
  rosaLuz: "#f472b6",
  /** Luz do tema laranja queimado. */
  laranjaLuz: "#fb923c",
  /** Estado: sucesso/conectado. */
  sucesso: "#34d399",
  sucessoTexto: "#6ee7b7",
  /** Estado: atenção. */
  alerta: "#fbbf24",
  alertaTexto: "#fcd34d",
  /** Estado: erro/perigo. */
  perigo: "#f87171",
  perigoTexto: "#fca5a5",
  /** Estado: informação. */
  info: "#38bdf8",
  infoTexto: "#7dd3fc",
} as const;

export type NomeCor = keyof typeof CORES;

/** Escala de espaçamento (base 4px) — mesma régua do Tailwind. */
export const ESPACAMENTO = {
  xs: "0.25rem",
  sm: "0.5rem",
  md: "0.75rem",
  lg: "1rem",
  xl: "1.5rem",
  "2xl": "2rem",
  "3xl": "3rem",
} as const;

/** Raios de canto: campo < cartão < pílula (botões de operação). */
export const RAIOS = {
  campo: "0.75rem",
  cartao: "1rem",
  pilula: "999px",
} as const;

/** Sombras: profundidade discreta + brilho dourado de destaque. */
export const SOMBRAS = {
  cartao: "0 18px 40px -18px rgb(0 0 0 / 0.65)",
  elevado: "0 24px 60px -20px rgb(0 0 0 / 0.8)",
  brilho: "0 0 0 1px rgb(245 158 11 / 0.35), 0 10px 30px -10px rgb(245 158 11 / 0.45)",
} as const;

/**
 * Tipografia: Archivo para tudo — títulos pesados como no telão e texto
 * de interface legível na mesma família, embutida no build via
 * `next/font` (offline no culto, sem CDN). Pesos carregados: 400–900.
 */
export const TIPOGRAFIA = {
  familiaDisplay: "Archivo, system-ui, sans-serif",
  familiaTexto: "Archivo, system-ui, sans-serif",
  escala: {
    legenda: "0.75rem",
    pequeno: "0.875rem",
    base: "1rem",
    grande: "1.125rem",
    titulo: "1.5rem",
    tituloGrande: "1.875rem",
    display: "3rem",
  },
  pesos: { normal: 400, medio: 500, semibold: 600, bold: 700, extrabold: 800, black: 900 },
} as const;

/** Movimento: rápido e suave; sempre respeitar prefers-reduced-motion. */
export const MOVIMENTO = {
  rapido: "120ms",
  base: "200ms",
  lento: "350ms",
  easing: "cubic-bezier(0.22, 1, 0.36, 1)",
} as const;
