import type { BackupSettings, ServicePlan, Song } from "./types";

/**
 * Núcleo puro de backup, exportação e recuperação (Fase 19 da
 * evolução, decisão D28).
 *
 * Princípio: nenhum culto perdido por falha de disco, conta ou
 * atualização — e nenhuma recuperação que apague dado sem volta.
 * Este módulo concentra o que é testável sem navegador/servidor e
 * sem depender dos schemas (para `lib/schemas.ts` poder saneá-lo
 * sem ciclo de importação, como `lib/offline.ts`):
 *
 * - preferência de backup (`Settings.backup`) com padrões seguros;
 * - soma de verificação do arquivo exportado (integridade contra
 *   corrupção/adulteração acidental — não é assinatura: quem edita
 *   o arquivo de propósito consegue recalcular, então o backup
 *   continua precisando de lugar seguro, como qualquer arquivo);
 * - regra do lembrete de backup (configurável, adiável, nunca no
 *   meio do culto — quem chama respeita o modo culto);
 * - pontos de restauração locais: retenção por quantidade E por
 *   tamanho total, para não encher o armazenamento do navegador;
 * - sessão do operador interrompida: onde o culto parou (culto,
 *   item, música, frase), validada contra os dados atuais e com
 *   prazo de validade — fechar e reabrir no meio do culto volta ao
 *   mesmo lugar; reabrir na semana seguinte não pula para o item
 *   velho.
 *
 * O formato do arquivo completo (versões, pré-visualização,
 * substituir × mesclar) vive em `lib/backup.ts`; a persistência
 * local (pontos, sessão, último backup) em `lib/repository.ts`.
 * Nada aqui envia dado a lugar nenhum: exportar é ação do usuário
 * e o arquivo fica onde ele guardar.
 */

// ------------------------------------------------------ preferência

export const BACKUP_SETTINGS_LIMITS = {
  reminderIntervalDays: { min: 1, max: 365 },
  restorePointLimit: { min: 1, max: 10 },
} as const;

export function defaultBackupSettings(): BackupSettings {
  return {
    reminderEnabled: true,
    reminderIntervalDays: 30,
    restorePointLimit: 5,
  };
}

/** Saneia `Settings.backup` campo a campo; ausente/quebrado = padrão. */
export function normalizeBackupSettings(
  value: unknown,
  defaults: BackupSettings = defaultBackupSettings(),
): BackupSettings {
  const raw =
    value && typeof value === "object"
      ? (value as Record<string, unknown>)
      : {};
  const clampInt = (
    entry: unknown,
    fallback: number,
    min: number,
    max: number,
  ): number =>
    typeof entry === "number" && Number.isFinite(entry)
      ? Math.min(max, Math.max(min, Math.round(entry)))
      : fallback;
  return {
    reminderEnabled:
      typeof raw.reminderEnabled === "boolean"
        ? raw.reminderEnabled
        : defaults.reminderEnabled,
    reminderIntervalDays: clampInt(
      raw.reminderIntervalDays,
      defaults.reminderIntervalDays,
      BACKUP_SETTINGS_LIMITS.reminderIntervalDays.min,
      BACKUP_SETTINGS_LIMITS.reminderIntervalDays.max,
    ),
    restorePointLimit: clampInt(
      raw.restorePointLimit,
      defaults.restorePointLimit,
      BACKUP_SETTINGS_LIMITS.restorePointLimit.min,
      BACKUP_SETTINGS_LIMITS.restorePointLimit.max,
    ),
  };
}

// ------------------------------------------------ soma de verificação

/**
 * JSON canônico: chaves ordenadas, `undefined` fora, ordem das
 * listas preservada. Dois objetos com o mesmo conteúdo geram o
 * mesmo texto mesmo se a ordem das chaves no arquivo mudar — é o
 * que permite conferir a soma depois de ler o JSON de volta.
 */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value) ?? "null";
  }
  if (Array.isArray(value)) {
    return `[${value.map((entry) => canonicalJson(entry)).join(",")}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, entry]) => entry !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries
    .map(([key, entry]) => `${JSON.stringify(key)}:${canonicalJson(entry)}`)
    .join(",")}}`;
}

/**
 * Soma de verificação FNV-1a de 64 bits (hex de 16 dígitos) sobre o
 * JSON canônico. Detecta arquivo truncado, editado sem querer ou
 * corrompido no pendrive/nuvem pessoal. NÃO é criptografia nem
 * assinatura digital: não prova quem gerou o arquivo.
 */
