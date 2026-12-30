import { createSong } from "./library";
import { newId, normalizeSectionName } from "./lyrics";
import type { Phrase, Song } from "./types";

/**
 * Cifras para músicos (D34): formato ChordPro simples, reimplementado
 * do zero a partir da especificação pública do formato (diretivas
 * {title:}, {artist:}, {key:} e acordes inline [G]palavra).
 *
 * A cifra mora na frase (`Phrase.chords`, a linha ChordPro inteira) e
 * só é exibida no retorno de palco e, quando o operador liga, na
 * letra no celular — nunca no telão principal nem na transmissão
 * (isolamento provado em tests/chords.test.ts, como a mensagem de
 * palco da D20). Transpor é operação de exibição: devolve texto novo
 * e nunca altera a música salva.
 */

const SHARP_NOTES = [
  "C",
  "C#",
  "D",
  "D#",
  "E",
  "F",
  "F#",
  "G",
  "G#",
  "A",
  "A#",
  "B",
] as const;

const FLAT_NOTES = [
  "C",
  "Db",
  "D",
  "Eb",
  "E",
  "F",
  "Gb",
  "G",
  "Ab",
  "A",
  "Bb",
  "B",
] as const;

const NOTE_INDEX: Record<string, number> = {
  C: 0,
  "B#": 0,
  "C#": 1,
  Db: 1,
  D: 2,
  "D#": 3,
  Eb: 3,
  E: 4,
  Fb: 4,
  "E#": 5,
  F: 5,
  "F#": 6,
  Gb: 6,
  G: 7,
  "G#": 8,
  Ab: 8,
  A: 9,
  "A#": 10,
  Bb: 10,
  B: 11,
  Cb: 11,
};

/**
 * Um acorde válido: nota raiz (A–G com #/b opcional), qualidade livre
 * (m, maj7, 7, sus4, dim, aug, add9, 7M, ø…) e baixo opcional após "/"
 * (ex.: G/B, D/F#). "N.C." (sem acorde) também é aceito.
 */
const CHORD_PATTERN =
  /^([A-G](?:#|b)?)([^/\s]*?)(?:\/([A-G](?:#|b)?))?$/;

export function isChordToken(token: string): boolean {
  const cleaned = token.trim();
  if (!cleaned) return false;
  if (/^n\.?c\.?$/i.test(cleaned)) return true;
  const match = cleaned.match(CHORD_PATTERN);
  if (!match) return false;
  // Qualidade não pode conter letras que a transformem em palavra
  // comum entre colchetes (ex.: [Refrão] não é acorde — "R" nem é
  // nota; [Deus] teria qualidade "eus", recusada aqui).
  const quality = match[2] ?? "";
  return /^[0-9a-zA-Z#°ø+\-()]*$/.test(quality) && !/[eE][uU]/.test(quality)
    ? isPlausibleQuality(quality)
    : false;
}

function isPlausibleQuality(quality: string): boolean {
  if (!quality) return true;
  // Qualidades reais: m, min, maj, M, dim, aug, sus, add, números,
  // alterações (#5, b9), parênteses. Palavra comum ("eus", "mundo")
  // não casa com nenhum destes pedaços conhecidos.
  return /^(m|min|maj|M|dim|aug|sus|add|ø|°|\+|-|[0-9]|#|b|\(|\))+$/.test(
    quality,
  );
}

function transposeNote(note: string, semitones: number, preferFlats: boolean): string {
  const index = NOTE_INDEX[note];
  if (index === undefined) return note;
  const next = ((index + semitones) % 12 + 12) % 12;
  return (preferFlats ? FLAT_NOTES : SHARP_NOTES)[next];
}

/**
 * Transpõe um acorde (ex.: "Bb7M" +2 → "C7M"; "G/B" +2 → "A/C#").
 * Token que não é acorde volta intacto. `preferFlats` segue a grafia
 * de origem quando não informado (acorde com bemol continua bemol).
 */
export function transposeChord(
  chord: string,
  semitones: number,
  preferFlats?: boolean,
): string {
  const steps = Math.trunc(semitones);
  if (steps === 0 || !isChordToken(chord)) return chord;
  const match = chord.trim().match(CHORD_PATTERN);
  if (!match) return chord;
  const flats = preferFlats ?? chord.includes("b");
  const root = transposeNote(match[1], steps, flats);
  const bass = match[3]
    ? `/${transposeNote(match[3], steps, flats)}`
    : "";
  return `${root}${match[2] ?? ""}${bass}`;
}

/** Transpõe todos os acordes inline de uma linha ChordPro. */
export function transposeChordLine(line: string, semitones: number): string {
  if (Math.trunc(semitones) === 0) return line;
  return line.replace(/\[([^\]]+)\]/g, (whole, token: string) =>
    isChordToken(token) ? `[${transposeChord(token, semitones)}]` : whole,
  );
}

/** Transpõe o tom cadastrado (ex.: "Bb" +2 → "C"; "F#m" -1 → "Fm"). */
export function transposeKey(
  musicalKey: string | undefined,
  semitones: number,
): string | undefined {
  if (!musicalKey?.trim()) return musicalKey;
  return transposeChord(musicalKey.trim(), semitones);
}

/** Letra limpa de uma linha ChordPro (sem os acordes inline). */
export function stripChords(line: string): string {
  return line
    .replace(/\[([^\]]+)\]/g, (whole, token: string) =>
      isChordToken(token) ? "" : whole,
    )
    .replace(/\s+/g, " ")
    .trim();
}

/** A linha tem pelo menos um acorde inline válido? */
export function hasChords(line: string | undefined): boolean {
  if (!line) return false;
  for (const match of line.matchAll(/\[([^\]]+)\]/g)) {
    if (isChordToken(match[1])) return true;
  }
  return false;
}

