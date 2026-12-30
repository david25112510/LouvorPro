import { z } from "zod";
import {
  DEFAULT_SHORTCUTS,
  DEFAULT_TRANSITION,
  isValidLogoDataUrl,
  normalizeShortcuts,
  normalizeTransition,
} from "./operator";
import {
  normalizeAudioSettings,
  normalizeProjectionAudio,
} from "./beat-detector";
import {
  defaultBibleSettings,
  normalizeBibleSettings,
} from "./bible-library";
import { normalizeOutputSettings } from "./outputs";
import {
  defaultStageMonitorSettings,
  normalizeStageMonitorSettings,
  normalizeStageProjection,
} from "./stage-monitor";
import {
  defaultRemoteSettings,
  normalizeRemoteProjection,
  normalizeRemoteSettings,
} from "./remote";
import {
  defaultStreamSettings,
  normalizeStreamProjection,
  normalizeStreamSettings,
} from "./stream";
import { normalizePerformanceTier } from "./performance";
import {
  isValidMediaDataUrl,
  isValidMediaPosterDataUrl,
  LOCAL_MEDIA_SCHEME,
  MAX_VIDEO_DURATION_SEC,
  normalizeMediaBackground,
  normalizeMediaFit,
  normalizeMediaKind,
} from "./media-library";
import {
  defaultBackupSettings,
  normalizeBackupSettings,
} from "./recovery";
import {
  defaultFollowAlongSettings,
  normalizeFollowAlongSettings,
  normalizeFollowProjection,
} from "./follow-along";
import {
  defaultSyncSettings,
  normalizeSyncMeta,
  normalizeSyncSettings,
} from "./offline";
import {
  builtinThemeAt,
  builtinThemeIdAt,
  builtinThemeIndex,
  isBuiltinThemeId,
  isValidThemeId,
  normalizeCustomThemes,
  normalizeResolvedTheme,
} from "./theme-studio";
import type {
  BibleProjection,
  ChurchSettings,
  Phrase,
  PlanItem,
  ProjectionMessage,
  ProjectionState,
  ServicePlan,
  Settings,
  Song,
} from "./types";

/**
 * Schemas compartilhados entre cliente e servidor.
 *
 * Tudo que vem de fora do processo (localStorage, BroadcastChannel,
 * arquivo de backup, corpo de requisição) passa por aqui antes de virar
 * estado da aplicação. Dado inválido é descartado com fallback seguro —
 * nunca derruba o culto com um crash de renderização.
 */

/** D36: dados da igreja/Pix saneados; campo errado some, nunca inventa. */
export function normalizeChurchSettings(value: unknown): ChurchSettings {
  const raw =
    value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const text = (v: unknown, max: number) =>
    typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined;
  const church: ChurchSettings = {};
  const pixKey = text(raw.pixKey, 200);
  const pixName = text(raw.pixName, 120);
  const pixCity = text(raw.pixCity, 80);
  if (pixKey) church.pixKey = pixKey;
  if (pixName) church.pixName = pixName;
  if (pixCity) church.pixCity = pixCity;
  return church;
}

export const DEFAULT_SETTINGS: Settings = {
  themeIndex: 0,
  // Fase 8: tema padrão por id + personalizados da igreja. O
  // themeIndex acima fica como espelho legado do embutido padrão.
  defaultThemeId: builtinThemeIdAt(0),
  customThemes: [],
  wordMs: 420,
  bpm: 96,
  sensitivity: 1,
  pulseMode: "off",
  // Fase 4: direto preserva o fluxo do voluntário das Fases 0–3.
  operatorMode: "direct",
  simpleMode: false,
  transitionType: DEFAULT_TRANSITION.type,
  transitionMs: DEFAULT_TRANSITION.durationMs,
  shortcuts: { ...DEFAULT_SHORTCUTS },
  // Fase 7: saídas com os padrões por papel (telão como sempre foi).
  outputs: normalizeOutputSettings(undefined),
  // Fase 9: áudio reativo (reação plena só no telão, avanço desligado).
  audio: normalizeAudioSettings(undefined),
  // Fase 10: Bíblia profissional (BLIVRE selecionada, sem dados pessoais).
  bible: defaultBibleSettings(),
  // Fase 11: retorno do palco (letra grande, mensagens prontas de fábrica).
  stageMonitor: defaultStageMonitorSettings(),
  // Fase 12: controle remoto nasce desligado (opt-in do operador).
  remote: defaultRemoteSettings(),
  // Fase 13: transmissão (lower-third como sempre foi, configurável).
  stream: defaultStreamSettings(),
  // Fase 14: offline/sincronização (automática, histórico no painel).
  sync: defaultSyncSettings(),
  // Fase 19: backup/recuperação (lembrete mensal, 5 pontos locais).
  backup: defaultBackupSettings(),
  // D31: letra no celular nasce desligada (opt-in do operador).
  followAlong: defaultFollowAlongSettings(),
  // D36: sem chave Pix até a igreja cadastrar.
  church: {},
};

/** Limites aceitos das preferências (clamp na leitura local). */
export const SETTINGS_LIMITS = {
  themeIndex: { min: 0, max: 20 },
  wordMs: { min: 80, max: 3000 },
  bpm: { min: 30, max: 240 },
  sensitivity: { min: 0.1, max: 5 },
  transitionMs: { min: 0, max: 2000 },
} as const;

const optionalText = (max: number) =>
  z
    .string()
    .max(max)
    .nullish()
    .transform((value) => {
      const cleaned = value?.trim();
      return cleaned ? cleaned : undefined;
    });

/** Id de tema (Fase 8) válido ou ausente — id quebrado vira "herdar". */
const optionalThemeId = z
  .unknown()
  .optional()
  .transform((value) => (isValidThemeId(value) ? value : undefined));

export const phraseSchema = z.object({
  id: z.string().min(1).max(120),
  text: z.string().max(2000),
  section: optionalText(200),
  // Fase 5: slide personalizado. Ausente/errado = frase comum.
  custom: z
    .unknown()
    .optional()
    .transform((value) => (value === true ? true : undefined)),
  // D34: cifra ChordPro da frase; ausente em música antiga.
  chords: optionalText(2000),
});

// ---- Fase 5: campos da biblioteca com migração tolerante ----
//
// Música antiga (local, backup v1, nuvem sem as colunas novas) não tem
// estes campos; campo com tipo errado também não pode derrubar a
// música inteira. Cada um saneia para o padrão seguro — o núcleo
// (id/título/frases) continua estrito.

