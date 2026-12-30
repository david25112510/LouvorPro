import { z } from "zod";
import { duplicateKey } from "./library";
import {
  checksumContent,
  verifyFileChecksum,
  withFileChecksum,
  type RestorePointReason,
} from "./recovery";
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
import { localMediaBackupWarning } from "./media-library";
import { pruneSetlist } from "./setlist";
import type {
  BibleSettings,
  CustomTheme,
  ServicePlan,
  Settings,
  Song,
} from "./types";

/**
 * Backup/restauração local em JSON versionado.
 *
 * Exportar gera um arquivo que o operador guarda onde quiser (pendrive,
 * nuvem pessoal); importar valida o arquivo inteiro antes de substituir
 * qualquer coisa — arquivo inválido não toca nos dados atuais.
 *
 * Fase 19 (decisão D28): o backup completo ganha origem e soma de
 * verificação, pré-visualização do conteúdo e escolha entre
 * substituir tudo ou mesclar sem duplicar. Antes de aplicar, a tela
 * cria um ponto de restauração local do estado atual
 * (lib/repository.ts) — restaurar nunca é caminho sem volta.
 * Formato documentado em docs/BACKUP.md.
 */

export const BACKUP_APP = "louvorpro";
export const BACKUP_KIND = "backup-completo";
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
 * alterações pendentes já subiram); a v11 (Fase 19) carrega a
 * preferência de backup/recuperação (lembrete e retenção dos pontos
 * locais — último backup exportado, pontos de restauração e sessão
 * do operador são deste aparelho e NUNCA entram), a origem da
 * exportação e a soma de verificação do arquivo inteiro: arquivo
 * truncado/editado/corrompido é recusado sem tocar nos dados atuais.
 * Backups v1–v10 continuam importáveis (sem soma: a pré-visualização
 * avisa) — os campos novos ganham os padrões seguros na leitura
 * (lib/schemas.ts), o themeIndex legado migra para themeId e o
 * setlist vira um culto sem data, sem perda.
 * Arquivo de mídia local de tema nunca entra no backup (fica só neste
 * navegador); o tema guarda o nome para reenviar depois de restaurar.
 * D33: mídia da biblioteca local (imagem/vídeo) também fica fora (arquivo grande,
 * deste computador) — só a referência do plano viaja, e a
 * pré-visualização/exportação avisa com todas as letras; restaurar
 * neste computador mantém a biblioteca intacta.
 */
export const BACKUP_VERSION = 11;
export const SUPPORTED_BACKUP_VERSIONS = [
  1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11,
] as const;

/** De onde saiu este arquivo (origem declarada no formato v11). */
export type BackupOrigin = "exportacao-manual" | RestorePointReason;

export const BACKUP_ORIGIN_LABELS: Record<BackupOrigin, string> = {
  "exportacao-manual": "Exportação manual pelo painel de backup",
  manual: "Ponto de restauração criado por você",
  "antes-de-restaurar": "Ponto automático de antes de restaurar",
  "antes-de-importar": "Ponto automático de antes de importar/mesclar",
  "antes-de-excluir": "Ponto automático de antes de excluir",
  "antes-de-atualizar": "Ponto automático de antes de atualizar o app",
};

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
  /** Backup antigo sem backup/recuperação: importar preserva o atual. */
  backupAbsent?: boolean;
  /** Backup antigo sem letra no celular: importar preserva o atual. */
  followAbsent?: boolean;
  /** D39: backup antigo sem dados da igreja preserva a chave Pix atual. */
  churchAbsent?: boolean;
}

export interface BackupFile extends BackupData {
  app: typeof BACKUP_APP;
  kind: typeof BACKUP_KIND;
  version: typeof BACKUP_VERSION;
  exportedAt: string;
  origin: BackupOrigin;
  /** Soma FNV-1a 64 do arquivo sem este campo (lib/recovery.ts). */
  checksum: string;
}

