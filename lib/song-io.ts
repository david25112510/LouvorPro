import { z } from "zod";
import {
  createSong,
  duplicateKey,
  formatArrangement,
  formatDuration,
  parseArrangement,
  parseCommaList,
  parseDuration,
  withHistory,
} from "./library";
import { newId, parseLyrics, phrasesToLyrics } from "./lyrics";
import { verifyFileChecksum, withFileChecksum } from "./recovery";
import { parseSongs, songsSchema } from "./schemas";
import type { Song } from "./types";

/**
 * Importação/exportação de músicas (Fase 5).
 *
 * Formato próprio versionado em JSON (música individual ou biblioteca)
 * e texto legível que volta pela importação de texto. Só entra conteúdo
 * fornecido pelo usuário (colar ou arquivo dele) — nada é baixado de
 * site nenhum (D9/D14). Importar nunca sobrescreve em silêncio: a tela
 * mostra a prévia, sinaliza duplicadas e o usuário escolhe importar só
 * as novas ou todas como cópias com ids novos.
 */

export const SONG_FILE_APP = "louvorpro";
export const SONG_FILE_VERSION = 1;

export interface SongFile {
  app: typeof SONG_FILE_APP;
  kind: "musica" | "biblioteca";
  version: typeof SONG_FILE_VERSION;
  exportedAt: string;
  songs: Song[];
  /** Soma de verificação do arquivo (Fase 19; ausente em arquivo antigo). */
  checksum: string;
}

const songFileSchema = z.object({
  app: z.literal(SONG_FILE_APP),
  kind: z.enum(["musica", "biblioteca"]),
  version: z.literal(SONG_FILE_VERSION),
  exportedAt: z.string().max(40),
  songs: songsSchema,
});

export function createSongFile(
  songs: readonly Song[],
  kind: SongFile["kind"],
  exportedAt: string = new Date().toISOString(),
): SongFile {
  return withFileChecksum({
    app: SONG_FILE_APP,
    kind,
    version: SONG_FILE_VERSION,
    exportedAt,
    songs: parseSongs([...songs]),
  }) as SongFile;
}

export function serializeSongFile(
  songs: readonly Song[],
  kind: SongFile["kind"],
  exportedAt?: string,
): string {
  return JSON.stringify(createSongFile(songs, kind, exportedAt), null, 2);
}

export type SongImportResult =
  | { ok: true; songs: Song[]; source: "json" | "texto" }
  | { ok: false; error: string };

/** Valida um arquivo JSON de música/biblioteca (texto ou objeto). */
export function parseSongFile(input: string | unknown): SongImportResult {
  let value: unknown = input;
  if (typeof input === "string") {
    try {
      value = JSON.parse(input);
    } catch {
      return {
        ok: false,
        error: "Este arquivo não é um JSON válido do LouvorPro.",
      };
    }
  }
  if (!value || typeof value !== "object") {
    return { ok: false, error: "Este arquivo não é uma exportação do LouvorPro." };
  }
  const raw = value as Record<string, unknown>;
  if (raw.app !== SONG_FILE_APP || !("songs" in raw)) {
    return {
      ok: false,
      error:
        "Este arquivo não é uma exportação de música/biblioteca do LouvorPro. " +
        "Para restaurar tudo (setlist e preferências), use Importar backup.",
    };
  }
  if (raw.version !== SONG_FILE_VERSION) {
    return {
      ok: false,
      error: `Versão de arquivo não suportada (${String(raw.version)}). Atualize o LouvorPro e tente de novo.`,
    };
  }
  // Fase 19: soma presente e errada = arquivo adulterado/corrompido.
  if (verifyFileChecksum(raw) === false) {
    return {
      ok: false,
      error:
        "A soma de verificação deste arquivo não confere: ele está corrompido ou foi alterado depois de exportado. Nada foi importado.",
    };
  }
  const parsed = songFileSchema.safeParse(value);
  if (!parsed.success) {
    return {
      ok: false,
      error: "O arquivo está incompleto ou corrompido. Nada foi importado.",
    };
  }
  const songs = parseSongs(parsed.data.songs);
  if (songs.length === 0) {
    return { ok: false, error: "O arquivo não contém nenhuma música válida." };
  }
  return { ok: true, songs, source: "json" };
}