function sanitizeStringList(
  value: unknown,
  maxItems: number,
  maxLength: number,
): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const list: string[] = [];
  for (const item of value) {
    if (typeof item !== "string") continue;
    const cleaned = item.trim().slice(0, maxLength);
    if (!cleaned || seen.has(cleaned.toLowerCase())) continue;
    seen.add(cleaned.toLowerCase());
    list.push(cleaned);
    if (list.length >= maxItems) break;
  }
  return list;
}

const stringList = (maxItems: number, maxLength: number) =>
  z
    .unknown()
    .optional()
    .transform((value) => sanitizeStringList(value, maxItems, maxLength));

const optionalIntInRange = (min: number, max: number) =>
  z
    .unknown()
    .optional()
    .transform((value) => {
      if (typeof value !== "number" || !Number.isFinite(value)) {
        return undefined;
      }
      const rounded = Math.round(value);
      return rounded >= min && rounded <= max ? rounded : undefined;
    });

const booleanOrFalse = z
  .unknown()
  .optional()
  .transform((value) => value === true);

const optionalIsoDate = z
  .unknown()
  .optional()
  .transform((value) => {
    if (typeof value !== "string" || value.length > 40) return undefined;
    return Number.isNaN(Date.parse(value)) ? undefined : value;
  });

const songHistorySchema = z
  .unknown()
  .optional()
  .transform((value) => {
    if (!Array.isArray(value)) return [];
    const entries: { at: string; summary: string }[] = [];
    for (const item of value) {
      if (!item || typeof item !== "object") continue;
      const raw = item as Record<string, unknown>;
      if (
        typeof raw.at !== "string" ||
        raw.at.length > 40 ||
        Number.isNaN(Date.parse(raw.at)) ||
        typeof raw.summary !== "string" ||
        !raw.summary.trim()
      ) {
        continue;
      }
      entries.push({ at: raw.at, summary: raw.summary.trim().slice(0, 300) });
    }
    // Teto: só as 100 alterações mais recentes acompanham a música.
    return entries.slice(-100);
  });

export const songSchema = z.object({
  id: z.string().min(1).max(120),
  title: z.string().trim().min(1).max(500),
  alternateTitle: optionalText(500),
  artist: optionalText(500),
  composers: stringList(30, 200),
  album: optionalText(500),
  year: optionalIntInRange(1000, 2100),
  language: z
    .unknown()
    .optional()
    .transform((value) =>
      typeof value === "string" && value.trim()
        ? value.trim().slice(0, 40)
        : "pt-BR",
    ),
  musicalKey: optionalText(20),
  bpm: optionalIntInRange(20, 300),
  timeSignature: optionalText(20),
  durationSec: optionalIntInRange(1, 7200),
  tags: stringList(50, 80),
  categories: stringList(30, 80),
  notes: optionalText(4000),
  ccli: optionalText(120),
  copyright: optionalText(1000),
  lyricsSource: optionalText(1000),
  favorite: booleanOrFalse,
  archived: booleanOrFalse,
  deletedAt: optionalIsoDate,
  lastUsedAt: optionalIsoDate,
  useCount: z
    .unknown()
    .optional()
    .transform((value) =>
      typeof value === "number" && Number.isFinite(value) && value > 0
        ? Math.min(1_000_000, Math.floor(value))
        : 0,
    ),
  arrangement: stringList(100, 200),
  // Fase 8: tema próprio da música; ausente em música antiga = herdar.
  themeId: optionalThemeId,
  history: songHistorySchema,
  phrases: z.array(phraseSchema).max(2000),
  createdAt: z.string().max(40),
  updatedAt: z.string().max(40),
});

export const songsSchema = z.array(songSchema).max(5000);

export const setlistSchema = z.array(z.string().min(1).max(120)).max(2000);

// ---- Fase 6: plano do culto com migração tolerante ----
//
// Culto/item com campo errado saneia para o padrão seguro; item sem
// id/título/tipo válido é descartado sem derrubar o culto, e culto sem
// id/nome é descartado sem derrubar os demais. Dados antigos (sem
// `services`) continuam válidos: quem lê migra o setlist para um culto
// sem data (lib/service-plan.ts).

export const SERVICE_TYPES = [
  "domingo-manha",
  "domingo-noite",
  "quarta",
  "vigilia",
  "conferencia",
  "culto-jovem",
  "santa-ceia",
  "batismo",
  "ensaio",
  "personalizado",
] as const;

export const PLAN_ITEM_TYPES = [
  "song",
  "bible",
  "text",
  "image",
  "video",
  "audio",
  "countdown",
  "clock",
  "black",
  "logo",
  "offering",
  "event",
  "custom",
] as const;

const optionalDate = z
  .unknown()
  .optional()
  .transform((value) =>
    typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
      ? value
      : undefined,
  );

const optionalTime = z
  .unknown()
  .optional()
  .transform((value) =>
    typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value)
      ? value
      : undefined,
  );

const optionalTransition = z
  .unknown()
  .optional()
  .transform((value) => {
    if (!value || typeof value !== "object") return undefined;
    const raw = value as Record<string, unknown>;
    if (
      raw.type !== "none" &&
      raw.type !== "fade" &&
      raw.type !== "slide" &&
      raw.type !== "zoom"
    ) {
      return undefined;
    }
    return normalizeTransition({
      type: raw.type,
      durationMs:
        typeof raw.durationMs === "number" ? raw.durationMs : undefined,
    });
  });

export const planItemSchema = z.object({
  id: z.string().min(1).max(120),
  type: z.enum(PLAN_ITEM_TYPES),
  title: z.string().trim().min(1).max(500),
  notes: optionalText(4000),
  responsible: optionalText(200),
  durationSec: optionalIntInRange(0, 86400),
  // Fase 8: tema do item por id; o themeIndex legado (Fase 6) migra
  // para o id do embutido correspondente na leitura (transform abaixo).
  themeId: optionalThemeId,
  themeIndex: optionalIntInRange(0, 20),
  transition: optionalTransition,
  group: optionalText(120),
  songId: optionalText(120),
  bibleReference: optionalText(120),
  body: optionalText(4000),
  mediaRef: optionalText(2000),
  countdownSec: optionalIntInRange(1, 86400),
  // D36: oferta Pix / evento com QR de agenda. Campo errado saneia
  // para ausente, nunca derruba o item nem o culto.
  pixKey: optionalText(200),
  pixName: optionalText(120),
  pixCity: optionalText(80),
  pixAmountCents: optionalIntInRange(0, 100_000_000),
  goalCents: optionalIntInRange(0, 1_000_000_000),
  goalRaisedCents: optionalIntInRange(0, 1_000_000_000),
  eventStartsAt: optionalText(40),
  eventEndsAt: optionalText(40),
  eventLocation: optionalText(300),
  eventUrl: optionalText(1000),
}).transform((item) => ({
  ...item,
  // Migração themeIndex → themeId: item antigo só com índice ganha o
  // id do embutido; o índice fica como espelho para cliente antigo.
  themeId:
    item.themeId ??
    (typeof item.themeIndex === "number"
      ? builtinThemeIdAt(item.themeIndex)
      : undefined),
}));

