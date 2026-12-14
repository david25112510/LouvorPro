import { CORES } from "./design-tokens";
import { contrastRatio } from "./theme-studio";

/**
 * Acessibilidade (Fase 18 da evolução, decisão D27) — núcleo puro.
 *
 * Alvo: WCAG 2.2 AA na interface do operador/remoto e texto grande
 * AA (3:1) com folga no telão. O que dá para provar sem navegador
 * mora aqui e é testado: contraste calculado dos tokens e dos temas,
 * guarda de atalhos (não roubar tecla de quem está digitando ou
 * navegando por teclado) e o texto anunciado ao leitor de tela.
 * O que só homologação manual prova (teclado de ponta a ponta,
 * leitor de tela real, zoom 200%) está no checklist de
 * docs/ACCESSIBILITY.md.
 */

// ------------------------------------------------------------- contraste

/** AA para texto normal (WCAG 1.4.3). */
export const AA_TEXT_RATIO = 4.5;
/** AA para texto grande (≥24px, ou ≥18,66px em negrito) e componentes. */
export const AA_LARGE_RATIO = 3;

export interface ContrastPair {
  /** Onde o par aparece (para o relatório e para quem for mexer). */
  uso: string;
  frente: string;
  fundo: string;
  /** Mínimo exigido: 4,5 texto normal; 3 texto grande/componente. */
  minimo: number;
}

/**
 * Pares frente/fundo que a interface realmente usa (tokens de
 * lib/design-tokens.ts, espelhados em app/globals.css). O teste
 * calcula cada um e exige o mínimo — trocar um token para pior
 * quebra o teste antes de quebrar a leitura de alguém.
 */
export const INTERFACE_CONTRAST_PAIRS: readonly ContrastPair[] = [
  { uso: "texto principal sobre o fundo", frente: CORES.texto, fundo: CORES.noite, minimo: AA_TEXT_RATIO },
  { uso: "texto principal sobre cartão", frente: CORES.texto, fundo: CORES.superficie, minimo: AA_TEXT_RATIO },
  { uso: "texto secundário sobre cartão", frente: CORES.textoSecundario, fundo: CORES.superficie, minimo: AA_TEXT_RATIO },
  { uso: "texto secundário sobre superfície alta", frente: CORES.textoSecundario, fundo: CORES.superficieAlta, minimo: AA_TEXT_RATIO },
  { uso: "legendas (texto suave) sobre cartão", frente: CORES.textoSuave, fundo: CORES.superficie, minimo: AA_TEXT_RATIO },
  { uso: "legendas sobre superfície alta", frente: CORES.textoSuave, fundo: CORES.superficieAlta, minimo: AA_TEXT_RATIO },
  { uso: "legendas sobre o fundo", frente: CORES.textoSuave, fundo: CORES.noite, minimo: AA_TEXT_RATIO },
  { uso: "placeholder sobre campo", frente: CORES.placeholder, fundo: CORES.superficieFundo, minimo: AA_TEXT_RATIO },
  { uso: "texto sobre o botão dourado", frente: CORES.sobreDourado, fundo: CORES.dourado, minimo: AA_TEXT_RATIO },
  { uso: "dourado (links/destaque) sobre o fundo", frente: CORES.dourado, fundo: CORES.noite, minimo: AA_TEXT_RATIO },
  { uso: "foco visível (dourado luminoso) sobre cartão", frente: CORES.douradoLuminoso, fundo: CORES.superficie, minimo: AA_LARGE_RATIO },
  { uso: "sucesso (texto) sobre cartão", frente: CORES.sucessoTexto, fundo: CORES.superficie, minimo: AA_TEXT_RATIO },
  { uso: "atenção (texto) sobre cartão", frente: CORES.alertaTexto, fundo: CORES.superficie, minimo: AA_TEXT_RATIO },
  { uso: "perigo (texto) sobre cartão", frente: CORES.perigoTexto, fundo: CORES.superficie, minimo: AA_TEXT_RATIO },
  { uso: "informação (texto) sobre cartão", frente: CORES.infoTexto, fundo: CORES.superficie, minimo: AA_TEXT_RATIO },
  { uso: "névoa (acento) sobre o fundo", frente: CORES.nevoa, fundo: CORES.noite, minimo: AA_TEXT_RATIO },
  { uso: "violeta (acento) sobre o fundo", frente: CORES.violetaLuz, fundo: CORES.noite, minimo: AA_TEXT_RATIO },
  { uso: "rosa (acento) sobre o fundo", frente: CORES.rosaLuz, fundo: CORES.noite, minimo: AA_TEXT_RATIO },
  { uso: "laranja (acento) sobre o fundo", frente: CORES.laranjaLuz, fundo: CORES.noite, minimo: AA_TEXT_RATIO },
];

