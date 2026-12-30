import {
  foldText,
  newId,
  normalizeSectionName,
  splitLongLine,
} from "./lyrics";
import type { Phrase } from "./types";

/**
 * "Colar letra → slides automáticos".
 *
 * Diferente de parseLyrics (uma linha por frase), aqui a letra colada
 * vira slides de telão: blocos separados por linha em branco são
 * agrupados em slides de até `maxLinesPerSlide` linhas (padrão 2),
 * linhas longas são quebradas em `maxCharsPerLine` (padrão 42) e
 * marcadores de seção ([Refrão], (Ponte), "Refrão:", "Verso 1 -",
 * "Pré-refrão" sozinho na linha) rotulam os slides seguintes.
 *
 * É deliberadamente simples e previsível: nenhuma linha é descartada
 * como "metadado", nenhum bloco é fundido com o vizinho e a única
 * inferência é o refrão repetido (bloco idêntico a um anterior, sem
 * marcador e sem seção, ganha o rótulo "Refrão"). A prévia na tela é
 * quem decide — o operador sempre pode editar depois.
 */

export interface LyricsSlidesOptions {
  /** Linhas por slide (padrão 2; mínimo 1). */
  maxLinesPerSlide?: number;
  /**
   * Caracteres por linha antes de quebrar (padrão 42). A quebra usa
   * splitLongLine, que tem piso próprio de 20 caracteres — pedir
   * menos que isso não aperta mais a linha.
   */
  maxCharsPerLine?: number;
  /** Rotular bloco repetido sem seção como "Refrão" (padrão true). */
  detectRepeatedChorus?: boolean;
}

export interface LyricsSlide {
  /** Rótulo da seção, ex.: "Verso 1", "Refrão" (opcional). */
  section?: string;
  /** Linhas do slide, já quebradas no limite de caracteres. */
  lines: string[];
}

const DEFAULT_MAX_LINES = 2;
const DEFAULT_MAX_CHARS = 42;

/** Marcador explícito: [Refrão], (Ponte), [Verso 1]: etc. */
const BRACKET_MARKER = /^[\[(]\s*([^\])]+?)\s*[\])]\s*[:\-–—]?\s*$/;

/**
 * Nomes de seção conhecidos (forma dobrada, sem acento) aceitos como
 * marcador "solto" na linha — sozinhos, com ":" ou com "-" no fim.
 * Nome livre só vira seção entre colchetes/parênteses: uma linha de
 * letra como "Ele disse:" nunca é confundida com marcador.
 */
const KNOWN_SECTIONS = new Set([
  "intro",
  "introducao",
  "abertura",
  "verso",
  "verse",
  "estrofe",
  "pre-refrao",
  "pre refrao",
  "prerefrao",
  "pre-chorus",
  "pre chorus",
  "refrao",
  "chorus",
  "coro",
  "ponte",
  "bridge",
  "coro final",
  "refrao final",
  "final",
  "outro",
  "instrumental",
  "solo",
  "espontaneo",
  "spontaneous",
  "ministerio",
]);

/**
 * Se a linha é um marcador de seção, devolve o nome normalizado;
 * senão, null (é linha de letra).
 */
function sectionMarker(line: string): string | null {
  const bracket = line.match(BRACKET_MARKER);
  if (bracket) {
    const name = bracket[1].trim();
    // Colchete com frase longa é letra (ex.: backing vocal), não seção.
    if (name.length <= 40 && name.split(/\s+/).length <= 5) {
      return normalizeSectionName(name);
    }
    return null;
  }

  // "Refrão:", "Verso 1 -", "Pré-refrão" sozinho: o candidato (sem o
  // separador final) precisa ser um nome de seção conhecido, com
  // número opcional ("verso 2", "verso2", "v1", "c").
  const candidate = line.replace(/\s*[:\-–—]\s*$/, "").trim();
  const folded = foldText(candidate);
  if (KNOWN_SECTIONS.has(folded)) return normalizeSectionName(candidate);

  const numbered = folded.match(/^(.+?)\s+(\d+)$/);
  if (numbered && KNOWN_SECTIONS.has(numbered[1])) {
    return normalizeSectionName(candidate);
  }
  const glued = folded.match(
    /^(verso|verse|estrofe|refrao|chorus|coro|ponte|bridge|intro)(\d+)$/,
  );
  if (glued) return normalizeSectionName(`${glued[1]} ${glued[2]}`);
  if (/^[vrcp]\d*$/.test(folded)) return normalizeSectionName(candidate);

  return null;
}