export const servicePlanSchema = z.object({
  id: z.string().min(1).max(120),
  name: z.string().trim().min(1).max(300),
  date: optionalDate,
  time: optionalTime,
  type: z
    .unknown()
    .optional()
    .transform((value) =>
      (SERVICE_TYPES as readonly unknown[]).includes(value)
        ? (value as ServicePlan["type"])
        : "personalizado",
    ),
  leader: optionalText(200),
  notes: optionalText(4000),
  isTemplate: booleanOrFalse,
  // Fase 8: tema padrão do culto; ausente = padrão global.
  themeId: optionalThemeId,
  completedAt: optionalIsoDate,
  items: z
    .unknown()
    .optional()
    .transform((value) => parsePlanItems(value)),
  createdAt: z
    .unknown()
    .optional()
    .transform((value) =>
      typeof value === "string" && value.length <= 40
        ? value
        : new Date(0).toISOString(),
    ),
  updatedAt: z
    .unknown()
    .optional()
    .transform((value) =>
      typeof value === "string" && value.length <= 40
        ? value
        : new Date(0).toISOString(),
    ),
});

export const servicesSchema = z.array(servicePlanSchema).max(1000);

/** Itens válidos de uma lista qualquer, sem ids repetidos. */
export function parsePlanItems(value: unknown): PlanItem[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const items: PlanItem[] = [];
  for (const item of value) {
    const parsed = planItemSchema.safeParse(item);
    if (!parsed.success || seen.has(parsed.data.id)) continue;
    seen.add(parsed.data.id);
    items.push(parsed.data as PlanItem);
    if (items.length >= 500) break;
  }
  return items;
}

/** Cultos válidos de uma lista qualquer, sem ids repetidos. */
export function parseServices(value: unknown): ServicePlan[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const services: ServicePlan[] = [];
  for (const item of value) {
    const parsed = servicePlanSchema.safeParse(item);
    if (!parsed.success || seen.has(parsed.data.id)) continue;
    seen.add(parsed.data.id);
    services.push(parsed.data as ServicePlan);
    if (services.length >= 1000) break;
  }
  return services;
}

/**
 * Culto ativo válido: o informado, se existir e não for modelo; senão o
 * primeiro culto não-modelo; senão o primeiro; sem cultos, null.
 */
export function resolveActiveServiceId(
  services: readonly ServicePlan[],
  activeServiceId: unknown,
): string | null {
  if (typeof activeServiceId === "string") {
    const found = services.find((service) => service.id === activeServiceId);
    if (found && !found.isTemplate) return found.id;
  }
  return (
    services.find((service) => !service.isTemplate)?.id ??
    services[0]?.id ??
    null
  );
}


export const settingsSchema = z.object({
  themeIndex: z
    .number()
    .int()
    .min(SETTINGS_LIMITS.themeIndex.min)
    .max(SETTINGS_LIMITS.themeIndex.max),
  wordMs: z
    .number()
    .int()
    .min(SETTINGS_LIMITS.wordMs.min)
    .max(SETTINGS_LIMITS.wordMs.max),
  bpm: z.number().int().min(SETTINGS_LIMITS.bpm.min).max(SETTINGS_LIMITS.bpm.max),
  sensitivity: z
    .number()
    .min(SETTINGS_LIMITS.sensitivity.min)
    .max(SETTINGS_LIMITS.sensitivity.max),
  pulseMode: z.enum(["off", "demo", "mic"]),
  // Fase 4 — com padrão para backup/nuvem antigos (sem os campos)
  // continuarem válidos; o cliente atual sempre envia todos.
  operatorMode: z.enum(["direct", "preview"]).default("direct"),
  simpleMode: z.boolean().default(false),
  transitionType: z
    .enum(["none", "fade", "slide", "zoom"])
    .default(DEFAULT_TRANSITION.type),
  transitionMs: z
    .number()
    .int()
    .min(SETTINGS_LIMITS.transitionMs.min)
    .max(SETTINGS_LIMITS.transitionMs.max)
    .default(DEFAULT_TRANSITION.durationMs),
  shortcuts: z
    .record(z.string().max(40), z.string().max(24))
    .transform((value) => normalizeShortcuts(value))
    .default({ ...DEFAULT_SHORTCUTS }),
  // Fase 7 — configuração por saída; ausente em backup/nuvem antigos,
  // campo errado saneia por papel/campo (lib/outputs.ts).
  outputs: z
    .unknown()
    .optional()
    .transform((value) => normalizeOutputSettings(value)),
  // Fase 8 — tema padrão por id e temas personalizados (sem mídia
  // embutida). Ausente (cliente/backup antigos) fica `undefined` de
  // propósito: a nuvem preserva os temas gravados em vez de apagar, e
  // o clamp local deriva o padrão do themeIndex legado.
  defaultThemeId: z
    .unknown()
    .optional()
    .transform((value) => (isValidThemeId(value) ? value : undefined)),
  customThemes: z
    .unknown()
    .optional()
    .transform((value) =>
      value === undefined ? undefined : normalizeCustomThemes(value),
    ),
  // Fase 9 — áudio reativo. Ausente (cliente/backup antigos) fica
  // `undefined` de propósito: a nuvem preserva a configuração gravada
  // em vez de apagar, e o clamp local ganha os padrões. O
  // pulseMode/bpm/sensitivity legados seguem sendo a fonte da fonte/
  // BPM/sensibilidade, então cliente antigo continua mandando neles.
  audio: z
    .unknown()
    .optional()
    .transform((value) =>
      value === undefined ? undefined : normalizeAudioSettings(value),
    ),
  // Fase 10 — Bíblia (favoritos/histórico/listas/tradução). Ausente
  // (cliente/backup antigos) fica `undefined` de propósito: a nuvem
  // preserva os dados bíblicos gravados em vez de apagar, e o clamp
  // local ganha os padrões/migração do histórico antigo.
  bible: z
    .unknown()
    .optional()
    .transform((value) =>
      value === undefined ? undefined : normalizeBibleSettings(value),
    ),
  // Fase 11 — retorno do palco (layout/mensagens prontas). Ausente
  // (cliente/backup antigos) fica `undefined` de propósito: a nuvem
  // preserva a configuração gravada em vez de apagar, e o clamp local
  // ganha os padrões.
  stageMonitor: z
    .unknown()
    .optional()
    .transform((value) =>
      value === undefined
        ? undefined
        : normalizeStageMonitorSettings(value),
    ),
  // Fase 12 — controle remoto (ligado/papel padrão/duração). Ausente
  // (cliente/backup antigos) fica `undefined` de propósito: a nuvem
  // preserva a configuração gravada em vez de apagar, e o clamp local
  // ganha os padrões (desligado). Dispositivos/tokens nunca viajam.
  remote: z
    .unknown()
    .optional()
    .transform((value) =>
      value === undefined ? undefined : normalizeRemoteSettings(value),
    ),
  // Fase 13 — transmissão (modo/lower-third/aviso/espera/áreas
  // seguras). Ausente (cliente/backup antigos) fica `undefined` de
  // propósito: a nuvem preserva a configuração gravada em vez de
  // apagar, e o clamp local ganha os padrões.
  stream: z
    .unknown()
    .optional()
    .transform((value) =>
      value === undefined ? undefined : normalizeStreamSettings(value),
    ),
  // Fase 14 — offline/sincronização (automática/histórico). Ausente
  // (cliente/backup antigos) fica `undefined` de propósito: a nuvem
  // preserva a configuração gravada em vez de apagar, e o clamp
  // local ganha os padrões. Fila/histórico/modo culto são locais e
  // nunca viajam nas preferências.
  sync: z
    .unknown()
    .optional()
    .transform((value) =>
      value === undefined ? undefined : normalizeSyncSettings(value),
    ),
  // Fase 19 — backup/recuperação (lembrete/retenção). Ausente
  // (cliente/backup antigos) fica `undefined` de propósito: a nuvem
  // preserva a preferência gravada em vez de apagar, e o clamp
  // local ganha os padrões. Último backup, pontos de restauração e
  // sessão interrompida são do aparelho e nunca viajam.
  backup: z
    .unknown()
    .optional()
    .transform((value) =>
      value === undefined ? undefined : normalizeBackupSettings(value),
    ),
  // D31 — letra no celular (ligado/código/QR no telão). Ausente
  // (cliente/backup antigos) fica `undefined` de propósito: a nuvem
  // preserva a preferência gravada em vez de apagar, e o clamp
  // local ganha os padrões (desligado). Código, endereço da sala e
  // leitores são do servidor e nunca viajam nas preferências.
  followAlong: z
    .unknown()
    .optional()
    .transform((value) =>
      value === undefined ? undefined : normalizeFollowAlongSettings(value),
    ),
  // D36: dados da igreja/Pix. Ausente (cliente/backup antigos) fica
  // `undefined` de propósito: a nuvem preserva a chave gravada.
  church: z
    .unknown()
    .optional()
    .transform((value) =>
      value === undefined ? undefined : normalizeChurchSettings(value),
    ),
});