export function checksumContent(value: unknown): string {
  const text = typeof value === "string" ? value : canonicalJson(value);
  let hash = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  const mask = 0xffffffffffffffffn;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= BigInt(text.charCodeAt(i));
    hash = (hash * prime) & mask;
  }
  return hash.toString(16).padStart(16, "0");
}

export const CHECKSUM_PATTERN = /^[0-9a-f]{16}$/;

/**
 * Confere a soma de um arquivo exportado: recalcula sobre o objeto
 * sem o campo `checksum` e compara. Arquivo sem soma (versões
 * antigas) devolve `null` — quem chama decide aceitar com aviso.
 */
export function verifyFileChecksum(
  raw: Record<string, unknown>,
): boolean | null {
  const declared = raw.checksum;
  if (declared === undefined) return null;
  if (typeof declared !== "string" || !CHECKSUM_PATTERN.test(declared)) {
    return false;
  }
  const payload = { ...raw };
  delete payload.checksum;
  return checksumContent(payload) === declared;
}

/** Devolve cópia do arquivo com a soma calculada sobre o restante. */
export function withFileChecksum<T extends Record<string, unknown>>(
  payload: T,
): T & { checksum: string } {
  const rest = { ...(payload as Record<string, unknown>) };
  delete rest.checksum;
  return { ...payload, checksum: checksumContent(rest) };
}

// ---------------------------------------------------------- lembrete

/** Metadados locais do lembrete (só neste navegador, nunca viajam). */
export interface BackupReminderState {
  /** ISO do último backup completo exportado neste aparelho. */
  lastExportAt: string | null;
  /** ISO até quando o lembrete foi adiado ("lembrar depois"). */
  snoozedUntil: string | null;
}

export function normalizeBackupReminderState(
  value: unknown,
): BackupReminderState {
  const raw =
    value && typeof value === "object"
      ? (value as Record<string, unknown>)
      : {};
  const isoOrNull = (entry: unknown): string | null =>
    typeof entry === "string" &&
    entry.length <= 40 &&
    !Number.isNaN(Date.parse(entry))
      ? entry
      : null;
  return {
    lastExportAt: isoOrNull(raw.lastExportAt),
    snoozedUntil: isoOrNull(raw.snoozedUntil),
  };
}

