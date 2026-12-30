import {
  backupContentChecksum,
  serializeBackup,
  type BackupData,
} from "./backup";
import { newId, parseLyrics } from "./lyrics";
import {
  addRestorePoint,
  normalizeBackupReminderState,
  normalizeOperatorSession,
  normalizeRestorePoints,
  pruneRestorePoints,
  recordBackupExport,
  restorePointBytes,
  snoozeBackupReminder,
  type BackupReminderState,
  type OperatorSession,
  type RestorePoint,
  type RestorePointReason,
} from "./recovery";
import {
  clampSettings,
  DEFAULT_SETTINGS,
  parseBibleHistory,
  parseLocalStateMessage,
  parseServices,
  parseSetlist,
  parseSongs,
  parseStoredSnapshot,
  resolveActiveServiceId,
  type LocalStateMessage,
} from "./schemas";
import {
  activeService,
  deriveSetlist,
  ensureServices,
} from "./service-plan";
import { browserChannel } from "./platform/channel";
import { browserStorage } from "./platform/storage";
import {
  estimateBrowserStorage,
  idbGetEntry,
  idbGetMany,
  idbSet,
  idbSetEntryResult,
  idbUpdateEntryResult,
  isIndexedDbAvailable,
  scheduleIdbMirror,
} from "./platform/idb";
import {
  mediaLibraryUsage,
  normalizeMediaLibrary,
  serializeMediaLibrary,
  type MediaAsset,
} from "./media-library";
import {
  appendHistory,
  createSyncMeta,
  createSyncOperation,
  emptySyncQueue,
  normalizeSyncMeta,
  parseSyncHistory,
  parseSyncQueue,
  planStorageMigration,
  storedTextBytes,
  type StorageMigrationStep,
  type SyncHistoryEntry,
  type SyncQueueState,
} from "./offline";
import type { SyncMeta } from "./types";
import { isValidLogoDataUrl } from "./operator";
import { isValidThemeMediaDataUrl } from "./theme-studio";
import { createSong } from "./library";
import {
  normalizePerformanceMode,
  type PerformanceMode,
} from "./performance";
import { pruneSetlist } from "./setlist";
import { normalizeBibleSettings } from "./bible-library";
import { bookByCode } from "./bible";
import type { SyncSnapshot } from "./sync";
import {
  normalizeWindowGeometries,
  normalizeWindowGeometry,
  type WindowGeometry,
} from "./outputs";
import type { OutputRole, ServicePlan, Settings, Song } from "./types";
import {
  isScopedKeyFor,
  LOCAL_CONTEXT,
  scopedStorageKey,
  storageContextId,
  type StorageContext,
} from "./namespace";

export type { StorageContext };

/**
 * Contexto ativo de armazenamento (Saneamento P0-2). Começa no modo
 * local (chaves legadas); ao logar, o operador troca para o namespace
 * da conta (id imutável) e tudo — biblioteca, planos, configurações,
 * temas, mídia, histórico, backups, fila, metadados de sync — passa a
 * ler/gravar só ali. Trocar de conta nunca mescla namespaces.
 */
let activeContext: StorageContext = LOCAL_CONTEXT;

export function getStorageContext(): StorageContext {
  return activeContext;
}

export function setStorageContext(context: StorageContext): StorageContext {
  const previous = activeContext;
  activeContext = context;
  return previous;
}

/** Executa leitura pontual em outro contexto (ex.: importação explícita do legado). */
export function withStorageContext<T>(
  context: StorageContext,
  work: () => T,
): T {
  const previous = setStorageContext(context);
  try {
    return work();
  } finally {
    activeContext = previous;
  }
}

function physicalKey(key: string): string {
  return scopedStorageKey(key, activeContext);
}

/** Evento `storage` de outra aba pertence a esta chave neste contexto? */
export function isActiveStorageKey(
  physical: string | null,
  baseKey: string,
): boolean {
  return isScopedKeyFor(physical, baseKey, activeContext);
}

export { DEFAULT_SETTINGS };

/**
 * Camada de persistência local do LouvorPro (localStorage + IndexedDB).
 *
 * Fase 3: o navegador continua sendo a fonte imediata (o culto não pode
 * depender da internet); logado, o snapshot local sincroniza com a nuvem
 * via /api/state — ver lib/sync.ts e components/AccountPanel.tsx.
 *
 * Fase 14 (offline-first, decisão D23): os dados grandes (biblioteca,
 * cultos, preferências, mídia de temas/logo, traduções importadas e a
 * fila de sync) ganham espelho durável no IndexedDB, com migração sem
 * perda do localStorage atual e restauração quando o armazenamento
 * síncrono some/enche. Sem IndexedDB, tudo segue só no localStorage
 * (fallback gracioso, limite declarado no painel). A leitura do culto
 * continua síncrona e imediata; o espelho é assíncrono e coalescido.
 *
 * Toda leitura é validada (lib/schemas.ts): dado corrompido é descartado
 * com fallback seguro. Toda escrita devolve sucesso/falha e avisa os
 * ouvintes registrados, para a interface mostrar um aviso compreensível
 * sem travar o culto.
 */