export const snapshotSchema = z.object({
  songs: songsSchema,
  setlist: setlistSchema,
  settings: settingsSchema,
  updatedAt: z.string().max(40),
  // Fase 14: metadados/operação de sync (opcionais — cliente antigo
  // não envia e segue na estratégia anterior; saneados na leitura).
  syncMeta: z
    .unknown()
    .optional()
    .transform((value) => normalizeSyncMeta(value) ?? undefined),
  syncOperationId: z.string().min(1).max(160).optional(),
  syncBaseUpdatedAt: z.string().max(40).optional(),
  syncBaseVersion: z.number().int().min(0).max(1_000_000_000).optional(),
  // Fase 6: opcionais para cliente/backup antigos continuarem válidos;
  // a leitura migra o setlist quando não há cultos.
  services: servicesSchema.optional().default([]),
  activeServiceId: z.string().min(1).max(120).nullish().transform((v) => v ?? null),
});

export const bibleHistorySchema = z.array(z.string().min(1).max(120)).max(50);

export const bibleProjectionSchema = z.object({
  label: z.string().min(1).max(500),
  version: z.string().max(120),
  credit: z.string().max(300),
  pages: z
    .array(
      z
        .array(
          z.object({
            number: z.number().int().min(0).max(1000),
            text: z.string().max(4000),
            // Fase 10: capítulo/segmento/papel responsivo (opcionais —
            // projeção antiga ignora, estado antigo continua válido).
            chapter: z.number().int().min(1).max(200).optional(),
            referenceLabel: optionalText(200),
            role: z.enum(["dirigente", "congregacao"]).optional(),
          }),
        )
        .max(50),
    )
    .max(500),
  pageIndex: z.number().int().min(0).max(1000),
  translationId: optionalText(80),
  responsive: z.boolean().optional(),
  nextLabel: optionalText(200),
  nextText: optionalText(4000),
});

export const verseOfDaySchema = z.object({
  label: z.string().min(1).max(200),
  version: z.string().max(120),
  credit: z.string().max(300),
  text: z.string().min(1).max(4000),
});

export const transitionSchema = z.object({
  type: z.enum(["none", "fade", "slide", "zoom"]),
  durationMs: z
    .number()
    .int()
    .min(SETTINGS_LIMITS.transitionMs.min)
    .max(SETTINGS_LIMITS.transitionMs.max),
});

/**
 * Estado da projeção v12 (D31), retrocompatível: campos novos são
 * opcionais na entrada e ganham padrão seguro na leitura, então um
 * estado v1 (sem version/displayMode/…) continua válido e um estado v12
 * lido por código antigo só tem campos a mais, ignorados (o themeIndex
 * segue como reserva do tema; a mensagem do palco, em `stage`, nunca é
 * renderizada fora da saída palco; o resumo do remoto, em `remote`,
 * nunca é renderizado no telão; a transmissão, em `stream`, só é
 * lida pela saída transmissão). O tema resolvido é saneado campo a
 * campo; mídia local só entra aqui como data URL validado.
 */
