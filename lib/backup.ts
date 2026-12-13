import { z } from "zod";
import {
  clampSettings,
  parseServices,
  parseSetlist,
  parseSongs,
  servicesSchema,
  settingsSchema,
  setlistSchema,
  songsSchema,
} from "./schemas";
import { deriveSetlist, ensureServices } from "./service-plan";
import { pruneSetlist } from "./setlist";
import type { ServicePlan, Settings, Song } from "./types";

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
 * biblioteca; a v3 (Fase 6) carrega os cultos/modelos/histórico; a v4
 * (Fase 8) carrega os temas personalizados e as seleções de tema
 * (padrão/música/culto/item) dentro das preferências e dos registros;
 * a v5 (Fase 9) carrega a configuração de áudio reativo nas
 * preferências (dispositivo escolhido incluído — em outro computador
 * ele pode não existir e o operador cai para o padrão com aviso);
 * a v6 (Fase 10) carrega os dados pessoais da Bíblia nas preferências
 * (favoritos/histórico/marcadores/anotações/listas/versículo do dia e
 * o cadastro das traduções importadas — o texto importado fica só no
 * computador de origem e é reimportado no destino); a v7 (Fase 11)
 * carrega a configuração do retorno do palco nas preferências
 * (layout, mensagens prontas e duração do aviso — a mensagem ao vivo
 * e o cronômetro são do culto, não entram no backup); a v8 (Fase 12)
 * carrega a preferência do controle remoto (ligado/papel padrão/
 * duração da sessão — dispositivos pareados, códigos e tokens são do
 * servidor e NUNCA entram no backup, por segurança); a v9 (Fase 13)
 * carrega a configuração da transmissão nas preferências (modo,
 * lower-third, aviso/espera e áreas seguras — a contagem ao vivo é
 * do culto e não entra no backup); a v10 (Fase 14) carrega a
 * preferência de offline/sincronização nas preferências (sync
 * automática e tamanho do histórico — fila pendente, histórico,
 * metadados de sync e modo culto são deste aparelho e NUNCA entram
 * no backup: restaurar em outro computador não pode fingir que
 * alterações pendentes já subiram).
 * Backups v1–v9 continuam importáveis — os campos novos ganham os
 * padrões seguros na leitura (lib/schemas.ts), o themeIndex legado
 * migra para themeId e o setlist vira um culto sem data, sem perda.
 * Arquivo de mídia local de tema nunca entra no backup (fica só neste
 * navegador); o tema guarda o nome para reenviar depois de restaurar.
 */
export const BACKUP_VERSION = 10;
export const SUPPORTED_BACKUP_VERSIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;

export interface BackupData {
  songs: Song[];
  setlist: string[];
  settings: Settings;
  services: ServicePlan[];
  activeServiceId: string | null;
  /** Backup antigo sem dados da Bíblia: importar preserva os atuais. */
  bibleAbsent?: boolean;
  /** Backup antigo sem retorno do palco: importar preserva o atual. */
  stageAbsent?: boolean;
  /** Backup antigo sem controle remoto: importar preserva o atual. */
  remoteAbsent?: boolean;
  /** Backup antigo sem transmissão: importar preserva a atual. */
  streamAbsent?: boolean;
  /** Backup antigo sem offline/sync: importar preserva o atual. */
  syncAbsent?: boolean;
}

export interface BackupFile extends BackupData {
  app: typeof BACKUP_APP;
  version: typeof BACKUP_VERSION;
  exportedAt: string;
}

const backupSchema = z.object({
  app: z.literal(BACKUP_APP),
  version: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5), z.literal(6), z.literal(7), z.literal(8), z.literal(9), z.literal(10)]),
  exportedAt: z.string().max(40),
  songs: songsSchema,
  setlist: setlistSchema,
  settings: settingsSchema,
  services: servicesSchema.optional().default([]),
  activeServiceId: z
    .string()
    .min(1)
    .max(120)
    .nullish()
    .transform((value) => value ?? null),
});

export function createBackup(
  data: BackupData,
  exportedAt: string = new Date().toISOString(),
): BackupFile {
  const songs = parseSongs(data.songs);
  const { services, activeServiceId } = ensureServices({
    services: parseServices(data.services),
    activeServiceId: data.activeServiceId,
    setlist: data.setlist,
    songs,
  });
  const active = services.find((service) => service.id === activeServiceId);
  return {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    exportedAt,
    songs,
    // Espelho legado do culto ativo (backup antigo lê o setlist).
    setlist: active
      ? deriveSetlist(active, songs)
      : pruneSetlist(parseSetlist(data.setlist), songs),
    settings: clampSettings(data.settings),
    services,
    activeServiceId,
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
  if (!(SUPPORTED_BACKUP_VERSIONS as readonly unknown[]).includes(raw.version)) {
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
  // Backup v1/v2 (sem cultos): o setlist vira culto sem data.
  const { services, activeServiceId } = ensureServices({
    services: parseServices(parsed.data.services),
    activeServiceId: parsed.data.activeServiceId,
    setlist: parsed.data.setlist,
    songs,
  });
  const active = services.find((service) => service.id === activeServiceId);
  const rawSettings =
    raw.settings && typeof raw.settings === "object"
      ? (raw.settings as Record<string, unknown>)
      : null;
  return {
    ok: true,
    exportedAt: parsed.data.exportedAt,
    data: {
      bibleAbsent: !(rawSettings && "bible" in rawSettings),
      stageAbsent: !(rawSettings && "stageMonitor" in rawSettings),
      remoteAbsent: !(rawSettings && "remote" in rawSettings),
      streamAbsent: !(rawSettings && "stream" in rawSettings),
      syncAbsent: !(rawSettings && "sync" in rawSettings),
      songs,
      setlist: active
        ? deriveSetlist(active, songs)
        : pruneSetlist(parseSetlist(parsed.data.setlist), songs),
      settings: clampSettings(parsed.data.settings),
      services,
      activeServiceId,
    },
  };
}

export function backupFileName(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `louvorpro-backup-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}.json`;
}
