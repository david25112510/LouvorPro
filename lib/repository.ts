import { newId, parseLyrics } from "./lyrics";
import type { SyncSnapshot } from "./sync";
import type { Settings, Song } from "./types";

/**
 * Camada de persistência local do LouvorPro (localStorage).
 *
 * Fase 3: o navegador continua sendo a fonte imediata (o culto não pode
 * depender da internet); logado, o snapshot local sincroniza com a nuvem
 * via /api/state — ver lib/sync.ts e components/AccountPanel.tsx.
 */

const KEYS = {
  songs: "louvorpro.songs.v1",
  setlist: "louvorpro.setlist.v1",
  settings: "louvorpro.settings.v1",
  bibleHistory: "louvorpro.bible-history.v1",
} as const;

export const DEFAULT_SETTINGS: Settings = {
  themeIndex: 0,
  wordMs: 420,
  bpm: 96,
  sensitivity: 1,
  pulseMode: "off",
};

/** Música de exemplo com texto original, só para testar o fluxo. */
const EXAMPLE_LYRICS = `[Verso]
Quando a noite tentou me convencer
Que o silêncio era o meu lugar
Tua voz atravessou a escuridão
E eu soube que não estou só
[Refrão]
Levanta, minha alma, e canta
Que a manhã já vem raiando
Teu amor me alcançou no caminho
E a festa já vai começar`;

function exampleSong(): Song {
  const now = new Date().toISOString();
  return {
    id: newId("musica"),
    title: "Exemplo — Manhã raiando",
    artist: "Texto original do LouvorPro",
    phrases: parseLyrics(EXAMPLE_LYRICS),
    createdAt: now,
    updatedAt: now,
  };
}

function read<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Armazenamento cheio/indisponível: o culto não pode travar por isso.
  }
}

export function loadSongs(): Song[] {
  const songs = read<Song[]>(KEYS.songs);
  if (songs && songs.length > 0) return songs;
  const seed = [exampleSong()];
  write(KEYS.songs, seed);
  if (!read<string[]>(KEYS.setlist)) {
    write(KEYS.setlist, [seed[0].id]);
  }
  return seed;
}

export function saveSongs(songs: Song[]): void {
  write(KEYS.songs, songs);
}

export function loadSetlist(): string[] {
  return read<string[]>(KEYS.setlist) ?? [];
}

export function saveSetlist(setlist: string[]): void {
  write(KEYS.setlist, setlist);
}

export function loadSettings(): Settings {
  return { ...DEFAULT_SETTINGS, ...(read<Partial<Settings>>(KEYS.settings) ?? {}) };
}

export function saveSettings(settings: Settings): void {
  write(KEYS.settings, settings);
}

/** Referências bíblicas projetadas recentemente, para repetir rápido. */
export function loadBibleHistory(): string[] {
  return read<string[]>(KEYS.bibleHistory) ?? [];
}

export function saveBibleHistory(history: string[]): void {
  write(KEYS.bibleHistory, history.slice(0, 12));
}

// ---- Fase 3: snapshot local, fila offline e marca de sincronização ----


const SYNC_KEYS = {
  updatedAt: "louvorpro.updated-at.v1",
  queue: "louvorpro.offline-queue.v1",
} as const;

export function loadLocalUpdatedAt(): string {
  return read<string>(SYNC_KEYS.updatedAt) ?? new Date(0).toISOString();
}

export function saveLocalUpdatedAt(updatedAt: string): void {
  write(SYNC_KEYS.updatedAt, updatedAt);
}

export function loadLocalSnapshot(): SyncSnapshot {
  return {
    songs: loadSongs(),
    setlist: loadSetlist(),
    settings: loadSettings(),
    updatedAt: loadLocalUpdatedAt(),
  };
}

export function saveLocalSnapshot(snapshot: SyncSnapshot): void {
  saveSongs(snapshot.songs);
  saveSetlist(snapshot.setlist);
  saveSettings(snapshot.settings);
  saveLocalUpdatedAt(snapshot.updatedAt);
}

export function loadOfflineQueue(): SyncSnapshot | null {
  return read<SyncSnapshot>(SYNC_KEYS.queue);
}

export function saveOfflineQueue(snapshot: SyncSnapshot | null): void {
  if (snapshot) write(SYNC_KEYS.queue, snapshot);
  else {
    try {
      window.localStorage.removeItem(SYNC_KEYS.queue);
    } catch {
      // Sem armazenamento: a fila vive só em memória nesta sessão.
    }
  }
}