export const STORAGE_KEYS = {
  songs: "louvorpro.songs.v1",
  setlist: "louvorpro.setlist.v1",
  // Fase 6: cultos/modelos/histórico e o culto ativo. O setlist acima
  // continua gravado como espelho legado do culto ativo.
  services: "louvorpro.services.v1",
  activeService: "louvorpro.active-service.v1",
  settings: "louvorpro.settings.v1",
  bibleHistory: "louvorpro.bible-history.v1",
  seeded: "louvorpro.seeded.v1",
  updatedAt: "louvorpro.updated-at.v1",
  queue: "louvorpro.offline-queue.v1",
  // Logo da igreja (Fase 4): só neste navegador — não vai para a nuvem
  // nem para o backup (é imagem grande e específica deste computador).
  churchLogo: "louvorpro.church-logo.v1",
  // Posição/tamanho das janelas de saída (Fase 7): só neste computador
  // (layout de monitores), fora de nuvem e backup — como o logo.
  outputWindows: "louvorpro.output-windows.v1",
  // Mídia local dos temas (Fase 8): imagem/vídeo de fundo enviados,
  // por id de tema. Só neste navegador — fora de Settings, backup,
  // nuvem e pacote de tema; o tema guarda só o nome do arquivo.
  themeMedia: "louvorpro.theme-media.v1",
  // Texto de traduções bíblicas importadas (Fase 10): só neste
  // navegador — fora de Settings/backup/nuvem, como a mídia de tema.
  // O cadastro (nome/crédito/licença) viaja em Settings.bible.
  bibleTranslations: "louvorpro.bible-translations.v1",
  bibleTranslationsV2: "louvorpro.bible-translations.v2",
  bibleTranslationsPing: "louvorpro.bible-translations-ping.v2",
  // Fase 14: metadados de sync (aparelho/base comum), histórico de
  // sincronizações, modo culto, id do aparelho e marcas de gravação
  // para a migração IndexedDB. Tudo local deste navegador — fila,
  // histórico, metadados e modo culto nunca sobem para nuvem/backup.
  syncMeta: "louvorpro.sync-meta.v1",
  syncHistory: "louvorpro.sync-history.v1",
  serviceMode: "louvorpro.service-mode.v1",
  deviceId: "louvorpro.device-id.v1",
  storageMeta: "louvorpro.storage-meta.v1",
  // Dono da fila pendente: trocar de conta não pode enviar a fila
  // da conta anterior para a nova (os dados locais continuam aqui).
  syncOwner: "louvorpro.sync-owner.v1",
  // Modo de desempenho (Fase 18): é do hardware DESTE computador —
  // fora de Settings, nuvem e backup, como a geometria das janelas.
  performanceMode: "louvorpro.performance-mode.v1",
  // Fase 19: pontos de restauração locais, metadados do lembrete de
  // backup e sessão do operador interrompida. Tudo só neste
  // navegador — nunca sobe para nuvem/backup/exportação (restaurar
  // em outro computador não traz ponto nem finge backup feito aqui).
  // D33: biblioteca de mídia local (imagens do plano). O documento
  // com os arquivos mora no IndexedDB (chave física com namespace da
  // conta/igreja, como o resto); o localStorage guarda só o aviso de
  // mudança entre abas e, sem IndexedDB, o documento de reserva.
  // Fora de Settings/backup/nuvem/sync — nunca sincroniza.
  mediaLibrary: "louvorpro.media-library.v1",
  mediaLibraryPing: "louvorpro.media-library-ping.v1",
  restorePoints: "louvorpro.restore-points.v1",
  backupMeta: "louvorpro.backup-meta.v1",
  operatorSession: "louvorpro.operator-session.v1",
} as const;

/**
 * Chaves espelhadas no IndexedDB (Fase 14): os dados grandes e os que
 * não podem se perder ao fechar o navegador. Chaves pequenas de
 * sessão (seed, geometria de janela) ficam só no localStorage.
 */
export const MIRRORED_STORAGE_KEYS: readonly string[] = [
  STORAGE_KEYS.songs,
  STORAGE_KEYS.services,
  STORAGE_KEYS.settings,
  STORAGE_KEYS.setlist,
  STORAGE_KEYS.activeService,
  STORAGE_KEYS.queue,
  STORAGE_KEYS.churchLogo,
  STORAGE_KEYS.themeMedia,
  STORAGE_KEYS.syncMeta,
  STORAGE_KEYS.syncHistory,
  STORAGE_KEYS.updatedAt,
  // Fase 19: pontos de restauração são grandes e precisam sobreviver
  // à limpeza do armazenamento síncrono, como a biblioteca.
  STORAGE_KEYS.restorePoints,
  STORAGE_KEYS.operatorSession,
];

const KEYS = STORAGE_KEYS;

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
  return createSong({
    title: "Exemplo — Manhã raiando",
    artist: "Texto original do LouvorPro",
    categories: ["Exemplo"],
    notes: "Música de exemplo com texto original, só para testar o fluxo.",
    phrases: parseLyrics(EXAMPLE_LYRICS),
  });
}

// ---- Erros de gravação: retorno + notificação ----

export interface StorageWriteError {
  key: string;
  message: string;
}

type StorageErrorListener = (error: StorageWriteError) => void;
const storageErrorListeners = new Set<StorageErrorListener>();
type StorageSuccessListener = (key: string) => void;
const storageSuccessListeners = new Set<StorageSuccessListener>();

/** Avisa quando uma chave volta a gravar (para limpar o banner de erro). */
export function onStorageWriteSuccess(
  listener: StorageSuccessListener,
): () => void {
  storageSuccessListeners.add(listener);
  return () => storageSuccessListeners.delete(listener);
}

/** Avisa quando salvar localmente falha (armazenamento cheio/bloqueado). */
export function onStorageWriteError(
  listener: StorageErrorListener,
): () => void {
  storageErrorListeners.add(listener);
  return () => storageErrorListeners.delete(listener);
}

function notifyStorageError(key: string): void {
  const error: StorageWriteError = {
    key,
    message:
      "Não consegui salvar neste navegador (armazenamento cheio ou bloqueado). " +
      "O culto continua, mas as alterações podem se perder ao fechar — " +
      "exporte um backup na aba Músicas.",
  };
  for (const listener of storageErrorListeners) {
    try {
      listener(error);
    } catch {
      // Ouvinte quebrado não pode derrubar a gravação.
    }
  }
  try {
    window.dispatchEvent(
      new CustomEvent("louvorpro:storage-error", { detail: error }),
    );
  } catch {
    // Sem window (SSR/testes): o retorno booleano já sinaliza.
  }
}

function readRaw(key: string): string | null {
  try {
    return browserStorage.get(physicalKey(key));
  } catch {
    return null;
  }
}

function readJson(key: string): unknown {
  const raw = readRaw(key);
  if (raw === null) return null;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

/** Marcas de gravação por chave (para a migração IndexedDB decidir). */
function readStorageMeta(): Record<string, number> {
  const raw = readJson(KEYS.storageMeta);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const meta: Record<string, number> = {};
  for (const [key, at] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof at === "number" && Number.isFinite(at)) meta[key] = at;
  }
  return meta;
}

function markStorageWritten(key: string, at: number): void {
  try {
    browserStorage.set(
      physicalKey(KEYS.storageMeta),
      JSON.stringify({ ...readStorageMeta(), [key]: at }),
    );
  } catch {
    // Marca é auxiliar da migração; sem ela, o local vence (seguro).
  }
}