export const projectionStateSchema = z.object({
  version: z
    .union([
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
      z.literal(12),
      z.literal(13),
      z.literal(14),
      z.literal(15),
    ])
    .optional(),
  phrase: z.string().max(2000),
  nextPhrase: z.string().max(2000),
  songTitle: z.string().max(500),
  songId: z.string().min(1).max(120).optional(),
  section: optionalText(200),
  themeIndex: z.number().int().min(0).max(20),
  themeId: optionalThemeId,
  theme: z
    .unknown()
    .optional()
    .transform((value) =>
      value === undefined
        ? undefined
        : (normalizeResolvedTheme(value, { allowMediaDataUrl: true }) ??
          undefined),
    ),
  wordMs: z.number().int().min(80).max(3000),
  emergency: z.boolean(),
  phraseKey: z.string().min(1).max(500),
  updatedAt: z.number().finite().min(0),
  seq: z.number().int().min(0).optional(),
  session: z.string().min(1).max(120).optional(),
  bible: bibleProjectionSchema.optional(),
  displayMode: z.enum(["content", "black", "logo", "hidden"]).optional(),
  frozen: z.boolean().optional(),
  animationsPaused: z.boolean().optional(),
  transition: transitionSchema.optional(),
  churchLogoDataUrl: z
    .string()
    .refine(isValidLogoDataUrl, "Logo da igreja inválido.")
    .optional(),
  // Fase 6: item do plano. Mídia só aceita referência já validada na
  // origem (http/https ou caminho); esquema perigoso derruba o campo,
  // nunca o estado inteiro — ver parseProjectionState.
  // Fase 7: configuração das saídas; saneada campo a campo na leitura.
  outputs: z
    .unknown()
    .optional()
    .transform((value) =>
      value === undefined ? undefined : normalizeOutputSettings(value),
    ),
  // Fase 9: reação ao áudio; saneada campo a campo na leitura.
  audio: z
    .unknown()
    .optional()
    .transform((value) =>
      value === undefined ? undefined : normalizeProjectionAudio(value),
    ),
  // Fase 10: versículo do dia da tela de espera/logo.
  verseOfDay: verseOfDaySchema.optional(),
  // Fase 11: retorno do palco (layout, mensagem exclusiva com
  // expiração, cronômetro por timestamp, contexto); saneado campo a
  // campo na leitura (lib/stage-monitor.ts).
  stage: z
    .unknown()
    .optional()
    .transform((value) =>
      value === undefined ? undefined : normalizeStageProjection(value),
    ),
  // Fase 12: resumo do controle remoto (dispositivos conectados,
  // último comando); saneado campo a campo na leitura.
  remote: z
    .unknown()
    .optional()
    .transform((value) =>
      value === undefined ? undefined : normalizeRemoteProjection(value),
    ),
  // Fase 13: transmissão (modo/lower-third/contagem/créditos);
  // saneada campo a campo na leitura (lib/stream.ts).
  stream: z
    .unknown()
    .optional()
    .transform((value) =>
      value === undefined ? undefined : normalizeStreamProjection(value),
    ),
  // Fase 18: nível de desempenho; quebrado vira "completo" na leitura.
  performance: z
    .unknown()
    .optional()
    .transform((value) =>
      value === undefined ? undefined : normalizePerformanceTier(value),
    ),
  // D31: letra no celular (endereço/código do QR entre músicas);
  // saneado na leitura — endereço fora do padrão some, nunca quebra.
  followAlong: z
    .unknown()
    .optional()
    .transform((value) =>
      value === undefined ? undefined : normalizeFollowProjection(value),
    ),
  planItemId: z.string().min(1).max(120).optional(),
  planItem: z
    .object({
      itemId: z.string().min(1).max(120),
      kind: z.enum([
        "text",
        "custom",
        "countdown",
        "clock",
        "image",
        "video",
        "audio",
        "offering",
        "event",
      ]),
      title: z.string().max(500),
      body: optionalText(4000),
      mediaRef: optionalText(2000),
      // D33: mídia da biblioteca local resolvida neste computador.
      // Data URL fora do padrão/teto derruba só o campo (transform),
      // nunca o estado inteiro — o telão mostra o estado digno.
      mediaDataUrl: z
        .unknown()
        .optional()
        .transform((value) =>
          isValidMediaDataUrl(value) ? value : undefined,
        ),
      mediaName: optionalText(200),
      mediaFit: z
        .unknown()
        .optional()
        .transform((value) =>
          value === undefined ? undefined : normalizeMediaFit(value),
        ),
      mediaBackground: z
        .unknown()
        .optional()
        .transform((value) =>
          value === undefined ? undefined : normalizeMediaBackground(value),
        ),
      mediaMissing: z.boolean().optional(),
      // Adendo D33: mídia em movimento em loop. Campo quebrado cai
      // para o padrão seguro (loop ligado, mudo), nunca derruba o estado.
      mediaKind: z
        .unknown()
        .optional()
        .transform((value) =>
          value === undefined ? undefined : normalizeMediaKind(value),
        ),
      mediaLoop: z.boolean().optional(),
      mediaSound: z.boolean().optional(),
      mediaPosterDataUrl: z
        .unknown()
        .optional()
        .transform((value) =>
          isValidMediaPosterDataUrl(value) ? value : undefined,
        ),
      mediaDurationSec: z
        .number()
        .finite()
        .min(0)
        .max(MAX_VIDEO_DURATION_SEC)
        .optional(),
      mediaWidth: z.number().int().min(1).max(12000).optional(),
      mediaHeight: z.number().int().min(1).max(12000).optional(),
      mediaSize: z.number().int().min(1).max(64 * 1024 * 1024).optional(),
      countdownEndsAt: z.number().finite().min(0).optional(),
      countdownSec: z.number().int().min(1).max(86400).optional(),
      // D36: QR local de oferta/evento. Payload gigante derruba só o
      // campo (optionalText), nunca o estado inteiro.
      qrPayload: optionalText(4000),
      pixKeyLabel: optionalText(200),
      pixAmountCents: optionalIntInRange(0, 100_000_000),
      goalCents: optionalIntInRange(0, 1_000_000_000),
      goalRaisedCents: optionalIntInRange(0, 1_000_000_000),
      eventWhenLabel: optionalText(200),
      eventLocation: optionalText(300),
    })
    .optional(),
});

