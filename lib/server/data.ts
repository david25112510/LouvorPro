import type { ServicePlan, Settings, Song } from "../types";
import type { SyncSnapshot } from "../sync";
import { DEFAULT_SETTINGS } from "../repository";
import { clampSettings, parseServices } from "../schemas";
import { activeService, deriveSetlist, ensureServices } from "../service-plan";
import { decideServerSyncV2, itemFingerprints, tombstoneBlocks } from "../offline";
import type { Pagination } from "../database";
import { churchClientId, unprefixChurchClientId } from "../accounts";
import { recordAudit } from "./audit";
import { DB_TRANSACTION_OPTIONS, getDb, type Db } from "./db";

/**
 * Dados da nuvem, sempre isolados por usuário: toda consulta carrega o
 * `userId` da sessão. Um usuário nunca lê nem altera dados de outro —
 * ids de música são resolvidos dentro do escopo do dono, e as
 * escritas por id interno repetem o `userId` no filtro (defesa em
 * profundidade da auditoria da Fase 15). Fase 16: o escopo
 * pessoal filtra `churchId: null` em toda leitura/escrita — o
 * snapshot de uma conta nunca apaga nem vaza a biblioteca/plano
 * compartilhados da igreja, que vivem nas funções `*Church*`
 * deste arquivo com permissão conferida na rota. Escritas em lote usam
 * createMany/deleteMany: sincronizar a biblioteca inteira não pode
 * virar milhares de idas ao Neon dentro da transação.
 */

interface SongRow {
  id: string;
  clientId: string;
  title: string;
  artist: string | null;
  // Fase 5: colunas podem vir nulas/ausentes em linhas antigas; o
  // saneamento final é do schema (parseSongs na borda da API/cliente).
  alternateTitle: string | null;
  composers: unknown;
  album: string | null;
  year: number | null;
  language: string | null;
  musicalKey: string | null;
  bpm: number | null;
  timeSignature: string | null;
  durationSec: number | null;
  tags: unknown;
  categories: unknown;
  notes: string | null;
  ccli: string | null;
  copyright: string | null;
  lyricsSource: string | null;
  favorite: boolean | null;
  archived: boolean | null;
  deletedAt: Date | null;
  lastUsedAt: Date | null;
  useCount: number | null;
  arrangement: unknown;
  history: unknown;
  // Fase 8: tema próprio da música (pode vir nulo em linha antiga).
  themeId: string | null;
  createdAt: Date;
  updatedAt: Date;
  phrases: {
    clientId: string;
    text: string;
    section: string | null;
    custom: boolean | null;
    chords: string | null;
    position: number;
  }[];
}

function stringList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

function historyList(value: unknown): Song["history"] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (item): item is Song["history"][number] =>
      Boolean(item) &&
      typeof item === "object" &&
      typeof (item as { at?: unknown }).at === "string" &&
      typeof (item as { summary?: unknown }).summary === "string",
  );
}