export interface BackupReminderDecision {
  /** Mostrar o lembrete agora. */
  due: boolean;
  /** Dias desde o último backup; null = nunca exportou neste aparelho. */
  daysSinceExport: number | null;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Regra do lembrete: ligado, fora do adiamento e (nunca exportou
 * OU o intervalo venceu). Nunca exportou só lembra se já houver
 * dado que valha guardar — quem chama informa `hasData` para não
 * cobrar backup de instalação vazia recém-aberta.
 */
export function backupReminderDecision(input: {
  settings: BackupSettings;
  state: BackupReminderState;
  hasData: boolean;
  nowMs: number;
}): BackupReminderDecision {
  const { settings, state, hasData, nowMs } = input;
  const lastMs = state.lastExportAt ? Date.parse(state.lastExportAt) : null;
  const daysSinceExport =
    lastMs === null || Number.isNaN(lastMs)
      ? null
      : Math.max(0, Math.floor((nowMs - lastMs) / DAY_MS));
  if (!settings.reminderEnabled || !hasData) {
    return { due: false, daysSinceExport };
  }
  const snoozedMs = state.snoozedUntil ? Date.parse(state.snoozedUntil) : null;
  if (snoozedMs !== null && !Number.isNaN(snoozedMs) && nowMs < snoozedMs) {
    return { due: false, daysSinceExport };
  }
  if (daysSinceExport === null) return { due: true, daysSinceExport };
  return {
    due: daysSinceExport >= settings.reminderIntervalDays,
    daysSinceExport,
  };
}

/** Adiamento padrão do "lembrar depois": 3 dias. */
export const BACKUP_SNOOZE_DAYS = 3;

export function snoozeBackupReminder(
  state: BackupReminderState,
  nowMs: number,
  days: number = BACKUP_SNOOZE_DAYS,
): BackupReminderState {
  return {
    ...state,
    snoozedUntil: new Date(nowMs + days * DAY_MS).toISOString(),
  };
}

export function recordBackupExport(
  state: BackupReminderState,
  nowMs: number,
): BackupReminderState {
  return {
    lastExportAt: new Date(nowMs).toISOString(),
    snoozedUntil: null,
  };
}

// ----------------------------------------------- pontos de restauração

/** Por que o ponto foi criado (antes de operação destrutiva ou manual). */
export type RestorePointReason =
  | "manual"
  | "antes-de-restaurar"
  | "antes-de-importar"
  | "antes-de-excluir"
  | "antes-de-atualizar";

export const RESTORE_POINT_REASON_LABELS: Record<RestorePointReason, string> =
  {
    manual: "Criado por você",
    "antes-de-restaurar": "Automático, antes de restaurar um backup",
    "antes-de-importar": "Automático, antes de importar/mesclar um backup",
    "antes-de-excluir": "Automático, antes de uma exclusão definitiva",
    "antes-de-atualizar": "Automático, antes de atualizar o app",
  };

export interface RestorePointSummary {
  songs: number;
  services: number;
  customThemes: number;
}

/**
 * Ponto de restauração local: um backup completo serializado
 * (mesmo formato/soma do arquivo exportado) guardado neste
 * navegador. Restaurar passa pela mesma validação do arquivo —
 * ponto corrompido é recusado sem tocar nos dados atuais.
 */
export interface RestorePoint {
  id: string;
  /** ISO da criação. */
  createdAt: string;
  reason: RestorePointReason;
  summary: RestorePointSummary;
  /** Tamanho aproximado do backup guardado, em bytes (UTF-16 × 2). */
  bytes: number;
  /** Backup completo serializado (JSON v11 com soma). */
  backupText: string;
  /** Impressão do conteúdo (sem data/origem) para não duplicar ponto igual. */
  contentChecksum: string;
}

/**
 * Teto de tamanho somado dos pontos: o armazenamento síncrono do
 * navegador é apertado (~5 MB) e divide espaço com a biblioteca —
 * ponto de restauração não pode ser o motivo de o culto não
 * salvar. O espelho no IndexedDB guarda a mesma lista.
 */
export const RESTORE_POINTS_MAX_BYTES = 3_000_000;

export function restorePointBytes(text: string): number {
  return text.length * 2;
}

/**
 * Retenção: mais recentes primeiro; corta por quantidade (limite
 * configurado) e por tamanho total, sempre mantendo o mais novo
 * mesmo se ele sozinho passar do teto (um ponto grande vale mais
 * que nenhum). Devolve a lista que fica.
 */
export function pruneRestorePoints(
  points: readonly RestorePoint[],
  limit: number,
  maxBytes: number = RESTORE_POINTS_MAX_BYTES,
): RestorePoint[] {
  const sorted = [...points].sort((a, b) =>
    a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0,
  );
  const kept: RestorePoint[] = [];
  let total = 0;
  for (const point of sorted) {
    if (kept.length >= Math.max(1, limit)) break;
    if (kept.length > 0 && total + point.bytes > maxBytes) break;
    kept.push(point);
    total += point.bytes;
  }
  return kept;
}

/**
 * Acrescenta um ponto sem duplicar conteúdo igual ao mais recente
 * (importar duas vezes seguidas não gasta dois pontos com o mesmo
 * estado) e já aplica a retenção.
 */
export function addRestorePoint(
  points: readonly RestorePoint[],
  point: RestorePoint,
  limit: number,
  maxBytes: number = RESTORE_POINTS_MAX_BYTES,
): { points: RestorePoint[]; added: boolean } {
  const newest = [...points].sort((a, b) =>
    a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0,
  )[0];
  if (newest && newest.contentChecksum === point.contentChecksum) {
    return { points: pruneRestorePoints(points, limit, maxBytes), added: false };
  }
  return {
    points: pruneRestorePoints([point, ...points], limit, maxBytes),
    added: true,
  };
}

/** Saneia a lista guardada; ponto quebrado sai, o resto fica. */
export function normalizeRestorePoints(value: unknown): RestorePoint[] {
  if (!Array.isArray(value)) return [];
  const points: RestorePoint[] = [];
  const reasons = Object.keys(RESTORE_POINT_REASON_LABELS);
  for (const entry of value) {
    if (!entry || typeof entry !== "object") continue;
    const raw = entry as Record<string, unknown>;
    if (
      typeof raw.id !== "string" ||
      raw.id.length === 0 ||
      raw.id.length > 120 ||
      typeof raw.createdAt !== "string" ||
      Number.isNaN(Date.parse(raw.createdAt)) ||
      typeof raw.reason !== "string" ||
      !reasons.includes(raw.reason) ||
      typeof raw.backupText !== "string" ||
      raw.backupText.length === 0 ||
      typeof raw.contentChecksum !== "string" ||
      !CHECKSUM_PATTERN.test(raw.contentChecksum)
    ) {
      continue;
    }
    const summaryRaw =
      raw.summary && typeof raw.summary === "object"
        ? (raw.summary as Record<string, unknown>)
        : {};
    const count = (entryValue: unknown): number =>
      typeof entryValue === "number" && Number.isFinite(entryValue)
        ? Math.max(0, Math.round(entryValue))
        : 0;
    points.push({
      id: raw.id,
      createdAt: raw.createdAt,
      reason: raw.reason as RestorePointReason,
      summary: {
        songs: count(summaryRaw.songs),
        services: count(summaryRaw.services),
        customThemes: count(summaryRaw.customThemes),
      },
      bytes: restorePointBytes(raw.backupText),
      backupText: raw.backupText,
      contentChecksum: raw.contentChecksum,
    });
  }
  return points;
}

// ------------------------------------------- sessão do operador caída

/**
 * Onde o operador estava: culto ativo, item do plano, música avulsa
 * e frase. Guardado só neste navegador a cada mudança; se o
 * navegador fechar no meio do culto (queda de energia, travamento),
 * reabrir volta ao mesmo item/frase em vez do começo do plano.
 * Não é preferência nem dado da igreja: nunca entra em backup,
 * nuvem ou exportação.
 */
export interface OperatorSession {
  version: 1;
  /** Epoch ms da última gravação. */
  savedAt: number;
  activeServiceId: string | null;
  /** Item do plano selecionado; null = seleção automática/avulsa. */
  planItemId: string | null;
  /** Música avulsa selecionada (fora do plano); null = nenhuma. */
  currentSongId: string | null;
  phraseIndex: number;
}

/** Sessão mais velha que isto é culto passado, não interrupção. */
export const OPERATOR_SESSION_MAX_AGE_MS = 12 * 60 * 60 * 1000;

export function normalizeOperatorSession(
  value: unknown,
): OperatorSession | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  if (raw.version !== 1) return null;
  if (typeof raw.savedAt !== "number" || !Number.isFinite(raw.savedAt)) {
    return null;
  }
  const idOrNull = (entry: unknown): string | null =>
    typeof entry === "string" && entry.length > 0 && entry.length <= 120
      ? entry
      : null;
  return {
    version: 1,
    savedAt: raw.savedAt,
    activeServiceId: idOrNull(raw.activeServiceId),
    planItemId: idOrNull(raw.planItemId),
    currentSongId: idOrNull(raw.currentSongId),
    phraseIndex:
      typeof raw.phraseIndex === "number" && Number.isFinite(raw.phraseIndex)
        ? Math.min(10_000, Math.max(0, Math.round(raw.phraseIndex)))
        : 0,
  };
}