export const projectionMessageSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("state"), state: projectionStateSchema }),
  z.object({
    type: z.literal("pulse"),
    strength: z.number().finite().min(0).max(1),
    // Fase 9: tempo musical da batida (operador antigo não envia).
    tempo: z
      .object({
        bpm: z.number().int().min(30).max(240).nullable(),
        confidence: z.number().finite().min(0).max(1),
        beatInBar: z.number().int().min(0).max(11),
        beatsPerBar: z.number().int().min(2).max(12),
        bar: z.number().int().min(1).max(100000),
        accent: z.boolean(),
      })
      .optional(),
  }),
  z.object({
    type: z.literal("request-state"),
    requestId: z.string().max(120).optional(),
    // Fase 7: qual saída pede; ausente (mensagem antiga) = telão.
    role: z.enum(["main", "stage", "stream", "mobile"]).optional(),
    outputId: z.string().min(1).max(120).optional(),
  }),
  // Handshake/heartbeat da Fase 4: a projeção confirma presença.
  // Fase 7: role/outputId dizem qual saída confirmou.
  z.object({
    type: z.literal("ack"),
    seq: z.number().int().min(0).optional(),
    session: z.string().min(1).max(120).optional(),
    at: z.number().finite().min(0),
    role: z.enum(["main", "stage", "stream", "mobile"]).optional(),
    outputId: z.string().min(1).max(120).optional(),
  }),
  z.object({
    type: z.literal("heartbeat"),
    seq: z.number().int().min(0).optional(),
    session: z.string().min(1).max(120).optional(),
    at: z.number().finite().min(0),
    role: z.enum(["main", "stage", "stream", "mobile"]).optional(),
    outputId: z.string().min(1).max(120).optional(),
  }),
  // Fase 7: saída fechando/recarregando avisa para o operador reabrir.
  z.object({
    type: z.literal("bye"),
    at: z.number().finite().min(0),
    role: z.enum(["main", "stage", "stream", "mobile"]).optional(),
    outputId: z.string().min(1).max(120).optional(),
  }),
]);

/** Mensagem de sincronização entre abas do operador (mesmo navegador). */
export const localStateMessageSchema = z.object({
  type: z.literal("local-state"),
  originId: z.string().min(1).max(120),
  contextId: z.string().min(1).max(200).optional(),
  songs: songsSchema,
  setlist: setlistSchema,
  settings: settingsSchema,
  sentAt: z.number().finite().min(0),
  services: servicesSchema.optional().default([]),
  activeServiceId: z.string().min(1).max(120).nullish().transform((v) => v ?? null),
});

export interface LocalStateMessage {
  type: "local-state";
  originId: string;
  /** P0-2: contexto de armazenamento da aba que publicou. */
  contextId?: string;
  songs: Song[];
  setlist: string[];
  settings: Settings;
  sentAt: number;
  services: ServicePlan[];
  activeServiceId: string | null;
  /**
   * Fase 8: a aba que enviou é antiga e não conhece temas
   * personalizados — quem recebe preserva os seus em vez de apagar.
   */
  themesAbsent?: boolean;
  /**
   * Fase 9: a aba que enviou é antiga e não conhece o áudio reativo —
   * quem recebe preserva a configuração atual em vez de apagar.
   */
  audioAbsent?: boolean;
  /**
   * Fase 10: a aba que enviou é antiga e não conhece os dados da
   * Bíblia — quem recebe preserva favoritos/histórico/listas atuais.
   */
  bibleAbsent?: boolean;
  /**
   * Fase 11: a aba que enviou é antiga e não conhece o retorno do
   * palco — quem recebe preserva layout/mensagens prontas atuais.
   */
  stageAbsent?: boolean;
  /**
   * Fase 12: a aba que enviou é antiga e não conhece o controle
   * remoto — quem recebe preserva ligado/papel padrão atuais.
   */
  remoteAbsent?: boolean;
  /**
   * Fase 13: a aba que enviou é antiga e não conhece a transmissão —
   * quem recebe preserva modo/lower-third atuais em vez de apagar.
   */
  streamAbsent?: boolean;
  /**
   * Fase 14: a aba que enviou é antiga e não conhece offline/sync —
   * quem recebe preserva a configuração atual em vez de apagar.
   */
  syncAbsent?: boolean;
  /**
   * Fase 19: a aba que enviou é antiga e não conhece
   * backup/recuperação — quem recebe preserva a atual.
   */
  backupAbsent?: boolean;
  /**
   * D31: a aba que enviou é antiga e não conhece a letra no
   * celular — quem recebe preserva a configuração atual.
   */
  followAbsent?: boolean;
}

export function firstZodError(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Dados inválidos.";
}

// ---- Leituras tolerantes (localStorage / mensagens) ----

function clampNumber(
  value: unknown,
  fallback: number,
  min: number,
  max: number,
  integer = false,
): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  const clamped = Math.min(max, Math.max(min, value));
  return integer ? Math.round(clamped) : clamped;
}

/**
 * Preferências com clamp campo a campo: um valor fora da faixa ou com tipo
 * errado volta para o padrão daquele campo, sem perder os demais.
 */