/**
 * Linha de cifra para exibição ao músico: acordes sobre a palavra,
 * em texto monoespaçado de duas linhas (acordes / letra alinhada).
 * Determinística e testável; a interface só renderiza.
 */
export function chordLineForDisplay(
  line: string,
  semitones = 0,
): { chords: string; lyrics: string } {
  const transposed = transposeChordLine(line, semitones);
  let chords = "";
  let lyrics = "";
  let rest = transposed;
  while (rest.length > 0) {
    const open = rest.indexOf("[");
    if (open < 0) {
      lyrics += rest;
      break;
    }
    const close = rest.indexOf("]", open);
    if (close < 0) {
      lyrics += rest;
      break;
    }
    const token = rest.slice(open + 1, close);
    lyrics += rest.slice(0, open);
    if (isChordToken(token)) {
      // Alinha o acorde sobre a posição atual da letra.
      while (chords.length < lyrics.length) chords += " ";
      chords += token;
    } else {
      lyrics += rest.slice(open, close + 1);
    }
    rest = rest.slice(close + 1);
  }
  return { chords: chords.replace(/\s+$/, ""), lyrics: lyrics.trimEnd() };
}

// ---------------------------------------------------------- ChordPro

export interface ChordProSong {
  title: string;
  artist?: string;
  composers: string[];
  musicalKey?: string;
  album?: string;
  ccli?: string;
  copyright?: string;
  phrases: Phrase[];
}

const DIRECTIVE_PATTERN = /^\s*\{\s*([a-zA-Z_]+)\s*(?::\s*(.*?))?\s*\}\s*$/;
const SECTION_DIRECTIVES: Record<string, string> = {
  start_of_verse: "Verso",
  sov: "Verso",
  start_of_chorus: "Refrão",
  soc: "Refrão",
  start_of_bridge: "Ponte",
  sob: "Ponte",
  start_of_intro: "Introdução",
  start_of_outro: "Coro final",
  start_of_prechorus: "Pré-refrão",
  start_of_tab: "Instrumental",
};

export const MAX_CHORDPRO_CHARS = 2_000_000;

/**
 * Lê um arquivo ChordPro (.cho/.chordpro/.txt com diretivas).
 * Devolve null quando não parece ChordPro (sem diretiva nem acorde
 * inline) — quem chama decide a mensagem. Seções vêm de
 * {start_of_chorus}…{end_of_chorus} ou de marcadores [Refrão] em
 * linha própria (sem acorde válido dentro).
 */