export interface ContrastResult extends ContrastPair {
  ratio: number;
  ok: boolean;
}

export function auditContrastPairs(
  pairs: readonly ContrastPair[] = INTERFACE_CONTRAST_PAIRS,
): ContrastResult[] {
  return pairs.map((pair) => {
    const ratio = contrastRatio(pair.frente, pair.fundo);
    return { ...pair, ratio, ok: ratio >= pair.minimo };
  });
}

/**
 * Cor com alfa sobre fundo escuro (ex.: text-white/60 do telão):
 * compõe a cor efetiva para a conta de contraste ser honesta.
 */
export function compositeOver(
  foregroundHex: string,
  alpha: number,
  backgroundHex: string,
): string {
  const parse = (hex: string) => {
    const clean = hex.replace("#", "");
    return [0, 2, 4].map((index) => parseInt(clean.slice(index, index + 2), 16));
  };
  const fg = parse(foregroundHex);
  const bg = parse(backgroundHex);
  const safe = Math.min(1, Math.max(0, alpha));
  const mixed = fg.map((channel, index) =>
    Math.round(channel * safe + bg[index] * (1 - safe)),
  );
  return `#${mixed.map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
}

// ------------------------------------------------------- guarda de atalhos

export interface ShortcutTargetInfo {
  /** tagName do elemento focado (maiúsculas, como no DOM). */
  tagName: string | null;
  /** O foco está num campo editável (input/textarea/select/contentEditable)? */
  editable: boolean;
  /** O foco está num controle que usa Espaço/Enter (botão, link, summary…)? */
  activatable: boolean;
  /** O foco está num conjunto que usa setas/Home/End (abas, lista, slider)? */
  arrowNavigable: boolean;
}

const ACTIVATION_CODES = new Set(["Space", "Enter", "NumpadEnter"]);
const ARROW_CODES = new Set([
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "ArrowDown",
  "Home",
  "End",
  "PageUp",
  "PageDown",
]);

/**
 * O atalho global deve ser ignorado neste foco/tecla?
 *
 * Regras (WCAG 2.1.1 teclado + 2.1.4 atalhos de caractere):
 * - digitando em campo: nenhum atalho dispara (a letra é texto);
 * - Espaço/Enter com botão/link/summary focado: quem age é o
 *   controle focado, não o atalho (senão "Enviar ao vivo" e o clique
 *   acontecem juntos);
 * - setas/Home/End dentro de abas/listas: a navegação do conjunto
 *   vence (antes, ← numa aba voltava a frase E trocava de aba).
 */
export function shouldIgnoreShortcut(
  target: ShortcutTargetInfo,
  code: string,
): boolean {
  if (target.editable) return true;
  if (target.activatable && ACTIVATION_CODES.has(code)) return true;
  if (target.arrowNavigable && ARROW_CODES.has(code)) return true;
  return false;
}

/** Atalho no formato de aria-keyshortcuts ("Space", "e", "ArrowLeft"…). */
export function ariaKeyShortcut(code: string): string | undefined {
  if (!code) return undefined;
  if (code.startsWith("Key")) return code.slice(3).toLowerCase();
  if (code.startsWith("Digit")) return code.slice(5);
  return code;
}

// ------------------------------------------------- anúncio ao leitor de tela

export interface LiveAnnouncementInput {
  emergency: boolean;
  displayMode?: string;
  frozen?: boolean;
  songTitle?: string;
  phrase?: string;
  bibleLabel?: string;
}

/**
 * Texto da região aria-live do operador: anuncia a MUDANÇA relevante
 * do telão (frase nova, emergência, tela preta…) uma vez por troca —
 * nunca palavra por palavra, que viraria metralhadora no ouvido de
 * quem opera com leitor de tela.
 */
export function liveAnnouncement(input: LiveAnnouncementInput): string {
  if (input.emergency) return "Telão em emergência (tela calma).";
  switch (input.displayMode) {
    case "black":
      return "Telão em tela preta.";
    case "logo":
      return "Telão mostrando o logo.";
    case "hidden":
      return "Letras ocultas no telão.";
    default:
      break;
  }
  const content = input.bibleLabel
    ? `Bíblia no telão: ${input.bibleLabel}.`
    : input.phrase
      ? `${input.songTitle ? `${input.songTitle}: ` : ""}${input.phrase}`
      : "Telão sem conteúdo selecionado.";
  return input.frozen ? `${content} (congelado)` : content;
}