/** Grava e devolve true/false; em falha, notifica os ouvintes. */
export function writeLocal(key: string, value: unknown): boolean {
  const physical = physicalKey(key);
  try {
    const text = JSON.stringify(value);
    browserStorage.set(physical, text);
    // Fase 14: espelho durável dos dados grandes no IndexedDB
    // (assíncrono/coalescido; falha do espelho nunca trava o culto).
    if (MIRRORED_STORAGE_KEYS.includes(key)) {
      const at = Date.now();
      markStorageWritten(physical, at);
      scheduleIdbMirror(physical, { value: text, savedAt: at });
    }
    for (const listener of storageSuccessListeners) {
      try {
        listener(key);
      } catch {
        // Ouvinte quebrado não pode derrubar a gravação.
      }
    }
    return true;
  } catch {
    // localStorage cheio/bloqueado: o espelho no IndexedDB ainda
    // guarda o dado (restaurado na próxima abertura), mas o retorno
    // continua false para o banner honesto aparecer.
    if (MIRRORED_STORAGE_KEYS.includes(key)) {
      try {
        scheduleIdbMirror(physical, {
          value: JSON.stringify(value),
          savedAt: Date.now(),
        });
      } catch {
        // Sem espelho também: o banner já avisa para exportar backup.
      }
    }
    notifyStorageError(key);
    return false;
  }
}

function removeLocal(key: string): boolean {
  const physical = physicalKey(key);
  try {
    browserStorage.remove(physical);
    if (MIRRORED_STORAGE_KEYS.includes(key)) {
      scheduleIdbMirror(physical, null);
    }
    return true;
  } catch {
    notifyStorageError(key);
    return false;
  }
}

// ---- Seed da música de exemplo (uma única vez) ----

export interface SeedDecision {
  /** Criar a música de exemplo agora. */
  shouldSeed: boolean;
  /** Gravar a flag de "já semeado" (migração de quem já tinha dados). */
  markSeeded: boolean;
}

/**
 * Lógica pura do seed: o exemplo só nasce na primeiríssima abertura.
 * Quem já tinha músicas ou setlist (versões antigas, sem flag) é marcado
 * como semeado sem ganhar o exemplo — e excluir todas as músicas depois
 * disso nunca recria o exemplo.
 */
export function decideSeed(input: {
  seeded: boolean;
  songsCount: number;
  setlistCount: number;
}): SeedDecision {
  if (input.seeded) return { shouldSeed: false, markSeeded: false };
  if (input.songsCount > 0 || input.setlistCount > 0) {
    return { shouldSeed: false, markSeeded: true };
  }
  return { shouldSeed: true, markSeeded: true };
}

export function isSeeded(): boolean {
  const raw = readRaw(KEYS.seeded);
  return raw === "true" || raw === "1";
}

export function markSeeded(): boolean {
  return writeLocal(KEYS.seeded, true);
}

// ---- Leituras validadas a partir do texto bruto (evento storage) ----

export function parseStoredSongs(raw: string | null): Song[] {
  if (!raw) return [];
  try {
    return parseSongs(JSON.parse(raw) as unknown);
  } catch {
    return [];
  }
}

export function parseStoredSetlist(raw: string | null): string[] {
  if (!raw) return [];
  try {
    return parseSetlist(JSON.parse(raw) as unknown);
  } catch {
    return [];
  }
}

export function parseStoredSettings(raw: string | null): Settings {
  if (!raw) return { ...DEFAULT_SETTINGS };
  try {
    return clampSettings(JSON.parse(raw) as unknown);
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function parseStoredServices(raw: string | null): ServicePlan[] {
  if (!raw) return [];
  try {
    return parseServices(JSON.parse(raw) as unknown);
  } catch {
    return [];
  }
}

export function parseStoredActiveService(raw: string | null): string | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as unknown;
    return typeof value === "string" && value.length <= 120 ? value : null;
  } catch {
    return null;
  }
}

// ---- Músicas / setlist / preferências ----

export function loadSongs(): Song[] {
  const songs = parseSongs(readJson(KEYS.songs));
  const setlist = parseSetlist(readJson(KEYS.setlist));
  // P0-2: exemplo só nasce no modo local; namespace de conta vazio
  // espera a nuvem/importação explícita, sem dado fictício.
  const decision = decideSeed({
    seeded: isSeeded() || activeContext.kind !== "local",
    songsCount: songs.length,
    setlistCount: setlist.length,
  });

  if (!decision.shouldSeed) {
    if (decision.markSeeded) markSeeded();
    return songs;
  }

  const seed = [exampleSong()];
  writeLocal(KEYS.songs, seed);
  if (setlist.length === 0 && readRaw(KEYS.setlist) === null) {
    writeLocal(KEYS.setlist, [seed[0].id]);
  }
  markSeeded();
  return seed;
}

export function saveSongs(songs: Song[]): boolean {
  return writeLocal(KEYS.songs, parseSongs(songs));
}

export function loadSetlist(songs?: Song[]): string[] {
  const setlist = parseSetlist(readJson(KEYS.setlist));
  return songs ? pruneSetlist(setlist, songs) : setlist;
}

export function saveSetlist(setlist: string[]): boolean {
  return writeLocal(KEYS.setlist, parseSetlist(setlist));
}

export function loadSettings(): Settings {
  const raw = readJson(KEYS.settings);
  const settings = clampSettings(raw);
  // Migração Fase 10: preferências antigas sem `bible` herdam o
  // histórico de versículos da Fase 2 (rótulos) sem perda; a próxima
  // gravação já persiste no formato novo.
  const hasBible =
    raw !== null &&
    typeof raw === "object" &&
    "bible" in (raw as Record<string, unknown>);
  if (!hasBible) {
    settings.bible = normalizeBibleSettings(undefined, loadBibleHistory());
  }
  return settings;
}

export function saveSettings(settings: Settings): boolean {
  return writeLocal(KEYS.settings, clampSettings(settings));
}

export function loadServices(): ServicePlan[] {
  return parseServices(readJson(KEYS.services));
}

export function saveServices(services: ServicePlan[]): boolean {
  return writeLocal(KEYS.services, parseServices(services));
}

export function loadActiveServiceId(): string | null {
  const value = readJson(KEYS.activeService);
  return typeof value === "string" && value.length <= 120 ? value : null;
}

export function saveActiveServiceId(activeServiceId: string | null): boolean {
  return writeLocal(KEYS.activeService, activeServiceId);
}

/**
 * Estado inicial completo. Fase 6: sem cultos gravados, o setlist
 * antigo vira um culto sem data (migração gravada na hora, para o id
 * ficar estável) e o setlist devolvido é o espelho do culto ativo.
 */