export function clampSettings(
  value: unknown,
  defaults: Settings = DEFAULT_SETTINGS,
): Settings {
  const raw =
    value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  // Fase 8: temas personalizados saneados (sem mídia embutida) e tema
  // padrão por id. Preferência antiga só com themeIndex migra para o
  // embutido correspondente; padrão embutido mantém o themeIndex como
  // espelho; padrão personalizado preserva o índice legado de reserva.
  const customThemes = normalizeCustomThemes(raw.customThemes);
  const legacyThemeIndex = clampNumber(
    raw.themeIndex,
    defaults.themeIndex,
    SETTINGS_LIMITS.themeIndex.min,
    SETTINGS_LIMITS.themeIndex.max,
    true,
  );
  const explicitDefaultThemeId = isValidThemeId(raw.defaultThemeId)
    ? raw.defaultThemeId
    : undefined;
  const defaultThemeId =
    explicitDefaultThemeId ?? builtinThemeIdAt(legacyThemeIndex);
  return {
    // Com padrão explícito embutido, o índice é espelho dele; sem
    // padrão explícito (legado), o índice clampado é preservado.
    themeIndex:
      explicitDefaultThemeId && isBuiltinThemeId(explicitDefaultThemeId)
        ? builtinThemeIndex(explicitDefaultThemeId)
        : legacyThemeIndex,
    defaultThemeId,
    customThemes,
    wordMs: clampNumber(
      raw.wordMs,
      defaults.wordMs,
      SETTINGS_LIMITS.wordMs.min,
      SETTINGS_LIMITS.wordMs.max,
      true,
    ),
    bpm: clampNumber(
      raw.bpm,
      defaults.bpm,
      SETTINGS_LIMITS.bpm.min,
      SETTINGS_LIMITS.bpm.max,
      true,
    ),
    sensitivity: clampNumber(
      raw.sensitivity,
      defaults.sensitivity,
      SETTINGS_LIMITS.sensitivity.min,
      SETTINGS_LIMITS.sensitivity.max,
    ),
    pulseMode:
      raw.pulseMode === "demo" || raw.pulseMode === "mic" || raw.pulseMode === "off"
        ? raw.pulseMode
        : defaults.pulseMode,
    operatorMode:
      raw.operatorMode === "preview" || raw.operatorMode === "direct"
        ? raw.operatorMode
        : defaults.operatorMode,
    simpleMode:
      typeof raw.simpleMode === "boolean" ? raw.simpleMode : defaults.simpleMode,
    transitionType:
      raw.transitionType === "none" ||
      raw.transitionType === "fade" ||
      raw.transitionType === "slide" ||
      raw.transitionType === "zoom"
        ? raw.transitionType
        : defaults.transitionType,
    transitionMs: clampNumber(
      raw.transitionMs,
      defaults.transitionMs,
      SETTINGS_LIMITS.transitionMs.min,
      SETTINGS_LIMITS.transitionMs.max,
      true,
    ),
    shortcuts: normalizeShortcuts(raw.shortcuts),
    outputs: normalizeOutputSettings(raw.outputs ?? defaults.outputs),
    // Fase 9: ausente/quebrado ganha padrões; o legado
    // pulseMode/bpm/sensitivity acima continua valendo.
    audio: normalizeAudioSettings(raw.audio, defaults.audio),
    // Fase 10: ausente/quebrado ganha padrões; a migração do
    // histórico antigo entra na leitura local (lib/repository.ts).
    bible: normalizeBibleSettings(raw.bible ?? defaults.bible),
    // Fase 11: ausente/quebrado ganha padrões (letra grande e
    // mensagens prontas de fábrica); campo errado saneia sozinho.
    stageMonitor: normalizeStageMonitorSettings(
      raw.stageMonitor ?? defaults.stageMonitor,
      defaults.stageMonitor,
    ),
    // Fase 12: ausente/quebrado ganha padrões (desligado); campo
    // errado saneia sozinho, sem ligar o remoto por acidente.
    remote: normalizeRemoteSettings(raw.remote ?? defaults.remote, defaults.remote),
    // Fase 13: ausente/quebrado ganha padrões (lower-third clássico);
    // campo errado saneia sozinho.
    stream: normalizeStreamSettings(raw.stream ?? defaults.stream, defaults.stream),
    // Fase 14: ausente/quebrado ganha padrões (sync automática);
    // campo errado saneia sozinho, sem desligar a sync por acidente.
    sync: normalizeSyncSettings(raw.sync ?? defaults.sync, defaults.sync),
    // Fase 19: ausente/quebrado ganha padrões (lembrete mensal);
    // campo errado saneia sozinho, sem desligar o lembrete à toa.
    backup: normalizeBackupSettings(
      raw.backup ?? defaults.backup,
      defaults.backup,
    ),
    // D31: ausente/quebrado ganha padrões (desligado); campo errado
    // saneia sozinho, sem ligar o acompanhamento por acidente.
    followAlong: normalizeFollowAlongSettings(
      raw.followAlong ?? defaults.followAlong,
      defaults.followAlong,
    ),
    // D36: ausente/quebrado = sem chave cadastrada (nunca inventa).
    church: normalizeChurchSettings(raw.church ?? defaults.church),
  };
}

/** Músicas válidas de uma lista qualquer; entradas quebradas são descartadas. */
export function parseSongs(value: unknown): Song[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const songs: Song[] = [];
  for (const item of value) {
    const parsed = songSchema.safeParse(item);
    if (!parsed.success || seen.has(parsed.data.id)) continue;
    seen.add(parsed.data.id);
    songs.push(parsed.data as Song);
  }
  return songs;
}

export function parsePhrases(value: unknown): Phrase[] {
  if (!Array.isArray(value)) return [];
  const phrases: Phrase[] = [];
  for (const item of value) {
    const parsed = phraseSchema.safeParse(item);
    if (parsed.success) phrases.push(parsed.data as Phrase);
  }
  return phrases;
}

/** Ids válidos do setlist, sem duplicados (a poda por existência é à parte). */
export function parseSetlist(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const setlist: string[] = [];
  for (const item of value) {
    if (typeof item !== "string" || item.length === 0 || item.length > 120) continue;
    if (seen.has(item)) continue;
    seen.add(item);
    setlist.push(item);
  }
  return setlist;
}

export function parseBibleHistory(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (item): item is string =>
        typeof item === "string" && item.length > 0 && item.length <= 120,
    )
    .slice(0, 12);
}

export interface ParsedSnapshot {
  songs: Song[];
  setlist: string[];
  settings: Settings;
  updatedAt: string;
  services: ServicePlan[];
  activeServiceId: string | null;
  /** Fase 10: snapshot antigo sem dados da Bíblia (preservar os locais). */
  bibleAbsent?: boolean;
  /** Fase 11: snapshot antigo sem retorno do palco (preservar o local). */
  stageAbsent?: boolean;
  /** Fase 12: snapshot antigo sem controle remoto (preservar o local). */
  remoteAbsent?: boolean;
  /** Fase 13: snapshot antigo sem transmissão (preservar a local). */
  streamAbsent?: boolean;
  /** Fase 14: snapshot antigo sem offline/sync (preservar o local). */
  syncAbsent?: boolean;
  /** Fase 19: snapshot antigo sem backup/recuperação (preservar o local). */
  backupAbsent?: boolean;
  /** D31: snapshot antigo sem letra no celular (preservar o local). */
  followAbsent?: boolean;
  /** Fase 14: metadados de sync saneados, quando presentes. */
  syncMeta?: import("./types").SyncMeta;
  syncOperationId?: string;
  syncBaseUpdatedAt?: string;
}

/**
 * Snapshot tolerante para dados locais/remotos já gravados: salva o que dá
 * (músicas válidas, settings com clamp) e devolve null só quando a
 * estrutura básica nem existe.
 */
export function parseStoredSnapshot(value: unknown): ParsedSnapshot | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  if (!Array.isArray(raw.songs)) return null;
  const services = parseServices(raw.services);
  const rawSettings =
    raw.settings && typeof raw.settings === "object"
      ? (raw.settings as Record<string, unknown>)
      : null;
  return {
    songs: parseSongs(raw.songs),
    setlist: parseSetlist(raw.setlist),
    settings: clampSettings(raw.settings),
    bibleAbsent: !(rawSettings && "bible" in rawSettings),
    stageAbsent: !(rawSettings && "stageMonitor" in rawSettings),
    remoteAbsent: !(rawSettings && "remote" in rawSettings),
    streamAbsent: !(rawSettings && "stream" in rawSettings),
    syncAbsent: !(rawSettings && "sync" in rawSettings),
    backupAbsent: !(rawSettings && "backup" in rawSettings),
    followAbsent: !(rawSettings && "followAlong" in rawSettings),
    syncMeta: normalizeSyncMeta(raw.syncMeta) ?? undefined,
    syncOperationId:
      typeof raw.syncOperationId === "string" &&
      raw.syncOperationId.length <= 160
        ? raw.syncOperationId
        : undefined,
    syncBaseUpdatedAt:
      typeof raw.syncBaseUpdatedAt === "string" &&
      raw.syncBaseUpdatedAt.length <= 40
        ? raw.syncBaseUpdatedAt
        : undefined,
    services,
    activeServiceId: resolveActiveServiceId(services, raw.activeServiceId),
    updatedAt:
      typeof raw.updatedAt === "string" && raw.updatedAt.length <= 40
        ? raw.updatedAt
        : new Date(0).toISOString(),
  };
}