interface LyricsBlock {
  section?: string;
  /** true quando um marcador introduziu este bloco diretamente. */
  marked: boolean;
  lines: string[];
}

/**
 * Quebra a letra colada em slides. Blocos separados por linha em
 * branco (ou por marcador de seção) nunca se fundem; dentro do bloco,
 * os slides respeitam `maxLinesPerSlide` e cada linha respeita
 * `maxCharsPerLine` (quebrada com splitLongLine quando passa).
 */
export function lyricsToSlides(
  raw: string,
  options: LyricsSlidesOptions = {},
): LyricsSlide[] {
  const positiveInt = (value: number | undefined, fallback: number) =>
    value !== undefined && Number.isFinite(value)
      ? Math.max(1, Math.floor(value))
      : fallback;
  const maxLines = positiveInt(options.maxLinesPerSlide, DEFAULT_MAX_LINES);
  const maxChars = positiveInt(options.maxCharsPerLine, DEFAULT_MAX_CHARS);
  const detectChorus = options.detectRepeatedChorus ?? true;

  // 1) Blocos: linha em branco ou marcador fecha o bloco atual. O
  // marcador define a seção corrente, herdada pelos blocos seguintes
  // até o próximo marcador (mesma regra de parseLyrics).
  const blocks: LyricsBlock[] = [];
  let section: string | undefined;
  let current: LyricsBlock | null = null;

  const flush = () => {
    if (current && current.lines.length > 0) blocks.push(current);
    current = null;
  };

  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) {
      flush();
      continue;
    }
    const marker = sectionMarker(line);
    if (marker !== null) {
      flush();
      section = marker;
      current = { section, marked: true, lines: [] };
      continue;
    }
    if (!current) current = { section, marked: false, lines: [] };
    current.lines.push(line);
  }
  flush();

  // 2) Refrão repetido: bloco sem marcador e sem seção, idêntico
  // (foldText: caixa/acento/espaço não contam) a um bloco anterior,
  // ganha o rótulo "Refrão". Só a repetição é rotulada — a primeira
  // ocorrência fica como estava, sem reescrever o passado.
  if (detectChorus) {
    const seen = new Set<string>();
    for (const block of blocks) {
      const key = block.lines.map(foldText).join("\n");
      if (!block.marked && !block.section && seen.has(key)) {
        block.section = "Refrão";
      }
      seen.add(key);
    }
  }

  // 3) Slides: quebra linha longa e agrupa de `maxLines` em `maxLines`,
  // sem atravessar a fronteira do bloco.
  const slides: LyricsSlide[] = [];
  for (const block of blocks) {
    const lines = block.lines.flatMap((line) =>
      line.length > maxChars ? splitLongLine(line, maxChars) : [line],
    );
    for (let index = 0; index < lines.length; index += maxLines) {
      slides.push({
        section: block.section,
        lines: lines.slice(index, index + maxLines),
      });
    }
  }
  return slides;
}

/**
 * Slides → frases do LouvorPro: uma frase (uma tela) por slide, com
 * as linhas unidas por quebra de linha no texto da frase.
 */
export function slidesToPhrases(slides: LyricsSlide[]): Phrase[] {
  return slides
    .filter((slide) => slide.lines.some((line) => line.trim()))
    .map((slide) => ({
      id: newId("frase"),
      text: slide.lines.join("\n"),
      section: slide.section,
    }));
}

/** Letra colada direto para frases em slides (composição dos dois). */
export function pastedLyricsToPhrases(
  raw: string,
  options: LyricsSlidesOptions = {},
): Phrase[] {
  return slidesToPhrases(lyricsToSlides(raw, options));
}
