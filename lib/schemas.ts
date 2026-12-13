import { z } from "zod";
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
};

/** Limites aceitos das preferências (clamp na leitura local). */
export const SETTINGS_LIMITS = {
  themeIndex: { min: 0, max: 20 },
  wordMs: { min: 80, max: 3000 },
  bpm: { min: 30, max: 240 },
  sensitivity: { min: 0.1, max: 5 },
} as const;

const optionalText = (max: number) =>
  z
    .string()
    .max(max)
    .nullish()
    .transform((value) => value ?? undefined);

export const phraseSchema = z.object({
  id: z.string().min(1).max(120),
  text: z.string().max(2000),
  section: optionalText(200),
});

export const songSchema = z.object({
  id: z.string().min(1).max(120),
  title: z.string().trim().min(1).max(500),
  artist: optionalText(500),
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

export const projectionStateSchema = z.object({
  phrase: z.string().max(2000),
  nextPhrase: z.string().max(2000),
  songTitle: z.string().max(500),
  section: optionalText(200),
  themeIndex: z.number().int().min(0).max(20),
  wordMs: z.number().int().min(80).max(3000),
  emergency: z.boolean(),
  phraseKey: z.string().min(1).max(500),
  updatedAt: z.number().finite().min(0),
  seq: z.number().int().min(0).optional(),
  session: z.string().min(1).max(120).optional(),
  bible: bibleProjectionSchema.optional(),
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
  const state = parsed.data as ProjectionState;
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