const backupSchema = z.object({
  app: z.literal(BACKUP_APP),
  version: z.union([
    z.literal(1),
    z.literal(2),
    z.literal(3),
    z.literal(4),
    z.literal(5),
    z.literal(6),
    z.literal(7),
    z.literal(8),
    z.literal(9),
    z.literal(10),
    z.literal(11),
  ]),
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

/** Teto do arquivo de backup aceito na importação (~25 MB de texto). */
export const MAX_BACKUP_FILE_CHARS = 25_000_000;

export function createBackup(
  data: BackupData,
  exportedAt: string = new Date().toISOString(),
  origin: BackupOrigin = "exportacao-manual",
): BackupFile {
  const songs = parseSongs(data.songs);
  const { services, activeServiceId } = ensureServices({
    services: parseServices(data.services),
    activeServiceId: data.activeServiceId,
    setlist: data.setlist,
    songs,
  });
  const active = services.find((service) => service.id === activeServiceId);
  const payload = {
    app: BACKUP_APP,
    kind: BACKUP_KIND,
    version: BACKUP_VERSION,
    exportedAt,
    origin,
    songs,
    // Espelho legado do culto ativo (backup antigo lê o setlist).
    setlist: active
      ? deriveSetlist(active, songs)
      : pruneSetlist(parseSetlist(data.setlist), songs),
    settings: clampSettings(data.settings),
    services,
    activeServiceId,
  };
  return withFileChecksum(payload) as BackupFile;
}

export function serializeBackup(
  data: BackupData,
  exportedAt?: string,
  origin?: BackupOrigin,
): string {
  return JSON.stringify(createBackup(data, exportedAt, origin), null, 2);
}

/**
 * Impressão só do conteúdo (sem data/origem/soma): dois backups do
 * mesmo estado têm a mesma impressão — é o que evita ponto de
 * restauração duplicado (lib/recovery.ts).
 */
export function backupContentChecksum(data: BackupData): string {
  const file = createBackup(data, new Date(0).toISOString());
  return checksumContent({
    songs: file.songs,
    setlist: file.setlist,
    settings: file.settings,
    services: file.services,
    activeServiceId: file.activeServiceId,
  });
}

export type BackupParseResult =
  | {
      ok: true;
      data: BackupData;
      exportedAt: string;
      version: number;
      origin: BackupOrigin | null;
      /** true = soma confere; null = arquivo antigo sem soma. */
      checksumValid: boolean | null;
    }
  | { ok: false; error: string };

const BACKUP_ORIGINS = Object.keys(BACKUP_ORIGIN_LABELS);

/** Valida o conteúdo de um arquivo de backup (texto JSON ou objeto). */
export function parseBackup(input: string | unknown): BackupParseResult {
  let value: unknown = input;
  if (typeof input === "string") {
    // Saneamento P2-11: teto de tamanho antes de parsear — arquivo
    // gigante/malicioso não trava o operador nem a memória da aba.
    if (input.length > MAX_BACKUP_FILE_CHARS) {
      return {
        ok: false,
        error:
          "Este arquivo é grande demais para ser um backup do LouvorPro. Nada foi alterado.",
      };
    }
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
  // Exportação parcial (biblioteca/culto/tema) tem importação própria;
  // aqui ela seria recusada como corrompida — melhor dizer o caminho.
  if (typeof raw.kind === "string" && raw.kind !== BACKUP_KIND) {
    return {
      ok: false,
      error:
        "Este arquivo é uma exportação parcial do LouvorPro (só biblioteca, só um culto ou só temas), não um backup completo. Use a importação da área correspondente — nada foi alterado.",
    };
  }
  if (!(SUPPORTED_BACKUP_VERSIONS as readonly unknown[]).includes(raw.version)) {
    return {
      ok: false,
      error: `Versão de backup não suportada (${String(raw.version)}). Atualize o LouvorPro e tente de novo.`,
    };
  }
  // Integridade antes de qualquer saneamento: soma presente e errada
  // = arquivo adulterado/corrompido, recusado sem tocar nos dados.
  // Backup v11 sem soma também é recusado (o formato exige); v1–v10
  // não tinham soma e importam com aviso na pré-visualização.
  const checksumValid = verifyFileChecksum(raw);
  if (checksumValid === false || (raw.version === 11 && checksumValid === null)) {
    return {
      ok: false,
      error:
        "A soma de verificação deste backup não confere: o arquivo está corrompido ou foi alterado depois de exportado. Nada foi alterado — use outra cópia do backup.",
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
    version: parsed.data.version,
    origin:
      typeof raw.origin === "string" && BACKUP_ORIGINS.includes(raw.origin)
        ? (raw.origin as BackupOrigin)
        : null,
    checksumValid,
    data: {
      bibleAbsent: !(rawSettings && "bible" in rawSettings),
      stageAbsent: !(rawSettings && "stageMonitor" in rawSettings),
      remoteAbsent: !(rawSettings && "remote" in rawSettings),
      streamAbsent: !(rawSettings && "stream" in rawSettings),
      syncAbsent: !(rawSettings && "sync" in rawSettings),
      backupAbsent: !(rawSettings && "backup" in rawSettings),
      followAbsent: !(rawSettings && "followAlong" in rawSettings),
      churchAbsent: !(rawSettings && "church" in rawSettings),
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

// ------------------------------------------------- pré-visualização

export interface BackupSummary {
  version: number;
  exportedAt: string;
  origin: BackupOrigin | null;
  checksumValid: boolean | null;
  songs: number;
  archivedSongs: number;
  trashedSongs: number;
  services: number;
  templates: number;
  completedServices: number;
  customThemes: number;
  bibleFavorites: number;
  bibleNotes: number;
  bibleLists: number;
  /** Avisos honestos antes de restaurar (mídia local, tradução…). */
  warnings: string[];
}

/** Resumo do backup para a tela mostrar ANTES de qualquer troca. */
export function summarizeBackup(
  parsed: Extract<BackupParseResult, { ok: true }>,
): BackupSummary {
  const { data } = parsed;
  const warnings: string[] = [];
  if (parsed.checksumValid === null) {
    warnings.push(
      "Backup de versão antiga, sem soma de verificação: não dá para conferir se o arquivo foi alterado. Restaure só se você reconhece a origem dele.",
    );
  }
  const themesWithLocalMedia = data.settings.customThemes.filter(
    (theme) => theme.background.mediaName && !theme.background.mediaRef,
  );
  const mediaWarning = localMediaBackupWarning(data.services);
  if (mediaWarning) warnings.push(mediaWarning);
  if (themesWithLocalMedia.length > 0) {
    warnings.push(
      `${themesWithLocalMedia.length} tema(s) usam arquivo de fundo local, que não viaja no backup: depois de restaurar, envie o arquivo de novo no estúdio de temas (o nome fica guardado).`,
    );
  }
  if (!data.bibleAbsent && data.settings.bible.importedTranslations.length > 0) {
    warnings.push(
      "Há tradução bíblica importada cadastrada: o texto dela fica só no computador de origem e precisa ser importado de novo aqui (favoritos, notas e listas vêm no backup).",
    );
  }
  if (data.settings.audio.deviceId) {
    warnings.push(
      "O backup guarda o dispositivo de áudio escolhido na origem; se ele não existir neste computador, o operador usa o padrão.",
    );
  }
  return {
    version: parsed.version,
    exportedAt: parsed.exportedAt,
    origin: parsed.origin,
    checksumValid: parsed.checksumValid,
    songs: data.songs.length,
    archivedSongs: data.songs.filter((song) => song.archived && !song.deletedAt)
      .length,
    trashedSongs: data.songs.filter((song) => song.deletedAt).length,
    services: data.services.length,
    templates: data.services.filter((service) => service.isTemplate).length,
    completedServices: data.services.filter((service) => service.completedAt)
      .length,
    customThemes: data.settings.customThemes.length,
    bibleFavorites: data.bibleAbsent ? 0 : data.settings.bible.favorites.length,
    bibleNotes: data.bibleAbsent ? 0 : data.settings.bible.notes.length,
    bibleLists: data.bibleAbsent ? 0 : data.settings.bible.lists.length,
    warnings,
  };
}

// ------------------------------------------- substituir × mesclar

export type BackupApplyMode = "substituir" | "mesclar";

export interface BackupMergeReport {
  songsAdded: number;
  songsUpdated: number;
  /** Mesmo id/conteúdo ou duplicada por título+intérprete: não entrou. */
  songsSkipped: number;
  servicesAdded: number;
  servicesUpdated: number;
  servicesSkipped: number;
  themesAdded: number;
  themesUpdated: number;
  themesSkipped: number;
  bibleItemsAdded: number;
}

const EMPTY_REPORT: BackupMergeReport = {
  songsAdded: 0,
  songsUpdated: 0,
  songsSkipped: 0,
  servicesAdded: 0,
  servicesUpdated: 0,
  servicesSkipped: 0,
  themesAdded: 0,
  themesUpdated: 0,
  themesSkipped: 0,
  bibleItemsAdded: 0,
};

function newerThan(a: string, b: string): boolean {
  const timeA = Date.parse(a);
  const timeB = Date.parse(b);
  if (Number.isNaN(timeA) || Number.isNaN(timeB)) return false;
  return timeA > timeB;
}

function sameContent(a: unknown, b: unknown): boolean {
  return checksumContent(a) === checksumContent(b);
}

/**
 * Aplica um backup validado sobre o estado atual.
 *
 * - `substituir`: o backup vira o estado (comportamento histórico);
 *   área ausente em backup antigo (Bíblia, palco, remoto,
 *   transmissão, sync, backup) preserva a atual em vez de apagar.
 * - `mesclar`: união sem duplicar — música/culto/tema novo entra;
 *   mesmo id com conteúdo diferente fica com a versão mais nova
 *   (`updatedAt`); empate ou versão local mais nova mantém a local
 *   (nunca sobrescreve em silêncio); música com outro id mas mesmo
 *   título+intérprete é duplicada e não entra de novo (itens de
 *   culto que apontavam para ela são remapeados para a existente,
 *   idem tema de mesmo nome). Preferências deste computador
 *   continuam valendo; favoritos/notas/listas da Bíblia unem por id.
 *
 * Puro e sem efeito colateral: a tela mostra o relatório da
 * mesclagem na pré-visualização (rodando isto como simulação) e só
 * aplica depois da confirmação + ponto de restauração.
 */
export function applyBackup(
  current: BackupData,
  incoming: BackupData,
  mode: BackupApplyMode,
): { data: BackupData; report: BackupMergeReport } {
  if (mode === "substituir") {
    const settings: Settings = {
      ...incoming.settings,
      ...(incoming.bibleAbsent ? { bible: current.settings.bible } : {}),
      ...(incoming.stageAbsent
        ? { stageMonitor: current.settings.stageMonitor }
        : {}),
      ...(incoming.remoteAbsent ? { remote: current.settings.remote } : {}),
      ...(incoming.streamAbsent ? { stream: current.settings.stream } : {}),
      ...(incoming.syncAbsent ? { sync: current.settings.sync } : {}),
      ...(incoming.backupAbsent ? { backup: current.settings.backup } : {}),
      ...(incoming.followAbsent
        ? { followAlong: current.settings.followAlong }
        : {}),
      ...(incoming.churchAbsent ? { church: current.settings.church } : {}),
    };
    return {
      data: {
        songs: incoming.songs,
        setlist: incoming.setlist,
        settings,
        services: incoming.services,
        activeServiceId: incoming.activeServiceId,
      },
      report: { ...EMPTY_REPORT },
    };
  }

  const report: BackupMergeReport = { ...EMPTY_REPORT };

  // ---- temas primeiro: música/culto podem apontar para eles.
  const themesById = new Map<string, CustomTheme>(
    current.settings.customThemes.map((theme) => [theme.id, theme]),
  );
  const themeIdByName = new Map<string, string>(
    current.settings.customThemes.map((theme) => [
      theme.name.trim().toLowerCase(),
      theme.id,
    ]),
  );
  const themeRemap = new Map<string, string>();
  for (const theme of incoming.settings.customThemes) {
    const existing = themesById.get(theme.id);
    if (existing) {
      if (sameContent(existing, theme)) {
        report.themesSkipped += 1;
      } else if (newerThan(theme.updatedAt, existing.updatedAt)) {
        themesById.set(theme.id, theme);
        report.themesUpdated += 1;
      } else {
        report.themesSkipped += 1;
      }
      continue;
    }
    // O id de fábrica é estável nas músicas/cultos; uma edição dele
    // não pode ser redirecionada para um tema distinto com o mesmo nome.
    if (theme.builtinOverride) {
      themesById.set(theme.id, theme);
      themeIdByName.set(theme.name.trim().toLowerCase(), theme.id);
      report.themesAdded += 1;
      continue;
    }
    const sameName = themeIdByName.get(theme.name.trim().toLowerCase());
    if (sameName) {
      themeRemap.set(theme.id, sameName);
      report.themesSkipped += 1;
      continue;
    }
    themesById.set(theme.id, theme);
    themeIdByName.set(theme.name.trim().toLowerCase(), theme.id);
    report.themesAdded += 1;
  }
  const remapThemeId = (themeId: string | undefined): string | undefined =>
    themeId ? (themeRemap.get(themeId) ?? themeId) : themeId;

  // ---- músicas
  const songsById = new Map<string, Song>(
    current.songs.map((song) => [song.id, song]),
  );
  const songIdByDuplicateKey = new Map<string, string>(
    current.songs.map((song) => [duplicateKey(song), song.id]),
  );
  const songRemap = new Map<string, string>();
  for (const song of incoming.songs) {
    const withTheme: Song =
      remapThemeId(song.themeId) === song.themeId
        ? song
        : { ...song, themeId: remapThemeId(song.themeId) };
    const existing = songsById.get(song.id);
    if (existing) {
      if (sameContent(existing, withTheme)) {
        report.songsSkipped += 1;
      } else if (newerThan(withTheme.updatedAt, existing.updatedAt)) {
        songsById.set(song.id, withTheme);
        report.songsUpdated += 1;
      } else {
        report.songsSkipped += 1;
      }
      continue;
    }
    const duplicateId = songIdByDuplicateKey.get(duplicateKey(song));
    if (duplicateId) {
      songRemap.set(song.id, duplicateId);
      report.songsSkipped += 1;
      continue;
    }
    songsById.set(song.id, withTheme);
    songIdByDuplicateKey.set(duplicateKey(song), song.id);
    report.songsAdded += 1;
  }
  const songs = [...songsById.values()];

  // ---- cultos (itens remapeados para música/tema que ficou)
  const remapService = (service: ServicePlan): ServicePlan => ({
    ...service,
    themeId: remapThemeId(service.themeId),
    items: service.items.map((item) => ({
      ...item,
      themeId: remapThemeId(item.themeId),
      songId: item.songId
        ? (songRemap.get(item.songId) ?? item.songId)
        : item.songId,
    })),
  });
  const servicesById = new Map<string, ServicePlan>(
    current.services.map((service) => [service.id, service]),
  );
  for (const rawService of incoming.services) {
    const service = remapService(rawService);
    const existing = servicesById.get(service.id);
    if (!existing) {
      servicesById.set(service.id, service);
      report.servicesAdded += 1;
    } else if (sameContent(existing, service)) {
      report.servicesSkipped += 1;
    } else if (newerThan(service.updatedAt, existing.updatedAt)) {
      servicesById.set(service.id, service);
      report.servicesUpdated += 1;
    } else {
      report.servicesSkipped += 1;
    }
  }
  const services = [...servicesById.values()];
  const activeServiceId =
    current.activeServiceId &&
    services.some((service) => service.id === current.activeServiceId)
      ? current.activeServiceId
      : incoming.activeServiceId &&
          services.some((service) => service.id === incoming.activeServiceId)
        ? incoming.activeServiceId
        : (services.find((service) => !service.isTemplate)?.id ??
          services[0]?.id ??
          null);

  // ---- Bíblia: união por id, nota mais nova vence; resto é local.
  const bible = mergeBibleSettings(
    current.settings.bible,
    incoming.bibleAbsent ? null : incoming.settings.bible,
    report,
  );

  const settings: Settings = {
    ...current.settings,
    customThemes: [...themesById.values()],
    bible,
  };
  const active = services.find((service) => service.id === activeServiceId);
  return {
    data: {
      songs,
      setlist: active
        ? deriveSetlist(active, songs)
        : pruneSetlist(current.setlist, songs),
      settings,
      services,
      activeServiceId,
    },
    report,
  };
}

function mergeBibleSettings(
  current: BibleSettings,
  incoming: BibleSettings | null,
  report: BackupMergeReport,
): BibleSettings {
  if (!incoming) return current;
  const unionById = <T extends { id: string }>(
    local: readonly T[],
    remote: readonly T[],
    pickNewer?: (localItem: T, remoteItem: T) => T,
  ): T[] => {
    const byId = new Map(local.map((item) => [item.id, item]));
    for (const item of remote) {
      const existing = byId.get(item.id);
      if (!existing) {
        byId.set(item.id, item);
        report.bibleItemsAdded += 1;
      } else if (pickNewer) {
        byId.set(item.id, pickNewer(existing, item));
      }
    }
    return [...byId.values()];
  };
  const historyKeys = new Set(
    current.history.map((entry) => `${entry.reference}|${entry.createdAt}`),
  );
  const history = [
    ...current.history,
    ...incoming.history.filter((entry) => {
      const key = `${entry.reference}|${entry.createdAt}`;
      if (historyKeys.has(key)) return false;
      historyKeys.add(key);
      report.bibleItemsAdded += 1;
      return true;
    }),
  ];
  return {
    ...current,
    favorites: unionById(current.favorites, incoming.favorites),
    bookmarks: unionById(current.bookmarks, incoming.bookmarks),
    notes: unionById(current.notes, incoming.notes, (localItem, remoteItem) =>
      newerThan(remoteItem.updatedAt, localItem.updatedAt)
        ? remoteItem
        : localItem,
    ),
    lists: unionById(current.lists, incoming.lists, (localItem, remoteItem) =>
      newerThan(remoteItem.updatedAt, localItem.updatedAt)
        ? remoteItem
        : localItem,
    ),
    history,
    importedTranslations: unionById(
      current.importedTranslations,
      incoming.importedTranslations,
    ),
  };
}