export function parseChordPro(text: string): ChordProSong | null {
  if (!text || text.length > MAX_CHORDPRO_CHARS) return null;
  const meta: Record<string, string> = {};
  const phrases: Phrase[] = [];
  let section: string | undefined;
  let sawDirective = false;
  let sawChord = false;
  let verseCount = 0;

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;

    const directive = line.match(DIRECTIVE_PATTERN);
    if (directive) {
      sawDirective = true;
      const name = directive[1].toLowerCase();
      const value = (directive[2] ?? "").trim();
      if (SECTION_DIRECTIVES[name]) {
        section = SECTION_DIRECTIVES[name];
        if (section === "Verso") {
          verseCount += 1;
          if (verseCount > 1) section = `Verso ${verseCount}`;
        }
        if (value) section = normalizeSectionName(value);
        continue;
      }
      if (name.startsWith("end_of_") || /^eo[vcbi]$/.test(name)) {
        section = undefined;
        continue;
      }
      if (name === "comment" || name === "c" || name === "highlight") {
        continue;
      }
      meta[name] = value;
      continue;
    }

    // Marcador de seção em linha própria: [Refrão], [Verso 2]…
    const marker = line.match(/^\[([^\]]+)\]:?$/);
    if (marker && !isChordToken(marker[1])) {
      section = normalizeSectionName(marker[1]);
      continue;
    }

    if (hasChords(line)) sawChord = true;
    const lyrics = stripChords(line);
    if (!lyrics && !hasChords(line)) continue;
    phrases.push({
      id: newId("frase"),
      text: lyrics || line,
      section,
      ...(hasChords(line) ? { chords: line } : {}),
    });
    if (phrases.length > 2000) break;
  }

  if (!sawDirective && !sawChord) return null;
  if (phrases.length === 0) return null;

  const composers = (meta.composer ?? meta.author ?? "")
    .split(/[,;]/)
    .map((name) => name.trim())
    .filter(Boolean);
  return {
    title: (meta.title ?? meta.t ?? "Música importada (ChordPro)").slice(0, 500),
    artist: (meta.artist ?? meta.subtitle ?? meta.st) || undefined,
    composers,
    musicalKey: (meta.key ?? meta.k) || undefined,
    album: meta.album || undefined,
    ccli: meta.ccli || undefined,
    copyright: meta.copyright || undefined,
    phrases,
  };
}

/** ChordPro lido → música da biblioteca (prévia/importação). */
export function chordProToSong(
  parsed: ChordProSong,
  now: string = new Date().toISOString(),
): Song {
  return createSong(
    {
      title: parsed.title,
      artist: parsed.artist,
      composers: parsed.composers,
      musicalKey: parsed.musicalKey,
      album: parsed.album,
      ccli: parsed.ccli,
      copyright: parsed.copyright,
      lyricsSource: "Importada de arquivo ChordPro",
      phrases: parsed.phrases,
      history: [{ at: now, summary: "Importada de arquivo ChordPro" }],
    },
    now,
  );
}

/** Música → ChordPro (exportação com cifras, para o músico levar). */
export function songToChordPro(song: Song): string {
  const lines: string[] = [`{title: ${song.title}}`];
  if (song.artist) lines.push(`{artist: ${song.artist}}`);
  if (song.composers.length) {
    lines.push(`{composer: ${song.composers.join(", ")}}`);
  }
  if (song.musicalKey) lines.push(`{key: ${song.musicalKey}}`);
  if (song.ccli) lines.push(`{ccli: ${song.ccli}}`);
  lines.push("");
  let lastSection: string | undefined;
  for (const phrase of song.phrases) {
    if (phrase.section && phrase.section !== lastSection) {
      lines.push("", `[${phrase.section}]`);
      lastSection = phrase.section;
    }
    lines.push(phrase.chords ?? phrase.text);
  }
  return lines.join("\n").trimEnd() + "\n";
}
