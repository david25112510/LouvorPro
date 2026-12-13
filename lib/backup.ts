import { z } from "zod";
import {
  clampSettings,
  parseSetlist,
  parseSongs,
  settingsSchema,
  setlistSchema,
  songsSchema,
} from "./schemas";
import { pruneSetlist } from "./setlist";
import type { Settings, Song } from "./types";

/**
 * Backup/restauração local em JSON versionado.
 *
 * Exportar gera um arquivo que o operador guarda onde quiser (pendrive,
 * nuvem pessoal); importar valida o arquivo inteiro antes de substituir
 * qualquer coisa — arquivo inválido não toca nos dados atuais.
 */

export const BACKUP_APP = "louvorpro";
/**
 * Versão atual do backup. A v2 (Fase 5) carrega os campos completos da
 * biblioteca; backups v1 continuam importáveis — as músicas ganham os
 * padrões seguros na leitura (lib/schemas.ts), sem perda.
 */
export const BACKUP_VERSION = 2;
export const SUPPORTED_BACKUP_VERSIONS = [1, 2] as const;

export interface BackupData {
  songs: Song[];
  setlist: string[];
  settings: Settings;
}

export interface BackupFile extends BackupData {
  app: typeof BACKUP_APP;
  version: typeof BACKUP_VERSION;
  exportedAt: string;
}

const backupSchema = z.object({
  app: z.literal(BACKUP_APP),
  version: z.union([z.literal(1), z.literal(2)]),
  exportedAt: z.string().max(40),
  songs: songsSchema,
  setlist: setlistSchema,
  settings: settingsSchema,
});

export function createBackup(
  data: BackupData,
  exportedAt: string = new Date().toISOString(),
): BackupFile {
  const songs = parseSongs(data.songs);
  return {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    exportedAt,
    songs,
    setlist: pruneSetlist(parseSetlist(data.setlist), songs),
    settings: clampSettings(data.settings),
  };
}

export function serializeBackup(
  data: BackupData,
  exportedAt?: string,
): string {
  return JSON.stringify(createBackup(data, exportedAt), null, 2);
}

export type BackupParseResult =
  | { ok: true; data: BackupData; exportedAt: string }
  | { ok: false; error: string };

/** Valida o conteúdo de um arquivo de backup (texto JSON ou objeto). */
export function parseBackup(input: string | unknown): BackupParseResult {
  let value: unknown = input;
  if (typeof input === "string") {
    try {
      value = JSON.parse(input);
    } catch {
      return {
        ok: false,
        error: "Este arquivo não é um backup válido do LouvorPro (JSON ilegível).",
      };
    }
  }

  if (!value || typeof value !== "object") {
    return { ok: false, error: "Este arquivo não é um backup do LouvorPro." };
  }
  const raw = value as Record<string, unknown>;
  if (raw.app !== BACKUP_APP) {
    return { ok: false, error: "Este arquivo não é um backup do LouvorPro." };
  }
  if (
    raw.version !== 1 &&
    raw.version !== BACKUP_VERSION
  ) {
    return {
      ok: false,
      error: `Versão de backup não suportada (${String(raw.version)}). Atualize o LouvorPro e tente de novo.`,
    };
  }

  const parsed = backupSchema.safeParse(value);
  if (!parsed.success) {
    return {
      ok: false,
      error:
        "O backup está incompleto ou corrompido (músicas, setlist ou preferências inválidos). Nada foi alterado.",
    };
  }

  const songs = parseSongs(parsed.data.songs);
  return {
    ok: true,
    exportedAt: parsed.data.exportedAt,
    data: {
      songs,
      setlist: pruneSetlist(parseSetlist(parsed.data.setlist), songs),
      settings: clampSettings(parsed.data.settings),
    },
  };
}

export function backupFileName(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `louvorpro-backup-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}.json`;
}