function toSong(row: SongRow): Song {
  return {
    id: row.clientId,
    title: row.title,
    alternateTitle: row.alternateTitle ?? undefined,
    artist: row.artist ?? undefined,
    composers: stringList(row.composers),
    album: row.album ?? undefined,
    year: row.year ?? undefined,
    language: row.language ?? "pt-BR",
    musicalKey: row.musicalKey ?? undefined,
    bpm: row.bpm ?? undefined,
    timeSignature: row.timeSignature ?? undefined,
    durationSec: row.durationSec ?? undefined,
    tags: stringList(row.tags),
    categories: stringList(row.categories),
    notes: row.notes ?? undefined,
    ccli: row.ccli ?? undefined,
    copyright: row.copyright ?? undefined,
    lyricsSource: row.lyricsSource ?? undefined,
    favorite: row.favorite === true,
    archived: row.archived === true,
    deletedAt: row.deletedAt?.toISOString(),
    lastUsedAt: row.lastUsedAt?.toISOString(),
    useCount: row.useCount ?? 0,
    arrangement: stringList(row.arrangement),
    themeId: row.themeId ?? undefined,
    history: historyList(row.history),
    phrases: [...row.phrases]
      .sort((a, b) => a.position - b.position)
      .map((phrase) => ({
        id: phrase.clientId,
        text: phrase.text,
        section: phrase.section ?? undefined,
        custom: phrase.custom === true ? true : undefined,
        chords: phrase.chords ?? undefined,
      })),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listSongs(
  userId: string,
  pagination?: Pagination | null,
): Promise<Song[]> {
  const db = await getDb();
  const rows = (await db.song.findMany({
    where: { userId, churchId: null },
    include: { phrases: { orderBy: { position: "asc" } } },
    // Ordem estável também entre músicas criadas no mesmo instante
    // (paginação não pode repetir nem pular item).
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    ...(pagination
      ? { skip: pagination.offset, take: pagination.limit }
      : {}),
  })) as SongRow[];
  return rows.map(toSong);
}

export async function countSongs(userId: string): Promise<number> {
  const db = await getDb();
  return db.song.count({ where: { userId, churchId: null } });
}

interface DataScope {
  /** Dono da linha (conta pessoal ou quem cadastrou pela igreja). */
  userId: string;
  /** Nulo = conta pessoal; preenchido = dado compartilhado da igreja. */
  churchId: string | null;
}

async function upsertSong(
  db: Db,
  scope: DataScope,
  song: Song,
): Promise<string> {
  const storedClientId = scope.churchId
    ? churchClientId(scope.churchId, song.id)
    : song.id;
  const existing = (await db.song.findFirst({
    where: scope.churchId
      ? { churchId: scope.churchId, clientId: storedClientId }
      : { userId: scope.userId, churchId: null, clientId: storedClientId },
    select: { id: true },
  })) as { id: string } | null;
  const data = {
    title: song.title,
    artist: song.artist ?? null,
    alternateTitle: song.alternateTitle ?? null,
    composers: song.composers,
    album: song.album ?? null,
    year: song.year ?? null,
    language: song.language,
    musicalKey: song.musicalKey ?? null,
    bpm: song.bpm ?? null,
    timeSignature: song.timeSignature ?? null,
    durationSec: song.durationSec ?? null,
    tags: song.tags,
    categories: song.categories,
    notes: song.notes ?? null,
    ccli: song.ccli ?? null,
    copyright: song.copyright ?? null,
    lyricsSource: song.lyricsSource ?? null,
    favorite: song.favorite,
    archived: song.archived,
    deletedAt: song.deletedAt ? new Date(song.deletedAt) : null,
    lastUsedAt: song.lastUsedAt ? new Date(song.lastUsedAt) : null,
    useCount: song.useCount,
    arrangement: song.arrangement,
    themeId: song.themeId ?? null,
    history: song.history,
  };
  const createdAt = new Date(song.createdAt);
  const row = (existing
    ? await db.song
        .updateMany({
          where: scope.churchId
            ? { id: existing.id, churchId: scope.churchId }
            : { id: existing.id, userId: scope.userId, churchId: null },
          data,
        })
        .then(() => existing)
    : await db.song.create({
        data: {
          ...data,
          userId: scope.userId,
          churchId: scope.churchId,
          clientId: storedClientId,
          // Preserva a data de criação do navegador na primeira subida.
          ...(Number.isNaN(createdAt.getTime()) ? {} : { createdAt }),
        },
      })) as {
    id: string;
  };
  await db.phrase.deleteMany({ where: { songId: row.id } });
  if (song.phrases.length > 0) {
    await db.phrase.createMany({
      data: song.phrases.map((phrase, position) => ({
        songId: row.id,
        clientId: phrase.id,
        text: phrase.text,
        section: phrase.section ?? null,
        custom: phrase.custom === true,
        chords: phrase.chords ?? null,
        position,
      })),
    });
  }
  return row.id;
}

export async function saveSong(userId: string, song: Song): Promise<Song> {
  const db = await getDb();
  await db.$transaction(async (tx) => {
    await upsertSong(tx, { userId, churchId: null }, song);
    await touchSync(tx, userId);
  }, DB_TRANSACTION_OPTIONS);
  return song;
}

export async function deleteSong(userId: string, clientId: string): Promise<boolean> {
  const db = await getDb();
  const existing = (await db.song.findFirst({
    where: { userId, churchId: null, clientId },
    select: { id: true },
  })) as { id: string } | null;
  if (!existing) return false;
  await db.$transaction(async (tx) => {
    await tx.song.deleteMany({
      where: { id: existing.id, userId, churchId: null },
    });
    await touchSync(tx, userId);
  }, DB_TRANSACTION_OPTIONS);
  await recordAudit({
    userId,
    action: "musica.excluir",
    entity: "Song",
    entityId: clientId,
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
  // Uma consulta só resolve todos os ids dentro do escopo do dono;
  // id que não é do usuário (ou não existe) é ignorado, e repetido
  // entra uma vez (unicidade setlist+música).
  const uniqueClientIds = [...new Set(clientIds)];
  if (uniqueClientIds.length === 0) return;
  const songs = (await db.song.findMany({
    where: { userId, churchId: null, clientId: { in: uniqueClientIds } },
    select: { id: true, clientId: true },
  })) as { id: string; clientId: string }[];
  const byClientId = new Map(songs.map((song) => [song.clientId, song.id]));
  const items = uniqueClientIds
    .filter((clientId) => byClientId.has(clientId))
    .map((clientId, position) => ({
      setlistId: setlist.id,
      songId: byClientId.get(clientId)!,
      position,
    }));
  if (items.length > 0) {
    await db.setlistItem.createMany({ data: items });
  }
}

export async function saveSetlist(userId: string, clientIds: string[]): Promise<string[]> {
  const db = await getDb();
  await db.$transaction(async (tx) => {
    await replaceSetlist(tx, userId, clientIds);
    await touchSync(tx, userId);
  }, DB_TRANSACTION_OPTIONS);
  return getSetlist(userId);
}

export async function getSettings(userId: string): Promise<Settings> {
  const db = await getDb();
  const row = await db.userSettings.findUnique({ where: { userId } });
  if (!row) return DEFAULT_SETTINGS;
  // Clamp campo a campo: linha antiga/sem os campos das Fases 4/7, ou
  // com valor fora da faixa, volta ao padrão seguro daquele campo
  // (inclusive a configuração das saídas, em JSON).
  return clampSettings(row);
}

async function replaceSettings(db: Db, userId: string, settings: Settings): Promise<void> {
  // Campos explícitos (nunca espalhar Settings inteiro no Prisma).
  // Fase 8/9: cliente antigo não envia defaultThemeId/customThemes/audio — o
  // schema entrega `undefined` e o Prisma não toca nas colunas, então
  // sincronizar de uma versão antiga não apaga os temas da igreja.
  // Mídia local de tema nunca sobe: o schema já remove o data URL.
  const data = {
    themeIndex: settings.themeIndex,
    wordMs: settings.wordMs,
    bpm: settings.bpm,
    sensitivity: settings.sensitivity,
    pulseMode: settings.pulseMode,
    operatorMode: settings.operatorMode,
    simpleMode: settings.simpleMode,
    transitionType: settings.transitionType,
    transitionMs: settings.transitionMs,
    shortcuts: settings.shortcuts,
    outputs: settings.outputs,
    defaultThemeId: settings.defaultThemeId,
    customThemes: settings.customThemes,
    // Fase 9: cliente antigo não envia audio — undefined não toca na
    // coluna e a configuração de áudio da igreja é preservada.
    audio: settings.audio,
    // Fase 10: cliente antigo não envia bible — undefined preserva
    // favoritos/histórico/listas da Bíblia na nuvem. O texto de
    // tradução importada nunca sobe (fica no computador do operador).
    bible: settings.bible,
    // Fase 11: cliente antigo não envia stageMonitor — undefined
    // preserva layout/mensagens prontas do retorno na nuvem.
    stageMonitor: settings.stageMonitor,
    // Fase 12: cliente antigo não envia remote — undefined preserva a
    // preferência do controle remoto na nuvem. Dispositivos pareados,
    // códigos e tokens nunca sobem por aqui (são do servidor).
    remote: settings.remote,
    // Fase 13: cliente antigo não envia stream — undefined preserva
    // modo/lower-third da transmissão na nuvem. A contagem ao vivo
    // nunca sobe (é do culto).
    stream: settings.stream,
    // Fase 14: cliente antigo não envia sync — undefined preserva a
    // preferência de sincronização na nuvem. Fila/histórico/modo
    // culto são do aparelho e nunca sobem por aqui.
    sync: settings.sync,
    // Fase 19: cliente antigo não envia backup — undefined preserva
    // a preferência de lembrete/retenção na nuvem. Último backup,
    // pontos de restauração e sessão são do aparelho e nunca sobem.
    backup: settings.backup,
    // D31: cliente antigo não envia followAlong — undefined preserva
    // a preferência da letra no celular na nuvem. Código/endereço da
    // sala e leitores nunca sobem por aqui (são do servidor).
    followAlong: settings.followAlong,
    // D39: cliente antigo não envia church — undefined preserva a
    // chave Pix gravada na nuvem.
    church: settings.church,
  };
  await db.userSettings.upsert({
    where: { userId },
    create: { userId, ...data },
    update: { ...data },
  });
}

export async function saveSettings(userId: string, settings: Settings): Promise<Settings> {
  const db = await getDb();
  await db.$transaction(async (tx) => {
    await replaceSettings(tx, userId, settings);
    await touchSync(tx, userId);
  }, DB_TRANSACTION_OPTIONS);
  return settings;
}


// ---- Fase 6: cultos do plano (isolados por usuário, como o resto) ----

interface ServiceRow {
  id: string;
  clientId: string;
  name: string;
  date: string | null;
  time: string | null;
  type: string | null;
  leader: string | null;
  notes: string | null;
  isTemplate: boolean | null;
  completedAt: Date | null;
  // Fase 8: tema padrão do culto (nulo em linha antiga).
  themeId: string | null;
  createdAt: Date;
  updatedAt: Date;
  items: {
    clientId: string;
    type: string;
    title: string;
    notes: string | null;
    responsible: string | null;
    durationSec: number | null;
    themeId: string | null;
    themeIndex: number | null;
    transitionType: string | null;
    transitionMs: number | null;
    groupName: string | null;
    songClientId: string | null;
    bibleReference: string | null;
    body: string | null;
    mediaRef: string | null;
    countdownSec: number | null;
    pixKey: string | null;
    pixName: string | null;
    pixCity: string | null;
    pixAmountCents: number | null;
    goalCents: number | null;
    goalRaisedCents: number | null;
    eventStartsAt: string | null;
    eventEndsAt: string | null;
    eventLocation: string | null;
    eventUrl: string | null;
    position: number;
  }[];
}

function toService(row: ServiceRow): ServicePlan {
  // Saneamento final é do schema (parseServices na borda): tipo/data/
  // transição inválidos voltam ao padrão seguro sem derrubar o culto.
  const [service] = parseServices([
    {
      id: row.clientId,
      name: row.name,
      date: row.date ?? undefined,
      time: row.time ?? undefined,
      type: row.type ?? undefined,
      leader: row.leader ?? undefined,
      notes: row.notes ?? undefined,
      isTemplate: row.isTemplate === true,
      completedAt: row.completedAt?.toISOString(),
      themeId: row.themeId ?? undefined,
      items: [...row.items]
        .sort((a, b) => a.position - b.position)
        .map((item) => ({
          id: item.clientId,
          type: item.type,
          title: item.title,
          notes: item.notes ?? undefined,
          responsible: item.responsible ?? undefined,
          durationSec: item.durationSec ?? undefined,
          themeId: item.themeId ?? undefined,
          themeIndex: item.themeIndex ?? undefined,
          transition: item.transitionType
            ? {
                type: item.transitionType,
                durationMs: item.transitionMs ?? undefined,
              }
            : undefined,
          group: item.groupName ?? undefined,
          songId: item.songClientId ?? undefined,
          bibleReference: item.bibleReference ?? undefined,
          body: item.body ?? undefined,
          mediaRef: item.mediaRef ?? undefined,
          countdownSec: item.countdownSec ?? undefined,
          pixKey: item.pixKey ?? undefined,
          pixName: item.pixName ?? undefined,
          pixCity: item.pixCity ?? undefined,
          pixAmountCents: item.pixAmountCents ?? undefined,
          goalCents: item.goalCents ?? undefined,
          goalRaisedCents: item.goalRaisedCents ?? undefined,
          eventStartsAt: item.eventStartsAt ?? undefined,
          eventEndsAt: item.eventEndsAt ?? undefined,
          eventLocation: item.eventLocation ?? undefined,
          eventUrl: item.eventUrl ?? undefined,
        })),
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    },
  ]);
  return service;
}

export async function listServices(userId: string): Promise<ServicePlan[]> {
  const db = await getDb();
  const rows = (await db.service.findMany({
    where: { userId, churchId: null },
    include: { items: { orderBy: { position: "asc" } } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  })) as ServiceRow[];
  return rows.map(toService).filter(Boolean);
}

async function upsertService(
  db: Db,
  scope: DataScope,
  service: ServicePlan,
): Promise<void> {
  const storedClientId = scope.churchId
    ? churchClientId(scope.churchId, service.id)
    : service.id;
  const existing = (await db.service.findFirst({
    where: scope.churchId
      ? { churchId: scope.churchId, clientId: storedClientId }
      : { userId: scope.userId, churchId: null, clientId: storedClientId },
    select: { id: true },
  })) as { id: string } | null;
  const data = {
    name: service.name,
    date: service.date ?? null,
    time: service.time ?? null,
    type: service.type,
    leader: service.leader ?? null,
    notes: service.notes ?? null,
    isTemplate: service.isTemplate,
    completedAt: service.completedAt ? new Date(service.completedAt) : null,
    themeId: service.themeId ?? null,
  };
  const createdAt = new Date(service.createdAt);
  const row = (existing
    ? await db.service
        .updateMany({
          where: scope.churchId
            ? { id: existing.id, churchId: scope.churchId }
            : { id: existing.id, userId: scope.userId, churchId: null },
          data,
        })
        .then(() => existing)
    : await db.service.create({
        data: {
          ...data,
          userId: scope.userId,
          churchId: scope.churchId,
          clientId: storedClientId,
          ...(Number.isNaN(createdAt.getTime()) ? {} : { createdAt }),
        },
      })) as { id: string };
  await db.serviceItem.deleteMany({ where: { serviceId: row.id } });
  if (service.items.length > 0) {
    await db.serviceItem.createMany({
      data: service.items.map((item, position) => ({
        serviceId: row.id,
        clientId: item.id,
        type: item.type,
        title: item.title,
        notes: item.notes ?? null,
        responsible: item.responsible ?? null,
        durationSec: item.durationSec ?? null,
        themeId: item.themeId ?? null,
        themeIndex: item.themeIndex ?? null,
        transitionType: item.transition?.type ?? null,
        transitionMs: item.transition?.durationMs ?? null,
        groupName: item.group ?? null,
        songClientId: item.songId ?? null,
        bibleReference: item.bibleReference ?? null,
        body: item.body ?? null,
        mediaRef: item.mediaRef ?? null,
        countdownSec: item.countdownSec ?? null,
        pixKey: item.pixKey ?? null,
        pixName: item.pixName ?? null,
        pixCity: item.pixCity ?? null,
        pixAmountCents: item.pixAmountCents ?? null,
        goalCents: item.goalCents ?? null,
        goalRaisedCents: item.goalRaisedCents ?? null,
        eventStartsAt: item.eventStartsAt ?? null,
        eventEndsAt: item.eventEndsAt ?? null,
        eventLocation: item.eventLocation ?? null,
        eventUrl: item.eventUrl ?? null,
        position,
      })),
    });
  }
}

async function replaceServices(
  db: Db,
  userId: string,
  services: ServicePlan[],
  activeServiceId: string | null,
): Promise<void> {
  const keep = new Set(services.map((service) => service.id));
  const existing = (await db.service.findMany({
    where: { userId, churchId: null },
    select: { id: true, clientId: true },
  })) as { id: string; clientId: string }[];
  const removedIds = existing
    .filter((row) => !keep.has(row.clientId))
    .map((row) => row.id);
  if (removedIds.length > 0) {
    await db.service.deleteMany({
      where: { id: { in: removedIds }, userId, churchId: null },
    });
  }
  for (const service of services) {
    await upsertService(db, { userId, churchId: null }, service);
  }
  await db.userSettings.upsert({
    where: { userId },
    create: { userId, activeServiceClientId: activeServiceId },
    update: { activeServiceClientId: activeServiceId },
  });
}

async function getActiveServiceId(userId: string): Promise<string | null> {
  const db = await getDb();
  const row = (await db.userSettings.findUnique({
    where: { userId },
    select: { activeServiceClientId: true },
  })) as { activeServiceClientId: string | null } | null;
  return row?.activeServiceClientId ?? null;
}

interface SyncStateRow {
  updatedAt: Date;
  lastOperationId: string | null;
  deviceId: string | null;
  version: number;
}

/**
 * Marca a escrita na nuvem (Fase 14): versão monotônica, última
 * operação aplicada (idempotência) e aparelho que escreveu.
 * Chamadas sem operação (rotas antigas de música/setlist) só
 * avançam a marca, como antes.
 */
async function touchSync(
  db: Db,
  userId: string,
  operation?: { operationId?: string; deviceId?: string },
): Promise<SyncStateRow> {
  const row = (await db.syncState.upsert({
    where: { userId },
    create: {
      userId,
      version: 1,
      lastOperationId: operation?.operationId ?? null,
      deviceId: operation?.deviceId ?? null,
    },
    update: {
      version: { increment: 1 },
      ...(operation?.operationId
        ? { lastOperationId: operation.operationId }
        : {}),
      ...(operation?.deviceId ? { deviceId: operation.deviceId } : {}),
    },
  })) as SyncStateRow;
  return row;
}

export async function getSnapshot(userId: string): Promise<SyncSnapshot> {
  const db = await getDb();
  const [songs, legacySetlist, settings, storedServices, storedActiveId, sync] =
    await Promise.all([
      listSongs(userId),
      getSetlist(userId),
      getSettings(userId),
      listServices(userId),
      getActiveServiceId(userId),
      db.syncState.findUnique({ where: { userId } }) as Promise<SyncStateRow | null>,
    ]);
  // Nuvem antiga (só setlist): migra para culto sem data na leitura;
  // a próxima escrita do cliente grava os cultos de verdade.
  const { services, activeServiceId } = ensureServices({
    services: storedServices,
    activeServiceId: storedActiveId,
    setlist: legacySetlist,
    songs,
  });
  const active = activeService(services, activeServiceId);
  const snapshot: SyncSnapshot = {
    songs,
    setlist: active ? deriveSetlist(active, songs) : legacySetlist,
    settings,
    services,
    activeServiceId,
    updatedAt: sync?.updatedAt.toISOString() ?? new Date(0).toISOString(),
  };
  // Fase 14: metadados para o cliente detectar edição simultânea
  // contra a base comum (impressões digitais do estado da nuvem).
  snapshot.syncMeta = {
    version: 1,
    deviceId: sync?.deviceId ?? "nuvem",
    lastSyncedAt: sync ? snapshot.updatedAt : null,
    baseUpdatedAt: sync ? snapshot.updatedAt : null,
    baseFingerprints: itemFingerprints(snapshot),
    ...(sync?.lastOperationId
      ? { lastOperationId: sync.lastOperationId }
      : {}),
    serverVersion: sync?.version ?? 0,
  };
  // Saneamento P0-3: exclusões conhecidas acompanham o snapshot.
  const tombstones = (await db.syncTombstone.findMany({
    where: { userId },
    orderBy: { version: "asc" },
    take: 1000,
  })) as { entityType: string; clientId: string; version: number }[];
  snapshot.tombstones = tombstones.map((t) => ({
    entityType: t.entityType,
    clientId: t.clientId,
    version: t.version,
  }));
  return snapshot;
}

export interface ReplaceSnapshotResult {
  snapshot: SyncSnapshot;
  /** Mesma operação reenviada: confirmada sem reaplicar (idempotência). */
  deduplicated: boolean;
  /**
   * Outro aparelho escreveu depois da base que este cliente conhece:
   * nada foi sobrescrito; o snapshot devolvido é o atual da nuvem
   * para o cliente mesclar item a item / pedir decisão ao operador.
   */
  conflict: boolean;
}

/**
 * Substitui o estado do usuário pelo snapshot recebido
 * (Saneamento P0-3):
 * - decisão, claim de versão, dados, tombstones e registro da
 *   operação acontecem na MESMA transação; o claim é um update
 *   condicional por versão — corrida entre dois aparelhos tem um
 *   vencedor e o outro recebe conflito (409), sem sobrescrita;
 * - idempotência persistente (SyncOperation): reenvio de operação
 *   antiga confirma sem reaplicar;
 * - cliente antigo sem base não contorna: com estado existente,
 *   conflito para mesclar;
 * - exclusão grava tombstone; snapshot com base anterior à exclusão
 *   não ressuscita o item (ele é retirado do snapshot aplicado).
 */
export async function replaceSnapshot(
  userId: string,
  snapshot: SyncSnapshot,
): Promise<ReplaceSnapshotResult> {
  const db = await getDb();
  type Outcome =
    | { kind: "duplicada" | "conflito" }
    | { kind: "aplicada"; version: number; songs: number; services: number };
  const outcome = await db.$transaction(async (tx): Promise<Outcome> => {
    const current = (await tx.syncState.findUnique({
      where: { userId },
    })) as SyncStateRow | null;
    const currentVersion = current?.version ?? 0;
    let operationAlreadyApplied = false;
    if (snapshot.syncOperationId) {
      const seen = await tx.syncOperation.findFirst({
        where: { userId, operationId: snapshot.syncOperationId },
        select: { id: true },
      });
      operationAlreadyApplied = Boolean(seen);
    }
    const decision = decideServerSyncV2({
      currentVersion,
      // Sem linha de sync = conta sem estado; com linha versão 0
      // (criada por rota antiga) o timestamp manda na base legada.
      currentUpdatedAt: current ? current.updatedAt.toISOString() : null,
      operationAlreadyApplied,
      baseVersion: snapshot.syncBaseVersion,
      baseUpdatedAt: snapshot.syncBaseUpdatedAt,
    });
    if (decision !== "aplicar") {
      return { kind: decision === "duplicada" ? "duplicada" : "conflito" };
    }
    // Claim atômico da próxima versão.
    const nextVersion = currentVersion + 1;
    if (!current) {
      await tx.syncState.create({
        data: {
          userId,
          version: nextVersion,
          lastOperationId: snapshot.syncOperationId ?? null,
          deviceId: snapshot.syncMeta?.deviceId ?? null,
        },
      });
    } else {
      const claimed = (await tx.syncState.updateMany({
        where: { userId, version: currentVersion },
        data: {
          version: nextVersion,
          ...(snapshot.syncOperationId
            ? { lastOperationId: snapshot.syncOperationId }
            : {}),
          ...(snapshot.syncMeta?.deviceId
            ? { deviceId: snapshot.syncMeta.deviceId }
            : {}),
        },
      })) as { count: number };
      if (claimed.count !== 1) return { kind: "conflito" };
    }

    // Tombstones: item excluído depois da base do cliente não volta.
    const tombstones = (await tx.syncTombstone.findMany({
      where: { userId },
    })) as { entityType: string; clientId: string; version: number }[];
    const blockedSongs = new Set(
      tombstones
        .filter(
          (t) =>
            t.entityType === "song" &&
            tombstoneBlocks({
              tombstoneVersion: t.version,
              baseVersion: snapshot.syncBaseVersion,
            }),
        )
        .map((t) => t.clientId),
    );
    const blockedServices = new Set(
      tombstones
        .filter(
          (t) =>
            t.entityType === "service" &&
            tombstoneBlocks({
              tombstoneVersion: t.version,
              baseVersion: snapshot.syncBaseVersion,
            }),
        )
        .map((t) => t.clientId),
    );
    const songs = snapshot.songs.filter((song) => !blockedSongs.has(song.id));
    const { services: ensuredServices, activeServiceId } = ensureServices({
      services: parseServices(snapshot.services),
      activeServiceId: snapshot.activeServiceId,
      setlist: snapshot.setlist,
      songs,
    });
    const services = ensuredServices.filter(
      (service) => !blockedServices.has(service.id),
    );
    // Recriação explícita (base já conhecia a exclusão) derruba o
    // tombstone do item que voltou.
    for (const song of songs) {
      await tx.syncTombstone.deleteMany({
        where: { userId, entityType: "song", clientId: song.id },
      });
    }
    for (const service of services) {
      await tx.syncTombstone.deleteMany({
        where: { userId, entityType: "service", clientId: service.id },
      });
    }

    const keep = new Set(songs.map((song) => song.id));
    const existing = (await tx.song.findMany({
      where: { userId, churchId: null },
      select: { id: true, clientId: true },
    })) as { id: string; clientId: string }[];
    const removed = existing.filter((row) => !keep.has(row.clientId));
    if (removed.length > 0) {
      await tx.song.deleteMany({
        where: { id: { in: removed.map((r) => r.id) }, userId, churchId: null },
      });
      for (const row of removed) {
        await tx.syncTombstone.upsert({
          where: {
            userId_entityType_clientId: {
              userId,
              entityType: "song",
              clientId: row.clientId,
            },
          },
          create: {
            userId,
            entityType: "song",
            clientId: row.clientId,
            version: nextVersion,
          },
          update: { version: nextVersion, deletedAt: new Date() },
        });
      }
    }
    for (const song of songs) {
      await upsertSong(tx, { userId, churchId: null }, song);
    }
    const active = activeService(services, activeServiceId);
    await replaceSetlist(
      tx,
      userId,
      active ? deriveSetlist(active, songs) : snapshot.setlist,
    );
    await replaceSettings(tx, userId, snapshot.settings);
    // Serviços removidos também viram tombstone.
    const keepServices = new Set(services.map((service) => service.id));
    const existingServices = (await tx.service.findMany({
      where: { userId, churchId: null },
      select: { clientId: true },
    })) as { clientId: string }[];
    await replaceServices(tx, userId, services, activeServiceId);
    for (const row of existingServices) {
      if (!keepServices.has(row.clientId)) {
        await tx.syncTombstone.upsert({
          where: {
            userId_entityType_clientId: {
              userId,
              entityType: "service",
              clientId: row.clientId,
            },
          },
          create: {
            userId,
            entityType: "service",
            clientId: row.clientId,
            version: nextVersion,
          },
          update: { version: nextVersion, deletedAt: new Date() },
        });
      }
    }
    if (snapshot.syncOperationId) {
      await tx.syncOperation.create({
        data: {
          userId,
          operationId: snapshot.syncOperationId,
          version: nextVersion,
        },
      });
    }
    return {
      kind: "aplicada",
      version: nextVersion,
      songs: songs.length,
      services: services.length,
    };
  }, DB_TRANSACTION_OPTIONS);

  if (outcome.kind !== "aplicada") {
    return {
      snapshot: await getSnapshot(userId),
      deduplicated: outcome.kind === "duplicada",
      conflict: outcome.kind === "conflito",
    };
  }
  await recordAudit({
    userId,
    action: "sync.snapshot",
    entity: "SyncState",
    metadata: {
      musicas: outcome.songs,
      cultos: outcome.services,
      versaoServidor: outcome.version,
    },
  });
  // Devolve o estado REAL gravado (com exclusões por tombstone
  // aplicadas), para o cliente convergir em vez de presumir o eco.
  return {
    snapshot: await getSnapshot(userId),
    deduplicated: false,
    conflict: false,
  };
}

// ------------------------------------- dados compartilhados da igreja
// Fase 16: biblioteca e plano da igreja (churchId preenchido).
// Quem chama é a rota, que já conferiu o vínculo e a permissão
// do papel (lib/accounts.ts) — aqui o isolamento é repetido no
// filtro de toda leitura/escrita (churchId sempre presente), e
// o id exposto é o clientId sem o prefixo da igreja. O snapshot
// pessoal não enxerga estas linhas (churchId: null lá em cima),
// então sincronizar a conta nunca apaga o que é da igreja.

export async function listChurchSongs(churchId: string): Promise<Song[]> {
  const db = await getDb();
  const rows = (await db.song.findMany({
    where: { churchId },
    include: { phrases: { orderBy: { position: "asc" } } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  })) as SongRow[];
  return rows.map((row) => ({
    ...toSong(row),
    id: unprefixChurchClientId(churchId, row.clientId),
  }));
}

export async function saveChurchSong(
  churchId: string,
  actorUserId: string,
  song: Song,
): Promise<Song> {
  const db = await getDb();
  await db.$transaction(async (tx) => {
    await upsertSong(tx, { userId: actorUserId, churchId }, song);
  }, DB_TRANSACTION_OPTIONS);
  await recordAudit({
    userId: actorUserId,
    churchId,
    action: "igreja.biblioteca-salvar",
    entity: "Song",
    entityId: song.id,
    metadata: { titulo: song.title },
  });
  return song;
}

export async function deleteChurchSong(
  churchId: string,
  actorUserId: string,
  clientId: string,
): Promise<boolean> {
  const db = await getDb();
  const storedClientId = churchClientId(churchId, clientId);
  const existing = (await db.song.findFirst({
    where: { churchId, clientId: storedClientId },
    select: { id: true },
  })) as { id: string } | null;
  if (!existing) return false;
  await db.song.deleteMany({ where: { id: existing.id, churchId } });
  await recordAudit({
    userId: actorUserId,
    churchId,
    action: "igreja.biblioteca-excluir",
    entity: "Song",
    entityId: clientId,
  });
  return true;
}

export async function listChurchServices(
  churchId: string,
): Promise<ServicePlan[]> {
  const db = await getDb();
  const rows = (await db.service.findMany({
    where: { churchId },
    include: { items: { orderBy: { position: "asc" } } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  })) as ServiceRow[];
  return rows
    .map((row) =>
      toService({
        ...row,
        clientId: unprefixChurchClientId(churchId, row.clientId),
      }),
    )
    .filter(Boolean);
}

export async function saveChurchService(
  churchId: string,
  actorUserId: string,
  service: ServicePlan,
): Promise<ServicePlan> {
  const db = await getDb();
  await db.$transaction(async (tx) => {
    await upsertService(tx, { userId: actorUserId, churchId }, service);
  }, DB_TRANSACTION_OPTIONS);
  await recordAudit({
    userId: actorUserId,
    churchId,
    action: "igreja.plano-salvar",
    entity: "Service",
    entityId: service.id,
    metadata: { nome: service.name },
  });
  return service;
}

export async function deleteChurchService(
  churchId: string,
  actorUserId: string,
  clientId: string,
): Promise<boolean> {
  const db = await getDb();
  const storedClientId = churchClientId(churchId, clientId);
  const existing = (await db.service.findFirst({
    where: { churchId, clientId: storedClientId },
    select: { id: true },
  })) as { id: string } | null;
  if (!existing) return false;
  await db.service.deleteMany({ where: { id: existing.id, churchId } });
  await recordAudit({
    userId: actorUserId,
    churchId,
    action: "igreja.plano-excluir",
    entity: "Service",
    entityId: clientId,
  });
  return true;
}