export function loadInitialLocalState(): {
  songs: Song[];
  setlist: string[];
  settings: Settings;
  services: ServicePlan[];
  activeServiceId: string | null;
} {
  const songs = loadSongs();
  const legacySetlist = loadSetlist(songs);
  const { services, activeServiceId, migrated } = ensureServices({
    services: loadServices(),
    activeServiceId: loadActiveServiceId(),
    setlist: legacySetlist,
    songs,
  });
  if (migrated) {
    saveServices(services);
    saveActiveServiceId(activeServiceId);
  }
  const active = activeService(services, activeServiceId);
  return {
    songs,
    setlist: active ? deriveSetlist(active, songs) : legacySetlist,
    settings: loadSettings(),
    services,
    activeServiceId,
  };
}

/** Referências bíblicas projetadas recentemente, para repetir rápido. */
export function loadBibleHistory(): string[] {
  return parseBibleHistory(readJson(KEYS.bibleHistory));
}

export function saveBibleHistory(history: string[]): boolean {
  return writeLocal(KEYS.bibleHistory, parseBibleHistory(history));
}

// ---- Fase 3: snapshot local, fila offline e marca de sincronização ----

export function loadLocalUpdatedAt(): string {
  const value = readJson(KEYS.updatedAt);
  return typeof value === "string" &&
    value.length <= 40 &&
    !Number.isNaN(Date.parse(value))
    ? value
    : new Date(0).toISOString();
}

export function saveLocalUpdatedAt(updatedAt: string): boolean {
  return writeLocal(KEYS.updatedAt, updatedAt);
}

export function loadLocalSnapshot(): SyncSnapshot {
  const { songs, setlist, settings, services, activeServiceId } =
    loadInitialLocalState();
  return {
    songs,
    setlist,
    settings,
    services,
    activeServiceId,
    updatedAt: loadLocalUpdatedAt(),
    syncMeta: loadSyncMeta(),
  };
}

export function saveLocalSnapshot(snapshot: SyncSnapshot): boolean {
  const songs = parseSongs(snapshot.songs);
  const { services, activeServiceId } = ensureServices({
    services: parseServices(snapshot.services),
    activeServiceId: snapshot.activeServiceId,
    setlist: snapshot.setlist,
    songs,
  });
  const active = activeService(services, activeServiceId);
  const results = [
    saveSongs(songs),
    saveSetlist(
      active
        ? deriveSetlist(active, songs)
        : pruneSetlist(parseSetlist(snapshot.setlist), songs),
    ),
    saveServices(services),
    saveActiveServiceId(activeServiceId),
    saveSettings(snapshot.settings),
    saveLocalUpdatedAt(snapshot.updatedAt),
    // Snapshot aplicado (nuvem/backup) conta como "já semeado": mesmo
    // vazio, o exemplo não pode reaparecer na próxima abertura.
    markSeeded(),
  ];
  return results.every(Boolean);
}

/** Snapshot saneado para guardar/enviar (cultos garantidos, setlist derivado). */
function sanitizeSnapshot(snapshot: SyncSnapshot): SyncSnapshot {
  const songs = parseSongs(snapshot.songs);
  const { services, activeServiceId } = ensureServices({
    services: parseServices(snapshot.services),
    activeServiceId: snapshot.activeServiceId,
    setlist: snapshot.setlist,
    songs,
  });
  const active = activeService(services, activeServiceId);
  return {
    songs,
    setlist: active
      ? deriveSetlist(active, songs)
      : pruneSetlist(parseSetlist(snapshot.setlist), songs),
    settings: clampSettings(snapshot.settings),
    services,
    activeServiceId,
    updatedAt: snapshot.updatedAt,
    ...(snapshot.syncMeta ? { syncMeta: snapshot.syncMeta } : {}),
  };
}

/**
 * Fila de sincronização persistida (Fase 14): operações com ordem,
 * id único (idempotência) e retry com backoff — nada se perde ao
 * fechar o navegador. A fila antiga (só o snapshot pendente, mesma
 * chave) migra sem perda na leitura (lib/offline.ts).
 */
export function loadSyncQueue(): SyncQueueState {
  const queue = parseSyncQueue(readJson(KEYS.queue));
  return {
    version: 1,
    operations: queue.operations.flatMap((operation) => {
      const parsed = parseStoredSnapshot(operation.snapshot);
      if (!parsed) return [];
      return [{ ...operation, snapshot: sanitizeSnapshot(parsed) }];
    }),
  };
}

export function saveSyncQueue(queue: SyncQueueState): boolean {
  if (queue.operations.length === 0) return removeLocal(KEYS.queue);
  return writeLocal(KEYS.queue, {
    version: 1,
    operations: queue.operations.map((operation) => ({
      ...operation,
      snapshot: sanitizeSnapshot(operation.snapshot),
    })),
  });
}

/** Compatibilidade: snapshot pendente mais antigo da fila, se houver. */
export function loadOfflineQueue(): SyncSnapshot | null {
  return loadSyncQueue().operations[0]?.snapshot ?? null;
}

/** Compatibilidade: guarda um snapshot pendente (ou limpa a fila). */
export function saveOfflineQueue(snapshot: SyncSnapshot | null): boolean {
  if (!snapshot) return saveSyncQueue(emptySyncQueue());
  return saveSyncQueue({
    version: 1,
    operations: [
      createSyncOperation(
        sanitizeSnapshot(snapshot),
        `legado-${snapshot.updatedAt}`,
        snapshot.updatedAt,
      ),
    ],
  });
}

// ---- Fase 14: metadados, histórico, modo culto e aparelho ----

/** Id estável deste aparelho/navegador (gerado uma vez, só local). */
export function loadDeviceId(): string {
  const existing = readJson(KEYS.deviceId);
  if (typeof existing === "string" && existing.length > 0 && existing.length <= 120) {
    return existing;
  }
  const random =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID().slice(0, 12)
      : Math.random().toString(36).slice(2, 14);
  const deviceId = `aparelho-${random}`;
  writeLocal(KEYS.deviceId, deviceId);
  return deviceId;
}

/** Metadados de sync deste aparelho; ausente/quebrado = base vazia. */
export function loadSyncMeta(): SyncMeta {
  return normalizeSyncMeta(readJson(KEYS.syncMeta)) ?? createSyncMeta(loadDeviceId());
}

export function saveSyncMeta(meta: SyncMeta): boolean {
  const normalized = normalizeSyncMeta(meta);
  if (!normalized) return false;
  return writeLocal(KEYS.syncMeta, normalized);
}

/** Histórico de sincronizações/erros em linguagem simples (só local). */
export function loadSyncHistory(): SyncHistoryEntry[] {
  return parseSyncHistory(readJson(KEYS.syncHistory));
}

export function saveSyncHistory(history: SyncHistoryEntry[]): boolean {
  return writeLocal(KEYS.syncHistory, parseSyncHistory(history));
}