export interface ResolvedOperatorSession {
  activeServiceId: string | null;
  planItemId: string | null;
  currentSongId: string | null;
  phraseIndex: number;
}

/**
 * Valida a sessão guardada contra os dados atuais: velha demais,
 * culto/item/música que não existe mais (excluído, restaurado de
 * backup, lixeira) ou sessão vazia devolve null e o operador abre
 * como sempre abriu. Frase fora da música é clampada por quem
 * renderiza (índice seguro já existe no operador).
 */
export function resolveOperatorSession(
  session: OperatorSession | null,
  data: { songs: readonly Song[]; services: readonly ServicePlan[] },
  nowMs: number,
  maxAgeMs: number = OPERATOR_SESSION_MAX_AGE_MS,
): ResolvedOperatorSession | null {
  if (!session) return null;
  if (nowMs - session.savedAt > maxAgeMs || session.savedAt > nowMs + 60_000) {
    return null;
  }
  const service = session.activeServiceId
    ? data.services.find((entry) => entry.id === session.activeServiceId)
    : undefined;
  const planItemId =
    service && session.planItemId
      ? (service.items.find((item) => item.id === session.planItemId)?.id ??
        null)
      : null;
  const currentSongId = session.currentSongId
    ? (data.songs.find(
        (song) => song.id === session.currentSongId && !song.deletedAt,
      )?.id ?? null)
    : null;
  if (!planItemId && !currentSongId) return null;
  return {
    activeServiceId: service ? service.id : null,
    planItemId,
    currentSongId,
    phraseIndex: session.phraseIndex,
  };
}
