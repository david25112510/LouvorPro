import type { Phrase } from "./types";

let counter = 0;

export function newId(prefix = "id"): string {
  counter += 1;
  const random =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}-${Date.now().toString(36)}-${counter}-${random}`;
}

const SECTION_PATTERN = /^\s*[\[(]\s*([^\])]+?)\s*[\])]\s*:?\s*$/;

/** Linhas mais longas que isto são quebradas em frases menores. */
export const MAX_PHRASE_CHARS = 100;

/**
 * Quebra uma linha muito longa em frases menores, preferindo fronteiras
 * naturais (ponto, vírgula, ponto e vírgula, dois-pontos) e depois
 * espaços. Uma palavra gigante sem espaços é cortada no limite.
 */
export function splitLongLine(
  text: string,
  maxChars: number = MAX_PHRASE_CHARS,
): string[] {
  const limit = Math.max(20, Math.floor(maxChars));
  const chunks: string[] = [];
  let rest = text.trim();

  while (rest.length > limit) {
    const window = rest.slice(0, limit + 1);
    const minCut = Math.floor(limit * 0.4);
    let cut = -1;

    // Fronteira natural mais perto do limite (mantém a pontuação).
    for (let i = window.length - 1; i >= minCut; i -= 1) {
      if (".!?;,:\u2026".includes(window[i])) {
        cut = i + 1;
        break;
      }
    }
    if (cut < 0) {
      const space = window.lastIndexOf(" ");
      if (space >= minCut) cut = space;
    }
    if (cut <= 0) cut = limit;

    const chunk = rest.slice(0, cut).trim();
    if (chunk) chunks.push(chunk);
    rest = rest.slice(cut).trim();
  }

  if (rest) chunks.push(rest);
  return chunks;
}

/**
 * Quebra a letra colada em frases: uma linha por frase.
 * Linhas como [Verso], [Refrão] ou (Ponte) viram o rótulo de seção das
 * frases seguintes, sem gerar frase própria. Linhas vazias são ignoradas.
 */
export function parseLyrics(raw: string): Phrase[] {
  const phrases: Phrase[] = [];
  let section: string | undefined;

  for (const line of raw.split(/\r?\n/)) {
    const text = line.trim();
    if (!text) continue;

    const sectionMatch = text.match(SECTION_PATTERN);
    if (sectionMatch) {
      section = capitalize(sectionMatch[1].trim());
      continue;
    }

    for (const chunk of splitLongLine(text)) {
      phrases.push({ id: newId("frase"), text: chunk, section });
    }
  }

  return phrases;
}

function capitalize(value: string): string {
  if (!value) return value;
  return value.charAt(0).toUpperCase() + value.slice(1);
}

/** Reconstrói o texto da letra a partir das frases (para reedição). */
export function phrasesToLyrics(phrases: Phrase[]): string {
  const lines: string[] = [];
  let lastSection: string | undefined;
  for (const phrase of phrases) {
    if (phrase.section && phrase.section !== lastSection) {
      lines.push(`[${phrase.section}]`);
      lastSection = phrase.section;
    }
    lines.push(phrase.text);
  }
  return lines.join("\n");
}

export function moveItem<T>(items: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= items.length || to >= items.length) {
    return items;
  }
  const next = [...items];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}