/** Acrescenta um registro ao histórico e devolve a lista nova. */
export function recordSyncHistory(
  entry: SyncHistoryEntry,
  limit: number,
): SyncHistoryEntry[] {
  const history = appendHistory(loadSyncHistory(), entry, limit);
  saveSyncHistory(history);
  return history;
}

/**
 * Modo culto (Fase 14): trava atualização do app e avisos intrusivos
 * durante o uso ao vivo. Só neste aparelho — ligar aqui não liga no
 * computador de outra pessoa — e persiste ao fechar/reabrir.
 */
export function loadServiceMode(): boolean {
  return readJson(KEYS.serviceMode) === true;
}

export function saveServiceMode(enabled: boolean): boolean {
  return writeLocal(KEYS.serviceMode, enabled);
}

/** Conta dona da fila/metadados de sync deste aparelho. */
export function loadSyncOwner(): string | null {
  const value = readJson(KEYS.syncOwner);
  return typeof value === "string" && value.length <= 200 ? value : null;
}

export function saveSyncOwner(owner: string | null): boolean {
  if (!owner) return removeLocal(KEYS.syncOwner);
  return writeLocal(KEYS.syncOwner, owner);
}

// ---- Fase 14: migração IndexedDB e uso de espaço ----

export interface StorageMigrationResult {
  /** IndexedDB disponível neste navegador. */
  available: boolean;
  steps: StorageMigrationStep[];
  /** Chaves restauradas do IndexedDB para o localStorage. */
  restoredKeys: string[];
  /** Chaves copiadas do localStorage para o IndexedDB. */
  copiedKeys: string[];
}

/**
 * Migração sem perda dos dados grandes para o IndexedDB, executada
 * na abertura do operador: copia o que só existe local, restaura o
 * que só existe no espelho (localStorage limpo/cheio) e resolve
 * divergência pelo mais recente conhecido (sem marca, local vence).
 * Nenhuma ação apaga dado do usuário. Sem IndexedDB, devolve
 * `available: false` e o app segue só com localStorage.
 */
export async function migrateStorageToIndexedDb(): Promise<StorageMigrationResult> {
  if (!isIndexedDbAvailable()) {
    return { available: false, steps: [], restoredKeys: [], copiedKeys: [] };
  }
  // Espelho IndexedDB usa as mesmas chaves físicas do contexto ativo
  // (P0-2): conta A nunca restaura espelho da conta B.
  const keys = MIRRORED_STORAGE_KEYS.map((key) => physicalKey(key));
  const idbEntries = await idbGetMany(keys);
  const marks = readStorageMeta();
  const steps = planStorageMigration(
    keys.map((key) => ({
      key,
      localValue: (() => {
        try {
          return browserStorage.get(key);
        } catch {
          return null;
        }
      })(),
      localSavedAt: marks[key] ?? null,
      idbValue: idbEntries.get(key)?.value ?? null,
      idbSavedAt: idbEntries.get(key)?.savedAt ?? null,
    })),
  );
  const restoredKeys: string[] = [];
  const copiedKeys: string[] = [];
  for (const step of steps) {
    if (step.action === "restaurar-do-idb") {
      const entry = idbEntries.get(step.key);
      if (!entry) continue;
      try {
        browserStorage.set(step.key, entry.value);
        markStorageWritten(step.key, entry.savedAt);
        restoredKeys.push(step.key);
        // Outras telas/abas releem pelo mesmo caminho de sempre.
        try {
          window.dispatchEvent(
            new StorageEvent("storage", {
              key: step.key,
              newValue: entry.value,
            }),
          );
        } catch {
          // Sem StorageEvent construtível: a recarga do estado cobre.
        }
      } catch {
        // localStorage ainda cheio: o dado segue no espelho.
      }
    } else if (
      step.action === "copiar-para-idb" ||
      step.action === "conflito-local-vence"
    ) {
      let localValue: string | null = null;
      try {
        localValue = browserStorage.get(step.key);
      } catch {
        localValue = null;
      }
      if (localValue === null) continue;
      const savedAt = marks[step.key] ?? Date.now();
      if (await idbSet(step.key, { value: localValue, savedAt })) {
        copiedKeys.push(step.key);
        if (!marks[step.key]) markStorageWritten(step.key, savedAt);
      }
    }
  }
  return { available: true, steps, restoredKeys, copiedKeys };
}

/** Tamanho aproximado dos dados do LouvorPro no localStorage. */
export function localStorageUsageBytes(): number {
  let total = 0;
  for (const key of Object.values(STORAGE_KEYS)) {
    const value = readRaw(key);
    if (value !== null) total += storedTextBytes(key) + storedTextBytes(value);
  }
  return total;
}

/** Uso/cota do navegador (navigator.storage) + tamanho local. */
export async function storageUsage(): Promise<{
  usageBytes: number | null;
  quotaBytes: number | null;
  localBytes: number;
  indexedDbAvailable: boolean;
}> {
  const estimate = await estimateBrowserStorage();
  return {
    ...estimate,
    localBytes: localStorageUsageBytes(),
    indexedDbAvailable: isIndexedDbAvailable(),
  };
}

// ---- Sincronização entre abas do operador ----

const OPERATOR_CHANNEL = "louvorpro-operador";

export interface LocalState {
  songs: Song[];
  setlist: string[];
  settings: Settings;
  services: ServicePlan[];
  activeServiceId: string | null;
  /** Aba antiga sem temas personalizados: preservar os atuais (Fase 8). */
  themesAbsent?: boolean;
  /** Aba antiga sem áudio reativo: preservar o atual (Fase 9). */
  audioAbsent?: boolean;
  /** Aba antiga sem dados da Bíblia: preservar os atuais (Fase 10). */
  bibleAbsent?: boolean;
  /** Aba antiga sem retorno do palco: preservar o atual (Fase 11). */
  stageAbsent?: boolean;
  /** Aba antiga sem controle remoto: preservar o atual (Fase 12). */
  remoteAbsent?: boolean;
  /** Aba antiga sem transmissão: preservar a atual (Fase 13). */
  streamAbsent?: boolean;
  /** Aba antiga sem offline/sync: preservar o atual (Fase 14). */
  syncAbsent?: boolean;
  /** Aba antiga sem backup/recuperação: preservar o atual (Fase 19). */
  backupAbsent?: boolean;
  /** Aba antiga sem letra no celular: preservar o atual (D31). */
  followAbsent?: boolean;
}

