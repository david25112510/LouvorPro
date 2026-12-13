import { z } from "zod";
import {
  DEFAULT_SHORTCUTS,
  DEFAULT_TRANSITION,
  isValidLogoDataUrl,
  normalizeShortcuts,
  normalizeTransition,
} from "./operator";
import type {
  BibleProjection,
  Phrase,
  ProjectionMessage,
  ProjectionState,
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

export const DEFAULT_SETTINGS: Settings = {
  themeIndex: 0,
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

export const phraseSchema = z.object({
  id: z.string().min(1).max(120),
  text: z.string().max(2000),
  section: optionalText(200),
  // Fase 5: slide personalizado. Ausente/errado = frase comum.
  custom: z
    .unknown()
    .optional()
    .transform((value) => (value === true ? true : undefined)),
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
  history: songHistorySchema,
  phrases: z.array(phraseSchema).max(2000),
  createdAt: z.string().max(40),
  updatedAt: z.string().max(40),
});

export const songsSchema = z.array(songSchema).max(5000);

export const setlistSchema = z.array(z.string().min(1).max(120)).max(2000);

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
});

export const snapshotSchema = z.object({
  songs: songsSchema,
  setlist: setlistSchema,
  settings: settingsSchema,
  updatedAt: z.string().max(40),
});

export const bibleHistorySchema = z.array(z.string().min(1).max(120)).max(50);

export const bibleProjectionSchema = z.object({
  label: z.string().min(1).max(120),
  version: z.string().max(120),
  credit: z.string().max(300),
  pages: z
    .array(
      z
        .array(
          z.object({
            number: z.number().int().min(0).max(1000),
            text: z.string().max(4000),
          }),
        )
        .max(50),
    )
    .max(200),
  pageIndex: z.number().int().min(0).max(1000),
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
 * Estado da projeção v2 (Fase 4), retrocompatível: campos novos são
 * opcionais na entrada e ganham padrão seguro na leitura, então um
 * estado v1 (sem version/displayMode/…) continua válido e um estado v2
 * lido por código antigo só tem campos a mais, ignorados.
 */
export const projectionStateSchema = z.object({
  version: z.union([z.literal(1), z.literal(2)]).optional(),
  phrase: z.string().max(2000),
  nextPhrase: z.string().max(2000),
  songTitle: z.string().max(500),
  songId: z.string().min(1).max(120).optional(),
  section: optionalText(200),
  themeIndex: z.number().int().min(0).max(20),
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
});

export const projectionMessageSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("state"), state: projectionStateSchema }),
  z.object({
    type: z.literal("pulse"),
    strength: z.number().finite().min(0).max(1),
  }),
  z.object({
    type: z.literal("request-state"),
    requestId: z.string().max(120).optional(),
  }),
  // Handshake/heartbeat da Fase 4: a projeção confirma presença.
  z.object({
    type: z.literal("ack"),
    seq: z.number().int().min(0).optional(),
    session: z.string().min(1).max(120).optional(),
    at: z.number().finite().min(0),
  }),
  z.object({
    type: z.literal("heartbeat"),
    seq: z.number().int().min(0).optional(),
    session: z.string().min(1).max(120).optional(),
    at: z.number().finite().min(0),
  }),
]);

/** Mensagem de sincronização entre abas do operador (mesmo navegador). */
export const localStateMessageSchema = z.object({
  type: z.literal("local-state"),
  originId: z.string().min(1).max(120),
  songs: songsSchema,
  setlist: setlistSchema,
  settings: settingsSchema,
  sentAt: z.number().finite().min(0),
});

export interface LocalStateMessage {
  type: "local-state";
  originId: string;
  songs: Song[];
  setlist: string[];
  settings: Settings;
  sentAt: number;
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
  return {
    themeIndex: clampNumber(
      raw.themeIndex,
      defaults.themeIndex,
      SETTINGS_LIMITS.themeIndex.min,
      SETTINGS_LIMITS.themeIndex.max,
      true,
    ),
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
  return {
    songs: parseSongs(raw.songs),
    setlist: parseSetlist(raw.setlist),
    settings: clampSettings(raw.settings),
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
  // padrões seguros — conteúdo normal, sem congelar/pausar.
  const state: ProjectionState = {
    ...raw,
    version: 2,
    displayMode: raw.displayMode ?? "content",
    frozen: raw.frozen ?? false,
    animationsPaused: raw.animationsPaused ?? false,
    transition: normalizeTransition(raw.transition),
  };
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
  return {
    type: "local-state",
    originId: parsed.data.originId,
    sentAt: parsed.data.sentAt,
    songs: parseSongs(parsed.data.songs),
    setlist: parseSetlist(parsed.data.setlist),
    settings: clampSettings(parsed.data.settings),
  };
}