export function parseProjectionState(value: unknown): ProjectionState | null {
  const parsed = projectionStateSchema.safeParse(value);
  if (!parsed.success) return null;
  const raw = parsed.data as ProjectionState;
  // Retrocompatível: estado v1 (sem os campos da Fase 4) ganha os
  // padrões seguros — conteúdo normal, sem congelar/pausar. Estado
  // anterior à Fase 8 (sem tema resolvido) ganha o embutido do
  // themeIndex, com o visual aprovado de sempre.
  const theme = raw.theme ?? builtinThemeAt(raw.themeIndex);
  const state: ProjectionState = {
    ...raw,
    version: 15,
    // Estado anterior à Fase 18 ganha o visual completo aprovado.
    performance: raw.performance ?? "completo",
    // Estado anterior à Fase 13 ganha a transmissão padrão
    // (lower-third clássico, sem contagem/créditos inventados).
    stream: raw.stream ?? normalizeStreamProjection(undefined),
    // Estado anterior à Fase 12 ganha o resumo zerado do remoto
    // (nenhum dispositivo conectado, nenhum comando aplicado).
    remote: raw.remote ?? normalizeRemoteProjection(undefined),
    // Estado anterior à Fase 11 ganha o retorno padrão (letra grande,
    // sem mensagem, cronômetro parado).
    stage: raw.stage ?? normalizeStageProjection(undefined),
    // Estado anterior à Fase 9 ganha a reação padrão (telão pleno,
    // transmissão/celular desligados).
    audio: raw.audio ?? normalizeProjectionAudio(undefined),
    theme,
    themeId: raw.themeId ?? theme.id,
    // Estado antigo (sem saídas) ganha os padrões por papel.
    outputs: raw.outputs ?? normalizeOutputSettings(undefined),
    displayMode: raw.displayMode ?? "content",
    frozen: raw.frozen ?? false,
    animationsPaused: raw.animationsPaused ?? false,
    transition: normalizeTransition(raw.transition),
  };
  // Referência de mídia com esquema perigoso (javascript:, data:…) é
  // removida na leitura: o telão mostra o estado digno. A referência
  // da biblioteca local (D33) é só id/enquadramento — fica.
  if (state.planItem?.mediaRef) {
    const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(state.planItem.mediaRef.trim());
    if (
      scheme &&
      scheme[1].toLowerCase() !== "http" &&
      scheme[1].toLowerCase() !== "https" &&
      scheme[1].toLowerCase() !== LOCAL_MEDIA_SCHEME
    ) {
      state.planItem = { ...state.planItem, mediaRef: undefined };
    }
  }
  if (state.bible) {
    const bible: BibleProjection = {
      ...state.bible,
      pageIndex: Math.min(
        state.bible.pageIndex,
        Math.max(0, state.bible.pages.length - 1),
      ),
    };
    return { ...state, bible };
  }
  return state;
}

export function parseProjectionMessage(value: unknown): ProjectionMessage | null {
  const parsed = projectionMessageSchema.safeParse(value);
  if (!parsed.success) return null;
  if (parsed.data.type === "state") {
    const state = parseProjectionState(parsed.data.state);
    return state ? { type: "state", state } : null;
  }
  return parsed.data as ProjectionMessage;
}

export function parseLocalStateMessage(value: unknown): LocalStateMessage | null {
  const parsed = localStateMessageSchema.safeParse(value);
  if (!parsed.success) return null;
  const services = parseServices(parsed.data.services);
  // Aba antiga (sem customThemes nas preferências): sinaliza para quem
  // recebe preservar os temas personalizados atuais (Fase 8).
  const rawSettings =
    value && typeof value === "object"
      ? (value as Record<string, unknown>).settings
      : null;
  const themesAbsent = !(
    rawSettings &&
    typeof rawSettings === "object" &&
    "customThemes" in (rawSettings as Record<string, unknown>)
  );
  const audioAbsent = !(
    rawSettings &&
    typeof rawSettings === "object" &&
    "audio" in (rawSettings as Record<string, unknown>)
  );
  const bibleAbsent = !(
    rawSettings &&
    typeof rawSettings === "object" &&
    "bible" in (rawSettings as Record<string, unknown>)
  );
  const stageAbsent = !(
    rawSettings &&
    typeof rawSettings === "object" &&
    "stageMonitor" in (rawSettings as Record<string, unknown>)
  );
  const remoteAbsent = !(
    rawSettings &&
    typeof rawSettings === "object" &&
    "remote" in (rawSettings as Record<string, unknown>)
  );
  const streamAbsent = !(
    rawSettings &&
    typeof rawSettings === "object" &&
    "stream" in (rawSettings as Record<string, unknown>)
  );
  const syncAbsent = !(
    rawSettings &&
    typeof rawSettings === "object" &&
    "sync" in (rawSettings as Record<string, unknown>)
  );
  const backupAbsent = !(
    rawSettings &&
    typeof rawSettings === "object" &&
    "backup" in (rawSettings as Record<string, unknown>)
  );
  const followAbsent = !(
    rawSettings &&
    typeof rawSettings === "object" &&
    "followAlong" in (rawSettings as Record<string, unknown>)
  );
  return {
    themesAbsent,
    audioAbsent,
    bibleAbsent,
    stageAbsent,
    remoteAbsent,
    streamAbsent,
    syncAbsent,
    backupAbsent,
    followAbsent,
    type: "local-state",
    originId: parsed.data.originId,
    contextId: parsed.data.contextId,
    sentAt: parsed.data.sentAt,
    songs: parseSongs(parsed.data.songs),
    setlist: parseSetlist(parsed.data.setlist),
    settings: clampSettings(parsed.data.settings),
    services,
    activeServiceId: resolveActiveServiceId(
      services,
      parsed.data.activeServiceId,
    ),
  };
}