/**
 * Publica o estado para outras abas do operador no mesmo navegador.
 * O `originId` identifica a aba que escreveu, para ela não aplicar o
 * próprio eco (o evento `storage` cobre navegadores sem BroadcastChannel).
 */
export function publishLocalState(state: LocalState, originId: string): void {
  const songs = parseSongs(state.songs);
  const services = parseServices(state.services);
  const activeServiceId = resolveActiveServiceId(
    services,
    state.activeServiceId,
  );
  const active = activeService(services, activeServiceId);
  const message: LocalStateMessage = {
    type: "local-state",
    originId,
    contextId: storageContextId(activeContext),
    songs,
    setlist: active
      ? deriveSetlist(active, songs)
      : pruneSetlist(parseSetlist(state.setlist), songs),
    settings: clampSettings(state.settings),
    sentAt: Date.now(),
    services,
    activeServiceId,
  };
  // Sem BroadcastChannel: o evento storage das gravações ainda sincroniza.
  browserChannel(OPERATOR_CHANNEL).publish(message);
}

export function subscribeLocalState(
  ownOriginId: string,
  onState: (state: LocalState) => void,
): () => void {
  return browserChannel(OPERATOR_CHANNEL).subscribe((data) => {
    const message = parseLocalStateMessage(data);
    if (!message || message.originId === ownOriginId) return;
    // P0-2: aba em outra conta/contexto não injeta estado nesta.
    if (
      message.contextId !== undefined &&
      message.contextId !== storageContextId(activeContext)
    ) {
      return;
    }
    const active = activeService(message.services, message.activeServiceId);
    onState({
      songs: message.songs,
      setlist: active
        ? deriveSetlist(active, message.songs)
        : pruneSetlist(message.setlist, message.songs),
      settings: message.settings,
      services: message.services,
      activeServiceId: message.activeServiceId,
      themesAbsent: message.themesAbsent,
      audioAbsent: message.audioAbsent,
      bibleAbsent: message.bibleAbsent,
      stageAbsent: message.stageAbsent,
      remoteAbsent: message.remoteAbsent,
      streamAbsent: message.streamAbsent,
      syncAbsent: message.syncAbsent,
      backupAbsent: message.backupAbsent,
      followAbsent: message.followAbsent,
    });
  });
}

// ---- Modo de desempenho (Fase 18, só local) ----

/** Modo escolhido neste computador; ausente/quebrado = automático. */
export function loadPerformanceMode(): PerformanceMode {
  return normalizePerformanceMode(readJson(KEYS.performanceMode));
}

export function savePerformanceMode(mode: PerformanceMode): boolean {
  return writeLocal(KEYS.performanceMode, normalizePerformanceMode(mode));
}

// ---- Logo da igreja (Fase 4, só local) ----

/** Logo guardado neste navegador, validado; inválido/ausente = null. */
export function loadChurchLogo(): string | null {
  const value = readJson(KEYS.churchLogo);
  return isValidLogoDataUrl(value) ? value : null;
}

export function saveChurchLogo(dataUrl: string): boolean {
  if (!isValidLogoDataUrl(dataUrl)) return false;
  return writeLocal(KEYS.churchLogo, dataUrl);
}

export function removeChurchLogo(): boolean {
  return removeLocal(KEYS.churchLogo);
}

// ---- Janelas de saída: posição/tamanho lembrados (Fase 7, só local) ----

/** Geometrias lembradas por papel, saneadas; ausente/corrompido = {}. */
export function loadOutputWindowGeometries(): Partial<
  Record<OutputRole, WindowGeometry>
> {
  return normalizeWindowGeometries(readJson(KEYS.outputWindows));
}

/** Lembra a geometria de uma saída sem apagar as demais. */
export function saveOutputWindowGeometry(
  role: OutputRole,
  geometry: WindowGeometry,
): boolean {
  const normalized = normalizeWindowGeometry(geometry);
  if (!normalized) return false;
  return writeLocal(KEYS.outputWindows, {
    ...loadOutputWindowGeometries(),
    [role]: normalized,
  });
}

/** Esquece a posição lembrada de uma saída (volta ao tamanho padrão). */
export function removeOutputWindowGeometry(role: OutputRole): boolean {
  const geometries = loadOutputWindowGeometries();
  delete geometries[role];
  return writeLocal(KEYS.outputWindows, geometries);
}

// ---- Mídia local dos temas (Fase 8, só neste navegador) ----

/**
 * Arquivos de fundo enviados (imagem/vídeo), por id de tema, como data
 * URL validado. Fora de Settings/backup/nuvem/pacote: restaurar em
 * outro computador pede o arquivo de novo (o tema guarda o nome).
 */
export type ThemeMediaMap = Record<string, string>;

export function loadThemeMedia(): ThemeMediaMap {
  const value = readJson(KEYS.themeMedia);
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const media: ThemeMediaMap = {};
  for (const [themeId, dataUrl] of Object.entries(
    value as Record<string, unknown>,
  )) {
    if (
      isValidThemeMediaDataUrl("image", dataUrl) ||
      isValidThemeMediaDataUrl("video", dataUrl)
    ) {
      media[themeId] = dataUrl;
    }
  }
  return media;
}

/** Data URL guardado de um tema, validado para o tipo do fundo. */
export function loadThemeMediaFor(
  themeId: string,
  kind: "image" | "video",
): string | undefined {
  const dataUrl = loadThemeMedia()[themeId];
  return isValidThemeMediaDataUrl(kind, dataUrl) ? dataUrl : undefined;
}

/**
 * Guarda (ou remove, com null) a mídia de um tema sem apagar as
 * demais. Devolve false quando não coube no armazenamento — o tema
 * continua valendo, com a cor de reserva no fundo.
 */
export function saveThemeMedia(
  themeId: string,
  kind: "image" | "video",
  dataUrl: string | null,
): boolean {
  const media = loadThemeMedia();
  if (dataUrl === null) {
    delete media[themeId];
  } else {
    if (!isValidThemeMediaDataUrl(kind, dataUrl)) return false;
    media[themeId] = dataUrl;
  }
  return writeLocal(KEYS.themeMedia, media);
}

export function removeThemeMedia(themeId: string): boolean {
  const media = loadThemeMedia();
  if (!(themeId in media)) return true;
  delete media[themeId];
  return writeLocal(KEYS.themeMedia, media);
}

// ---- Biblioteca de mídia local (D33 + movimento, só neste navegador) ----

