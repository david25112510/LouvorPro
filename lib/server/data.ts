import type { Settings, Song } from "../types";
import type { SyncSnapshot } from "../sync";
import { DEFAULT_SETTINGS } from "../repository";
import { getDb, type Db } from "./db";

/**
 * Dados da nuvem, sempre isolados por usuário: toda consulta carrega o
 * `userId` da sessão. Um usuário nunca lê nem altera dados de outro —
 * ids de música são resolvidos dentro do escopo do dono.
 */

interface SongRow {
  id: string;
  clientId: string;
  title: string;
  artist: string | null;
  createdAt: Date;
  updatedAt: Date;
  phrases: { clientId: string; text: string; section: string | null; position: number }[];
}

function toSong(row: SongRow): Song {
  return {
    id: row.clientId,
    title: row.title,
    artist: row.artist ?? undefined,
    phrases: [...row.phrases]
      .sort((a, b) => a.position - b.position)
      .map((phrase) => ({
        id: phrase.clientId,
        text: phrase.text,
        section: phrase.section ?? undefined,
      })),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listSongs(userId: string): Promise<Song[]> {
  const db = await getDb();
  const rows = (await db.song.findMany({
    where: { userId },
    include: { phrases: true },
    orderBy: { createdAt: "asc" },
  })) as SongRow[];
  return rows.map(toSong);
}

async function upsertSong(db: Db, userId: string, song: Song): Promise<string> {
  const existing = (await db.song.findFirst({
    where: { userId, clientId: song.id },
    select: { id: true },
  })) as { id: string } | null;
  const data = {
    title: song.title,
    artist: song.artist ?? null,
  };
  const row = (existing
    ? await db.song.update({ where: { id: existing.id }, data })
    : await db.song.create({ data: { ...data, userId, clientId: song.id } })) as {
    id: string;
  };
  await db.phrase.deleteMany({ where: { songId: row.id } });
  for (const [position, phrase] of song.phrases.entries()) {
    await db.phrase.create({
      data: {
        songId: row.id,
        clientId: phrase.id,
        text: phrase.text,
        section: phrase.section ?? null,
        position,
      },
    });
  }
  return row.id;
}

export async function saveSong(userId: string, song: Song): Promise<Song> {
  const db = await getDb();
  await db.$transaction(async (tx) => {
    await upsertSong(tx, userId, song);
    await touchSync(tx, userId);
  });
  return song;
}

export async function deleteSong(userId: string, clientId: string): Promise<boolean> {
  const db = await getDb();
  const existing = (await db.song.findFirst({
    where: { userId, clientId },
    select: { id: true },
  })) as { id: string } | null;
  if (!existing) return false;
  await db.$transaction(async (tx) => {
    await tx.song.delete({ where: { id: existing.id } });
    await touchSync(tx, userId);
  });
  return true;
}

export async function getSetlist(userId: string): Promise<string[]> {
  const db = await getDb();
  const setlist = (await db.setlist.findUnique({
    where: { userId },
    include: {
      items: { include: { song: { select: { clientId: true } } }, orderBy: { position: "asc" } },
    },
  })) as { items: { song: { clientId: string } }[] } | null;
  return setlist?.items.map((item) => item.song.clientId) ?? [];
}

async function replaceSetlist(db: Db, userId: string, clientIds: string[]): Promise<void> {
  const setlist = (await db.setlist.upsert({
    where: { userId },
    create: { userId },
    update: {},
  })) as { id: string };
  await db.setlistItem.deleteMany({ where: { setlistId: setlist.id } });
  let position = 0;
  for (const clientId of clientIds) {
    const song = (await db.song.findFirst({
      where: { userId, clientId },
      select: { id: true },
    })) as { id: string } | null;
    if (!song) continue; // id que não é do usuário (ou não existe) é ignorado
    await db.setlistItem.create({
      data: { setlistId: setlist.id, songId: song.id, position },
    });
    position += 1;
  }
}

export async function saveSetlist(userId: string, clientIds: string[]): Promise<string[]> {
  const db = await getDb();
  await db.$transaction(async (tx) => {
    await replaceSetlist(tx, userId, clientIds);
    await touchSync(tx, userId);
  });
  return getSetlist(userId);
}

export async function getSettings(userId: string): Promise<Settings> {
  const db = await getDb();
  const row = (await db.userSettings.findUnique({ where: { userId } })) as
    | (Settings & { userId: string })
    | null;
  if (!row) return DEFAULT_SETTINGS;
  return {
    themeIndex: row.themeIndex,
    wordMs: row.wordMs,
    bpm: row.bpm,
    sensitivity: row.sensitivity,
    pulseMode: row.pulseMode,
  };
}

async function replaceSettings(db: Db, userId: string, settings: Settings): Promise<void> {
  await db.userSettings.upsert({
    where: { userId },
    create: { userId, ...settings },
    update: { ...settings },
  });
}

export async function saveSettings(userId: string, settings: Settings): Promise<Settings> {
  const db = await getDb();
  await db.$transaction(async (tx) => {
    await replaceSettings(tx, userId, settings);
    await touchSync(tx, userId);
  });
  return settings;
}

async function touchSync(db: Db, userId: string): Promise<Date> {
  const row = (await db.syncState.upsert({
    where: { userId },
    create: { userId },
    update: {},
  })) as { updatedAt: Date };
  return row.updatedAt;
}

export async function getSnapshot(userId: string): Promise<SyncSnapshot> {
  const db = await getDb();
  const [songs, setlist, settings, sync] = await Promise.all([
    listSongs(userId),
    getSetlist(userId),
    getSettings(userId),
    db.syncState.findUnique({ where: { userId } }) as Promise<{ updatedAt: Date } | null>,
  ]);
  return {
    songs,
    setlist,
    settings,
    updatedAt: sync?.updatedAt.toISOString() ?? new Date(0).toISOString(),
  };
}

/**
 * Substitui o estado inteiro do usuário pelo snapshot recebido
 * ("última escrita vence"). Músicas que sumiram do snapshot são excluídas.
 */
export async function replaceSnapshot(
  userId: string,
  snapshot: SyncSnapshot,
): Promise<SyncSnapshot> {
  const db = await getDb();
  const updatedAt = await db.$transaction(async (tx) => {
    const keep = new Set(snapshot.songs.map((song) => song.id));
    const existing = (await tx.song.findMany({
      where: { userId },
      select: { id: true, clientId: true },
    })) as { id: string; clientId: string }[];
    for (const row of existing) {
      if (!keep.has(row.clientId)) {
        await tx.song.delete({ where: { id: row.id } });
      }
    }
    for (const song of snapshot.songs) {
      await upsertSong(tx, userId, song);
    }
    await replaceSetlist(tx, userId, snapshot.setlist);
    await replaceSettings(tx, userId, snapshot.settings);
    return touchSync(tx, userId);
  });
  return { ...snapshot, updatedAt: updatedAt.toISOString() };
}