// ---- Texto legível (exporta e importa de volta) ----

const META_LABELS: Record<string, string> = {
  titulo: "title",
  "titulo alternativo": "alternateTitle",
  artista: "artist",
  interprete: "artist",
  ministerio: "artist",
  compositores: "composers",
  autores: "composers",
  album: "album",
  ano: "year",
  idioma: "language",
  tom: "musicalKey",
  bpm: "bpm",
  compasso: "timeSignature",
  duracao: "durationSec",
  etiquetas: "tags",
  tags: "tags",
  categorias: "categories",
  observacoes: "notes",
  ccli: "ccli",
  "codigo interno": "ccli",
  direitos: "copyright",
  "direitos autorais": "copyright",
  fonte: "lyricsSource",
  "fonte da letra": "lyricsSource",
  "ordem de execucao": "arrangement",
  ordem: "arrangement",
};

function foldLabel(label: string): string {
  return label
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

/** Música em texto legível: cabeçalho de metadados + letra com seções. */
export function songToText(song: Song): string {
  const lines: string[] = [`Título: ${song.title}`];
  const add = (label: string, value?: string) => {
    if (value) lines.push(`${label}: ${value}`);
  };
  add("Título alternativo", song.alternateTitle);
  add("Artista", song.artist);
  add("Compositores", song.composers.join(", ") || undefined);
  add("Álbum", song.album);
  add("Ano", song.year ? String(song.year) : undefined);
  add("Idioma", song.language !== "pt-BR" ? song.language : undefined);
  add("Tom", song.musicalKey);
  add("BPM", song.bpm ? String(song.bpm) : undefined);
  add("Compasso", song.timeSignature);
  add("Duração", formatDuration(song.durationSec) || undefined);
  add("Etiquetas", song.tags.join(", ") || undefined);
  add("Categorias", song.categories.join(", ") || undefined);
  add("CCLI", song.ccli);
  add("Direitos autorais", song.copyright);
  add("Fonte da letra", song.lyricsSource);
  add(
    "Ordem de execução",
    song.arrangement.length ? formatArrangement(song.arrangement) : undefined,
  );
  add("Observações", song.notes);
  lines.push("", phrasesToLyrics(song.phrases));
  return lines.join("\n");
}

/** Biblioteca em texto: músicas separadas por uma linha de "=". */
export function libraryToText(songs: readonly Song[]): string {
  return songs.map(songToText).join("\n\n================================\n\n");
}

function parseTextSongBlock(block: string, fallbackTitle?: string): Song | null {
  const lines = block.split(/\r?\n/);
  const meta: Record<string, string> = {};
  let index = 0;
  // Cabeçalho: linhas "Rótulo: valor" reconhecidas, até a primeira
  // linha que não é metadado (seção, letra ou vazia após o cabeçalho).
  while (index < lines.length) {
    const line = lines[index].trim();
    if (!line) {
      index += 1;
      if (Object.keys(meta).length > 0) break;
      continue;
    }
    const match = line.match(/^([^:]{2,30}):\s*(.+)$/);
    const field = match ? META_LABELS[foldLabel(match[1])] : undefined;
    if (!match || !field) break;
    meta[field] = match[2].trim();
    index += 1;
  }
  let lyricsText = lines.slice(index).join("\n").trim();
  let title = meta.title ?? "";
  if (!title) {
    // Sem cabeçalho: primeira linha vira título, o resto é a letra.
    const lyricLines = lyricsText.split("\n");
    const first = lyricLines.findIndex((line) => line.trim());
    if (first >= 0 && lyricLines.length > first + 1) {
      title = lyricLines[first].trim().replace(/^\[(.+)\]$/, "$1");
      lyricsText = lyricLines.slice(first + 1).join("\n").trim();
    }
  }
  if (!title) title = fallbackTitle?.trim() ?? "";
  const phrases = parseLyrics(lyricsText);
  if (!title || phrases.length === 0) return null;
  const now = new Date().toISOString();
  return createSong(
    {
      title: title.slice(0, 500),
      alternateTitle: meta.alternateTitle,
      artist: meta.artist,
      composers: meta.composers ? parseCommaList(meta.composers) : [],
      album: meta.album,
      year: meta.year ? Number(meta.year) || undefined : undefined,
      language: meta.language ?? "pt-BR",
      musicalKey: meta.musicalKey,
      bpm: meta.bpm ? Number(meta.bpm) || undefined : undefined,
      timeSignature: meta.timeSignature,
      durationSec: meta.durationSec
        ? parseDuration(meta.durationSec)
        : undefined,
      tags: meta.tags ? parseCommaList(meta.tags) : [],
      categories: meta.categories ? parseCommaList(meta.categories) : [],
      notes: meta.notes,
      ccli: meta.ccli,
      copyright: meta.copyright,
      lyricsSource: meta.lyricsSource,
      arrangement: meta.arrangement
        ? parseArrangement(meta.arrangement)
        : [],
      phrases,
      history: [{ at: now, summary: "Importada de texto" }],
    },
    now,
  );
}

/**
 * Importa texto colado ou .txt: uma música (com ou sem cabeçalho) ou a
 * biblioteca exportada em texto (blocos separados por linha de "=").
 */
export function parseSongText(
  text: string,
  fallbackTitle?: string,
): SongImportResult {
  const blocks = text
    .split(/^\s*={8,}\s*$/m)
    .map((block) => block.trim())
    .filter(Boolean);
  const songs = blocks
    .map((block, index) =>
      parseTextSongBlock(block, index === 0 ? fallbackTitle : undefined),
    )
    .filter((song): song is Song => Boolean(song));
  if (songs.length === 0) {
    return {
      ok: false,
      error:
        "Não encontrei música neste texto. Cole a letra com um título " +
        "(primeira linha ou \"Título: …\") e pelo menos uma frase.",
    };
  }
  return { ok: true, songs, source: "texto" };
}

/**
 * Prepara a importação confirmada: ids sempre novos (nunca sobrescreve
 * música existente), duplicadas puladas ou trazidas como cópia conforme
 * a escolha do usuário, histórico marcado como importação.
 */
export function prepareImport(
  imported: readonly Song[],
  existing: readonly Song[],
  mode: "somente-novas" | "todas-como-copia",
  now: string = new Date().toISOString(),
): { songs: Song[]; skipped: Song[] } {
  const existingKeys = new Set(existing.map(duplicateKey));
  const seenKeys = new Set<string>();
  const songs: Song[] = [];
  const skipped: Song[] = [];
  for (const song of imported) {
    const key = duplicateKey(song);
    const duplicate = existingKeys.has(key) || seenKeys.has(key);
    seenKeys.add(key);
    if (duplicate && mode === "somente-novas") {
      skipped.push(song);
      continue;
    }
    const prepared = withHistory(
      {
        ...song,
        id: newId("musica"),
        title:
          duplicate && mode === "todas-como-copia"
            ? `${song.title} (cópia)`.slice(0, 500)
            : song.title,
        phrases: song.phrases.map((phrase) => ({
          ...phrase,
          id: newId("frase"),
        })),
        archived: false,
        deletedAt: undefined,
        createdAt: now,
        updatedAt: now,
      },
      "Importada para a biblioteca",
      now,
    );
    songs.push(prepared);
  }
  return { songs, skipped };
}

export function songFileName(song: Song, extension: "json" | "txt"): string {
  const slug =
    song.title
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "musica";
  return `louvorpro-${slug}.${extension}`;
}

export function libraryFileName(
  extension: "json" | "txt",
  date: Date = new Date(),
): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `louvorpro-biblioteca-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}.${extension}`;
}