/**
 * Mídia enviada do computador (imagem fixa/em movimento e vídeo) para itens do plano. O documento
 * inteiro (metadados + arquivos em data URL) fica no IndexedDB sob a
 * chave física do contexto ativo — trocar de conta/igreja isola a
 * biblioteca como o resto, sem mesclar. Sem IndexedDB, cai para o
 * localStorage (cota menor; falha vira erro honesto na tela, nunca
 * perda silenciosa). Não entra em backup, sync, nuvem nem exportação.
 */
export async function loadMediaLibrary(): Promise<MediaAsset[]> {
  const entry = await idbGetEntry(physicalKey(KEYS.mediaLibrary));
  if (entry) {
    try {
      return normalizeMediaLibrary(JSON.parse(entry.value) as unknown);
    } catch {
      return [];
    }
  }
  return normalizeMediaLibrary(readJson(KEYS.mediaLibrary));
}

export type SaveMediaLibraryResult =
  | { ok: true }
  | { ok: false; error: string };

export async function saveMediaLibrary(
  assets: readonly MediaAsset[],
): Promise<SaveMediaLibraryResult> {
  const clean = normalizeMediaLibrary({ assets: [...assets] });
  const text = serializeMediaLibrary(clean);
  const result = await idbSetEntryResult(physicalKey(KEYS.mediaLibrary), {
    value: text,
    savedAt: Date.now(),
  });
  if (result.ok) {
    pingMediaLibrary(clean);
    return { ok: true };
  }
  if (result.reason === "quota") {
    return {
      ok: false,
      error:
        "O navegador negou espaço para guardar a biblioteca de mídia (armazenamento cheio). Nada foi alterado — exclua mídia da biblioteca ou libere espaço neste computador e tente de novo.",
    };
  }
  if (result.reason === "erro") {
    return {
      ok: false,
      error:
        "Não consegui guardar a biblioteca de mídia neste navegador. Nada foi alterado — tente de novo; se continuar, exporte um backup e reinicie o navegador.",
    };
  }
  // Sem IndexedDB: reserva no localStorage, com o mesmo aviso honesto.
  try {
    browserStorage.set(physicalKey(KEYS.mediaLibrary), text);
    pingMediaLibrary(clean);
    return { ok: true };
  } catch {
    return {
      ok: false,
      error:
        "Este navegador não tem IndexedDB disponível e o armazenamento local negou espaço para a mídia. Nada foi guardado — use um arquivo menor ou outro navegador/computador.",
    };
  }
}

/** Avisa outras abas (evento storage) que a biblioteca mudou. */
function pingMediaLibrary(assets: readonly MediaAsset[]): void {
  const usage = mediaLibraryUsage(assets);
  try {
    browserStorage.set(
      physicalKey(KEYS.mediaLibraryPing),
      JSON.stringify({
        updatedAt: Date.now(),
        count: usage.count,
        bytes: usage.bytes,
      }),
    );
  } catch {
    // Aviso entre abas é auxiliar; a biblioteca já está guardada.
  }
}

// ---- Traduções bíblicas importadas (Fase 10, só local) ----

/** Texto importado por id de tradução: código do livro → capítulos. */
export type ImportedBibleTexts = Record<
  string,
  Record<string, string[][]>
>;

/** Sanitize locally persisted text, including the v1 format. */
export function sanitizeImportedTexts(value: unknown): ImportedBibleTexts {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const texts: ImportedBibleTexts = Object.create(null) as ImportedBibleTexts;
  for (const [translationId, books] of Object.entries(value)) {
    if (!/^importada-[a-z0-9-]{1,40}$/.test(translationId) || !books || typeof books !== "object" || Array.isArray(books)) continue;
    const cleanBooks: Record<string, string[][]> = Object.create(null) as Record<string, string[][]>;
    for (const [code, chapters] of Object.entries(books)) {
      const book = bookByCode(code);
      if (!book || !Array.isArray(chapters)) continue;
      const cleaned = chapters.slice(0, book.chapters).map((chapter) =>
        Array.isArray(chapter)
          ? chapter.slice(0, 200).map((verse) => typeof verse === "string" ? verse.slice(0, 4000) : "")
          : [],
      );
      if (cleaned.some((chapter) => chapter.some(Boolean))) cleanBooks[code] = cleaned;
    }
    if (Object.keys(cleanBooks).length > 0) texts[translationId] = cleanBooks;
  }
  return texts;
}

function parseImportedTexts(raw: string | null): ImportedBibleTexts {
  try { return sanitizeImportedTexts(raw ? JSON.parse(raw) : null); }
  catch { return {}; }
}

function readImportedRaw(key: string): string | null {
  try { return browserStorage.get(key); }
  catch { return null; }
}

/** Capture physical keys before awaiting: a login cannot redirect a write. */
async function importedStore(context: StorageContext) {
  const v1 = scopedStorageKey(KEYS.bibleTranslations, context);
  const v2 = scopedStorageKey(KEYS.bibleTranslationsV2, context);
  const ping = scopedStorageKey(KEYS.bibleTranslationsPing, context);
  const localLegacy = readImportedRaw(v1);
  const localV2 = readImportedRaw(v2);
  const oldMirror = await idbGetEntry(v1);
  // A previous v2 local fallback is authoritative, including intentional removals.
  const legacy = localV2 !== null ? parseImportedTexts(localV2) : {
    ...parseImportedTexts(oldMirror?.value ?? null),
    ...parseImportedTexts(localLegacy),
  };
  return { v1, v2, ping, localLegacy, legacy };
}

/** IndexedDB is authoritative after v2 migration; old v1 remains a fallback until committed. */
export async function loadImportedBibleTexts(
  context: StorageContext = getStorageContext(),
): Promise<ImportedBibleTexts> {
  const store = await importedStore(context);
  const current = await idbGetEntry(store.v2);
  if (current) return parseImportedTexts(current.value);
  if (!isIndexedDbAvailable()) {
    const localV2 = readImportedRaw(store.v2);
    if (localV2 !== null) return parseImportedTexts(localV2);
    return store.legacy;
  }
  if (Object.keys(store.legacy).length > 0) {
    // Transaction also protects a simultaneous import by another window.
    const result = await idbUpdateEntryResult(store.v2, (existing) => existing ?? {
      value: JSON.stringify(store.legacy), savedAt: Date.now(),
    });
    if (result.ok) {
      // Release only the exact legacy local copy now that v2 is committed.
      try {
        if (readImportedRaw(store.v1) === store.localLegacy) browserStorage.remove(store.v1);
      } catch { /* The original remains safe. */ }
      const migrated = await idbGetEntry(store.v2);
      if (migrated) return parseImportedTexts(migrated.value);
    }
  }
  return store.legacy;
}

