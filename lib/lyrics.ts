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

    phrases.push({ id: newId("frase"), text, section });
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