export type BibleTextWriteResult = { ok: true } | { ok: false; error: string };

async function updateImportedBibleTexts(
  context: StorageContext,
  update: (texts: ImportedBibleTexts) => ImportedBibleTexts,
): Promise<BibleTextWriteResult> {
  const store = await importedStore(context);
  const transform = (entry: { value: string } | null) => ({
    value: JSON.stringify(update(entry ? parseImportedTexts(entry.value) : store.legacy)),
    savedAt: Date.now(),
  });
  if (isIndexedDbAvailable()) {
    const result = await idbUpdateEntryResult(store.v2, transform);
    if (!result.ok) return { ok: false, error: result.reason === "quota"
      ? "Não há espaço para esta tradução. O texto anterior foi preservado."
      : "Não foi possível gravar as traduções neste computador. Nenhum texto anterior foi alterado." };
  } else {
    // Navegador antigo sem IndexedDB: gravação síncrona limitada, nunca finge sucesso.
    try {
      const local = readImportedRaw(store.v2);
      browserStorage.set(store.v2, transform(local === null ? null : { value: local }).value);
    } catch {
      return { ok: false, error: "Este navegador não oferece IndexedDB e não há espaço no armazenamento local. O texto anterior foi preservado." };
    }
  }
  // Avisa outras abas sem copiar o texto para localStorage/backup/nuvem.
  try {
    browserStorage.set(store.ping, `${Date.now()}:${newId("biblia")}`);
    if (readImportedRaw(store.v1) === store.localLegacy) browserStorage.remove(store.v1);
  } catch { /* O conteúdo está gravado; o aviso é auxiliar. */ }
  return { ok: true };
}

export function saveImportedBibleText(
  translationId: string,
  books: Record<string, string[][]>,
  context: StorageContext = getStorageContext(),
): Promise<BibleTextWriteResult> {
  const sanitized = sanitizeImportedTexts({ [translationId]: books });
  if (!Object.hasOwn(sanitized, translationId)) {
    return Promise.resolve({ ok: false, error: "A tradução não possui texto válido." });
  }
  return updateImportedBibleTexts(context, (texts) => {
    if (Object.hasOwn(texts, translationId)) throw new Error("Tradução já existente");
    return { ...texts, ...sanitized };
  });
}

export function removeImportedBibleText(
  translationId: string,
  context: StorageContext = getStorageContext(),
): Promise<BibleTextWriteResult> {
  return updateImportedBibleTexts(context, (texts) => {
    const next = { ...texts };
    delete next[translationId];
    return next;
  });
}

// ---- Fase 19: pontos de restauração, lembrete e sessão do operador ----

/** Pontos de restauração guardados neste navegador (mais novo primeiro). */
export function loadRestorePoints(): RestorePoint[] {
  return normalizeRestorePoints(readJson(KEYS.restorePoints)).sort((a, b) =>
    a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0,
  );
}

export function saveRestorePoints(points: readonly RestorePoint[]): boolean {
  return writeLocal(KEYS.restorePoints, [...points]);
}

export interface CreateRestorePointResult {
  /** Ponto guardado (ou já existia um igual ao estado atual). */
  ok: boolean;
  /** false = estado idêntico ao ponto mais recente, nada duplicado. */
  added: boolean;
  points: RestorePoint[];
}

/**
 * Cria um ponto de restauração do estado atual ANTES de uma operação
 * destrutiva (importar/restaurar, exclusão definitiva, atualizar o
 * app) ou manualmente pelo painel. Retenção por quantidade
 * (preferência) e tamanho total (lib/recovery.ts); se o
 * armazenamento estiver cheio, tenta guardar só o ponto novo antes
 * de desistir — e devolve `ok: false` para a tela avisar em vez de
 * fingir que há rede de segurança.
 */
export function createRestorePoint(
  data: BackupData,
  reason: RestorePointReason,
  limit: number,
  now: Date = new Date(),
): CreateRestorePointResult {
  const createdAt = now.toISOString();
  const backupText = serializeBackup(data, createdAt, reason);
  const point: RestorePoint = {
    id: newId("ponto"),
    createdAt,
    reason,
    summary: {
      songs: data.songs.length,
      services: data.services.length,
      customThemes: data.settings.customThemes.length,
    },
    bytes: restorePointBytes(backupText),
    backupText,
    contentChecksum: backupContentChecksum(data),
  };
  const { points, added } = addRestorePoint(loadRestorePoints(), point, limit);
  if (!added) return { ok: true, added, points };
  if (saveRestorePoints(points)) return { ok: true, added, points };
  // Armazenamento cheio: um ponto só (o novo) vale mais que nenhum.
  const onlyNewest = pruneRestorePoints(points, 1);
  if (saveRestorePoints(onlyNewest)) {
    return { ok: true, added, points: onlyNewest };
  }
  return { ok: false, added: false, points: loadRestorePoints() };
}

/** Exclui um ponto escolhido pelo operador (os demais ficam). */
export function deleteRestorePoint(id: string): RestorePoint[] {
  const points = loadRestorePoints().filter((point) => point.id !== id);
  saveRestorePoints(points);
  return points;
}

/** Metadados locais do lembrete de backup (último export/adiamento). */
export function loadBackupReminderState(): BackupReminderState {
  return normalizeBackupReminderState(readJson(KEYS.backupMeta));
}

export function saveBackupReminderState(
  state: BackupReminderState,
): boolean {
  return writeLocal(KEYS.backupMeta, state);
}

/** Registra que um backup completo foi exportado agora neste aparelho. */
export function recordBackupExportNow(
  nowMs: number = Date.now(),
): BackupReminderState {
  const state = recordBackupExport(loadBackupReminderState(), nowMs);
  saveBackupReminderState(state);
  return state;
}

/** Adia o lembrete de backup ("lembrar depois"). */
export function snoozeBackupReminderNow(
  nowMs: number = Date.now(),
): BackupReminderState {
  const state = snoozeBackupReminder(loadBackupReminderState(), nowMs);
  saveBackupReminderState(state);
  return state;
}

/**
 * Sessão do operador (culto/item/música/frase) para recuperar após
 * fechamento inesperado. Só neste navegador; validade e conferência
 * contra os dados atuais em lib/recovery.ts.
 */
export function loadOperatorSession(): OperatorSession | null {
  return normalizeOperatorSession(readJson(KEYS.operatorSession));
}

export function saveOperatorSession(session: OperatorSession): boolean {
  return writeLocal(KEYS.operatorSession, session);
}

export function clearOperatorSession(): boolean {
  return removeLocal(KEYS.operatorSession);
}
