"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useOfflinePreparation } from "@/hooks/useOfflinePreparation";
import type { AccountUser } from "@/components/AccountPanel";
import { newId } from "@/lib/lyrics";
import {
  ackOperation,
  createSyncOperation,
  describePending,
  enqueueOperation,
  itemFingerprints,
  markOperationAttempt,
  mergeSnapshots,
  metaAfterSync,
  nextDueOperation,
  pendingSummary,
  resolveConnectionState,
  type ConflictChoice,
  type ConflictItem,
  type ConnectionState,
  type SyncHistoryEntry,
  type SyncHistoryKind,
  type SyncQueueState,
} from "@/lib/offline";
import {
  applyAppUpdate,
  checkForAppUpdate,
  subscribeAppUpdate,
} from "@/lib/platform/sw-update";
import { apiUrl, cloudStatus } from "@/lib/platform/api";
import {
  createRestorePoint,
  getStorageContext,
  isActiveStorageKey,
  loadInitialLocalState,
  loadLocalSnapshot,
  loadLocalUpdatedAt,
  loadServiceMode,
  loadSyncHistory,
  loadSyncMeta,
  loadSyncQueue,
  migrateStorageToIndexedDb,
  onStorageWriteError,
  onStorageWriteSuccess,
  parseStoredActiveService,
  parseStoredServices,
  parseStoredSetlist,
  parseStoredSettings,
  parseStoredSongs,
  publishLocalState,
  recordSyncHistory,
  saveActiveServiceId,
  saveLocalSnapshot,
  saveLocalUpdatedAt,
  saveServiceMode,
  saveServices,
  saveSetlist,
  saveSettings,
  saveSongs,
  saveSyncMeta,
  saveSyncOwner,
  saveSyncQueue,
  setStorageContext,
  STORAGE_KEYS,
  withStorageContext,
  subscribeLocalState,
  type LocalState,
} from "@/lib/repository";
import { parseStoredSnapshot } from "@/lib/schemas";
import { pruneSetlist } from "@/lib/setlist";
import {
  activeService as findActiveService,
  deriveSetlist,
  ensureServices,
} from "@/lib/service-plan";
import { shouldOfferImport, type SyncSnapshot } from "@/lib/sync";
import {
  createSessionGeneration,
  LOCAL_CONTEXT,
  planContextSwitch,
  type StorageContext,
} from "@/lib/namespace";
import type { ServicePlan, Settings, Song, SyncMeta } from "@/lib/types";

/** Conflito aguardando decisão do operador (nunca sobrescreve sozinho). */
export interface PendingConflict {
  conflicts: ConflictItem[];
  local: SyncSnapshot;
  remote: SyncSnapshot;
  base: SyncSnapshot | null;
  source: "nuvem" | "aba";
  /** Operação da fila segurada por este conflito, se houver. */
  operationId?: string;
}

export type { StorageInfo } from "@/hooks/useOfflinePreparation";

const EPOCH_ISO = new Date(0).toISOString();

/**
 * Estado do culto: músicas, cultos (plano, Fase 6) e preferências com
 * persistência local imediata, sincronização entre abas do operador e,
 * logado, sincronização com a nuvem.
 *
 * Fase 14 (offline-first, decisão D23): alterações entram numa fila
 * persistida com id único por operação (reenvio não duplica), ordem e
 * retry com backoff; ao reconectar sincroniza sozinho (ou pelo botão,
 * se a sync automática estiver desligada). Edição simultânea em dois
 * aparelhos/abas mescla item a item contra a base comum; o que mudou
 * dos dois lados vira conflito para o operador decidir — nunca
 * sobrescrita silenciosa. Modo culto trava atualização do app e
 * avisos intrusivos durante o uso ao vivo.
 *
 * `onRemoteApplied` avisa a tela quando dados da nuvem substituem os
 * locais (para resetar a música/frase atual).
 */
export function useAppState(onRemoteApplied: () => void) {
  const onRemoteAppliedRef = useRef(onRemoteApplied);
  useEffect(() => {
    onRemoteAppliedRef.current = onRemoteApplied;
  }, [onRemoteApplied]);

  const [initialLocal] = useState(loadInitialLocalState);
  const [songs, setSongs] = useState<Song[]>(initialLocal.songs);
  const [services, setServices] = useState<ServicePlan[]>(initialLocal.services);
  const [activeServiceId, setActiveServiceId] = useState<string | null>(
    initialLocal.activeServiceId,
  );
  const [settings, setSettings] = useState<Settings>(initialLocal.settings);
  // Espelho legado do culto ativo (backup/sync/nuvem antigos).
  const setlist = useMemo(
    () => deriveSetlist(findActiveService(services, activeServiceId), songs),
    [services, activeServiceId, songs],
  );
  // Avisos compreensíveis (salvar local, pop-up, outra aba, backup).
  const [storageError, setStorageError] = useState<{ key: string; message: string } | null>(null);
  const [crossTabNotice, setCrossTabNotice] = useState<string | null>(null);
  const crossTabTimerRef = useRef<number | null>(null);
  // Identidade desta aba (sync entre abas).
  const [tabId] = useState(() => newId("aba"));

  const [user, setUser] = useState<AccountUser | null>(null);
  const [desktopLocal, setDesktopLocal] = useState(false);
  const [cloudConfigured, setCloudConfigured] = useState<boolean | null>(null);
  const [online, setOnline] = useState(() => typeof navigator === "undefined" || navigator.onLine);
  const [serverReachable, setServerReachable] = useState<boolean | null>(null);
  const [syncStatus, setSyncStatus] = useState("sincronizado");
  const [importOffer, setImportOffer] = useState(false);
  // Fase 14: fila persistida, histórico, modo culto, conflito, atualização.
  const [queue, setQueue] = useState<SyncQueueState>(loadSyncQueue);
  const [history, setHistory] = useState<SyncHistoryEntry[]>(loadSyncHistory);
  const [serviceMode, setServiceMode] = useState<boolean>(loadServiceMode);
  const [pendingConflict, setPendingConflict] = useState<PendingConflict | null>(null);
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [updateDismissed, setUpdateDismissed] = useState(false);

  const userRef = useRef<AccountUser | null>(null);
  const hydratedRef = useRef(false);
  const applyingRemoteRef = useRef(false);
  const syncTimerRef = useRef<number | null>(null);
  const flushingRef = useRef(false);
  const queueRef = useRef(queue);
  const metaRef = useRef<SyncMeta | null>(null);
  /** Base comum da última sincronização com a nuvem (conflitos). */
  const baseSnapshotRef = useRef<SyncSnapshot | null>(null);
  /** Último estado compartilhado entre abas (conflitos entre abas). */
  const sharedBaseRef = useRef<SyncSnapshot | null>(null);
  const pendingConflictRef = useRef<PendingConflict | null>(null);
  // Saneamento P0-2/P0-3: geração de sessão — resposta atrasada de
  // conta/contexto anterior é descartada; requisições em voo são
  // canceladas na troca.
  const sessionGenRef = useRef(createSessionGeneration());
  const inFlightRef = useRef<AbortController | null>(null);
  const serviceModeRef = useRef(serviceMode);
  const lastLocalEditRef = useRef(0);
  const [mountedAt] = useState(() => Date.now());
  const stateRef = useRef({ songs, setlist, settings, services, activeServiceId });
  useEffect(() => {
    stateRef.current = { songs, setlist, settings, services, activeServiceId };
  }, [songs, setlist, settings, services, activeServiceId]);
  useEffect(() => {
    serviceModeRef.current = serviceMode;
  }, [serviceMode]);

  const connectionState: ConnectionState = resolveConnectionState({
    navigatorOnline: online,
    desktopLocal,
    cloudConfigured,
    loggedIn: Boolean(user),
    serverReachable,
  });
  const pending = useMemo(() => pendingSummary(queue), [queue]);

  const getMeta = useCallback((): SyncMeta => {
    if (!metaRef.current) {
      metaRef.current = loadSyncMeta();
      setLastSyncAt(metaRef.current.lastSyncedAt);
    }
    return metaRef.current;
  }, []);

  const persistMeta = useCallback((meta: SyncMeta) => {
    metaRef.current = meta;
    saveSyncMeta(meta);
    setLastSyncAt(meta.lastSyncedAt);
  }, []);

  const recordHistory = useCallback(
    (kind: SyncHistoryKind, message: string, id?: string) => {
      const entry: SyncHistoryEntry = {
        id: id ?? newId("hist"),
        at: new Date().toISOString(),
        kind,
        message,
      };
      setHistory(
        recordSyncHistory(entry, stateRef.current.settings.sync.historyLimit),
      );
    },
    [],
  );

  const { storageInfo, refreshStorageInfo, prepareOffline, clearOldCaches } =
    useOfflinePreparation(recordHistory);

  const persistQueue = useCallback((next: SyncQueueState) => {
    queueRef.current = next;
    setQueue(next);
    saveSyncQueue(next);
  }, []);

  const currentSnapshot = useCallback((): SyncSnapshot => {
    return {
      ...stateRef.current,
      updatedAt: loadLocalUpdatedAt(),
      syncMeta: getMeta(),
    };
  }, [getMeta]);

  // Falha ao salvar localmente vira banner, sem travar o culto.
  useEffect(() => {
    const offError = onStorageWriteError((error) => {
      setStorageError(error);
    });
    const offSuccess = onStorageWriteSuccess((key) => {
      setStorageError((current) =>
        current && current.key === key ? null : current,
      );
    });
    return () => {
      offError();
      offSuccess();
    };
  }, []);

  const applySnapshotToState = useCallback(
    (snapshot: SyncSnapshot, options: { resetCurrent: boolean }) => {
      const ensured = ensureServices({
        services: snapshot.services ?? [],
        activeServiceId: snapshot.activeServiceId,
        setlist: snapshot.setlist,
        songs: snapshot.songs,
      });
      const currentSettings = stateRef.current.settings;
      const pruned: SyncSnapshot = {
        ...snapshot,
        // Snapshot antigo sem uma área não apaga a configuração local
        // dela (Fases 10–19: Bíblia, palco, remoto, transmissão, sync,
        // backup/recuperação).
        settings:
          snapshot.bibleAbsent ||
          snapshot.stageAbsent ||
          snapshot.remoteAbsent ||
          snapshot.streamAbsent ||
          snapshot.syncAbsent ||
          snapshot.backupAbsent ||
          snapshot.followAbsent
            ? {
                ...snapshot.settings,
                ...(snapshot.bibleAbsent
                  ? { bible: currentSettings.bible }
                  : {}),
                ...(snapshot.stageAbsent
                  ? { stageMonitor: currentSettings.stageMonitor }
                  : {}),
                ...(snapshot.remoteAbsent
                  ? { remote: currentSettings.remote }
                  : {}),
                ...(snapshot.streamAbsent
                  ? { stream: currentSettings.stream }
                  : {}),
                ...(snapshot.syncAbsent
                  ? { sync: currentSettings.sync }
                  : {}),
                ...(snapshot.backupAbsent
                  ? { backup: currentSettings.backup }
                  : {}),
                ...(snapshot.followAbsent
                  ? { followAlong: currentSettings.followAlong }
                  : {}),
              }
            : snapshot.settings,
        services: ensured.services,
        activeServiceId: ensured.activeServiceId,
        setlist: deriveSetlist(
          findActiveService(ensured.services, ensured.activeServiceId),
          snapshot.songs,
        ),
      };
      applyingRemoteRef.current = true;
      saveLocalSnapshot(pruned);
      saveLocalUpdatedAt(pruned.updatedAt);
      setSongs(pruned.songs);
      setServices(pruned.services);
      setActiveServiceId(pruned.activeServiceId);
      setSettings(pruned.settings);
      sharedBaseRef.current = pruned;
      if (options.resetCurrent) onRemoteAppliedRef.current();
      window.setTimeout(() => {
        applyingRemoteRef.current = false;
      }, 0);
      return pruned;
    },
    [],
  );

  const applyRemote = useCallback(
    (snapshot: SyncSnapshot) => {
      const applied = applySnapshotToState(snapshot, { resetCurrent: true });
      baseSnapshotRef.current = applied;
      return applied;
    },
    [applySnapshotToState],
  );

  const enqueueSnapshotForSync = useCallback(
    (snapshot: SyncSnapshot) => {
      const wasEmpty = queueRef.current.operations.length === 0;
      const next = enqueueOperation(
        queueRef.current,
        createSyncOperation(snapshot, newId("sync"), new Date().toISOString()),
      );
      persistQueue(next);
      if (wasEmpty && next.operations.length > 0 && !online) {
        recordHistory(
          "fila",
          "Alterações guardadas na fila — sobem sozinhas ao reconectar.",
          `fila-${snapshot.updatedAt}`,
        );
      }
      return next;
    },
    [online, persistQueue, recordHistory],
  );

  /**
   * Envia a fila em ordem. Cada operação tem id único: se o servidor
   * já aplicou e a resposta se perdeu, o reenvio confirma sem
   * duplicar. Base desatualizada (outro aparelho escreveu) responde
   * 409 e vira mesclagem/conflito — nunca sobrescrita silenciosa.
   */
  const flushQueue = useCallback(
    async (force: boolean) => {
      if (!userRef.current || flushingRef.current) return;
      const generation = sessionGenRef.current.current;
      const ownerId = userRef.current.id;
      if (pendingConflictRef.current?.source === "nuvem") return;
      flushingRef.current = true;
      try {
        for (;;) {
          const operation = nextDueOperation(
            queueRef.current,
            Date.now(),
            force,
          );
          if (!operation) break;
          setSyncStatus("sincronizando…");
          const meta = getMeta();
          let response: Response;
          try {
            const controller = new AbortController();
            inFlightRef.current = controller;
            response = await fetch(apiUrl("/api/state"), {
              method: "PUT",
              signal: controller.signal,
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                ...operation.snapshot,
                syncMeta: meta,
                syncOperationId: operation.id,
                syncBaseUpdatedAt: meta.baseUpdatedAt ?? EPOCH_ISO,
                // P0-3: base por versão (controle otimista atômico).
                ...(meta.serverVersion !== undefined
                  ? { syncBaseVersion: meta.serverVersion }
                  : meta.baseUpdatedAt
                    ? {}
                    : { syncBaseVersion: 0 }),
              }),
            });
          } catch {
            setServerReachable(false);
            const next = markOperationAttempt(
              queueRef.current,
              operation.id,
              Date.now(),
              "Sem conexão com o servidor.",
            );
            persistQueue(next);
            setSyncStatus(
              navigator.onLine
                ? "servidor inacessível — alterações na fila, tentando de novo sozinho"
                : "offline — alterações na fila, sincronizam ao reconectar",
            );
            recordHistory(
              "erro",
              "Não consegui falar com o servidor. As alterações continuam na fila e nada se perdeu.",
              `erro-${operation.id}-${operation.attempts + 1}`,
            );
            break;
          }
          // Troca de conta durante o sync: resposta da sessão
          // anterior nunca altera o contexto atual.
          if (
            !sessionGenRef.current.isCurrent(generation) ||
            userRef.current?.id !== ownerId
          ) {
            break;
          }
          const data = (await response.json().catch(() => null)) as {
            snapshot?: unknown;
            deduplicated?: boolean;
            error?: string;
          } | null;
          const remote = parseStoredSnapshot(data?.snapshot);
          if (response.status === 409 && remote) {
            setServerReachable(true);
            const base = baseSnapshotRef.current;
            const merged = mergeSnapshots(base, operation.snapshot, remote);
            if (merged.conflicts.length === 0) {
              // Mesclagem segura: aplica, confirma a operação antiga e
              // enfileira o resultado para subir com a base nova.
              const applied = applySnapshotToState(
                { ...merged.snapshot, updatedAt: new Date().toISOString() },
                { resetCurrent: false },
              );
              persistMeta({
                ...getMeta(),
                baseUpdatedAt: remote.updatedAt,
                baseFingerprints: itemFingerprints(remote),
                ...(remote.syncMeta?.serverVersion !== undefined
                  ? { serverVersion: remote.syncMeta.serverVersion }
                  : {}),
              });
              baseSnapshotRef.current = remote;
              persistQueue(ackOperation(queueRef.current, operation.id));
              enqueueSnapshotForSync(applied);
              recordHistory(
                "mesclado",
                "Alterações deste aparelho e do outro foram mescladas sem conflito.",
              );
              continue;
            }
            const conflict: PendingConflict = {
              conflicts: merged.conflicts,
              local: operation.snapshot,
              remote,
              base,
              source: "nuvem",
              operationId: operation.id,
            };
            pendingConflictRef.current = conflict;
            setPendingConflict(conflict);
            setSyncStatus(
              "edição simultânea detectada — escolha qual versão manter",
            );
            recordHistory(
              "conflito",
              `Edição simultânea em ${merged.conflicts.length} item(ns). Nada foi sobrescrito; aguardando sua escolha.`,
              `conflito-${operation.id}`,
            );
            break;
          }
          if (!response.ok || !remote) {
            setServerReachable(response.status !== 401);
            const message =
              response.status === 401
                ? "Sessão expirada. Entre de novo para sincronizar; as alterações ficam na fila."
                : "O servidor recusou a sincronização agora. As alterações continuam na fila.";
            persistQueue(
              markOperationAttempt(
                queueRef.current,
                operation.id,
                Date.now(),
                message,
              ),
            );
            setSyncStatus(message);
            recordHistory(
              "erro",
              message,
              `erro-${operation.id}-${operation.attempts + 1}`,
            );
            break;
          }
          setServerReachable(true);
          // P0-3: o servidor devolve o estado real gravado; se ele
          // difere do enviado (ex.: tombstone barrou ressurreição),
          // o cliente converge para o servidor em vez do eco local.
          const serverDiffers =
            JSON.stringify(itemFingerprints(remote)) !==
            JSON.stringify(itemFingerprints(operation.snapshot));
          if (serverDiffers) {
            applySnapshotToState(remote, { resetCurrent: false });
          }
          const confirmed: SyncSnapshot = {
            ...(serverDiffers ? remote : operation.snapshot),
            updatedAt: remote.updatedAt,
          };
          persistQueue(ackOperation(queueRef.current, operation.id));
          persistMeta(
            metaAfterSync(
              getMeta(),
              confirmed,
              new Date().toISOString(),
              operation.id,
              remote.syncMeta?.serverVersion,
            ),
          );
          baseSnapshotRef.current = confirmed;
          saveLocalUpdatedAt(remote.updatedAt);
          setSyncStatus("sincronizado com a nuvem");
          recordHistory(
            "enviado",
            data?.deduplicated
              ? "Sincronização confirmada (reenvio sem duplicar nada)."
              : "Alterações enviadas para a nuvem.",
            `enviado-${new Date().toISOString().slice(0, 16)}`,
          );
          // Sem force nas próximas: respeita o backoff de cada uma.
          force = false;
        }
      } finally {
        flushingRef.current = false;
      }
    },
    [
      applySnapshotToState,
      enqueueSnapshotForSync,
      getMeta,
      persistMeta,
      persistQueue,
      recordHistory,
    ],
  );
  // Retry automático com backoff: quando a fila tem operação vencida
  // (ou vencendo), agenda o envio — inclusive ao reabrir o navegador
  // com pendência guardada. Sync automática desligada não envia.
  useEffect(() => {
    if (!user || !settings.sync.autoSync) return;
    const summary = pendingSummary(queue);
    if (summary.count === 0) return;
    const delay =
      summary.nextAttemptAt === null
        ? 0
        : Math.max(0, summary.nextAttemptAt - Date.now());
    const timer = window.setTimeout(() => {
      void flushQueue(false);
    }, delay);
    return () => window.clearTimeout(timer);
  }, [queue, user, settings.sync.autoSync, flushQueue]);

  const scheduleSync = useCallback(() => {
    if (!userRef.current) return;
    if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
    syncTimerRef.current = window.setTimeout(() => {
      // Sempre enfileira primeiro (persistido): fechar o navegador
      // no meio do envio não perde a alteração.
      enqueueSnapshotForSync(currentSnapshot());
      if (stateRef.current.settings.sync.autoSync) {
        void flushQueue(false);
      } else {
        setSyncStatus(
          "alterações na fila — sincronização automática desligada",
        );
      }
    }, 800);
  }, [currentSnapshot, enqueueSnapshotForSync, flushQueue]);

  /** Sincronizar agora (manual): fura backoff e sync automática desligada. */
  const syncNow = useCallback(() => {
    if (!userRef.current) {
      setSyncStatus("entre na conta para sincronizar com a nuvem");
      return;
    }
    enqueueSnapshotForSync(currentSnapshot());
    void flushQueue(true);
  }, [currentSnapshot, enqueueSnapshotForSync, flushQueue]);

  const firstSaveRef = useRef(true);
  // Salva local sempre; logado, agenda o envio para a nuvem (com fila
  // persistida). Mudança vinda de outra aba/nuvem não é regravada nem
  // republicada (sem loop de gravação entre abas).
  useEffect(() => {
    if (applyingRemoteRef.current) return;
    saveSongs(songs);
    saveSetlist(pruneSetlist(setlist, songs));
    saveServices(services);
    saveActiveServiceId(activeServiceId);
    saveSettings(settings);
    if (firstSaveRef.current) {
      firstSaveRef.current = false;
      return;
    }
    lastLocalEditRef.current = Date.now();
    const snapshot: SyncSnapshot = {
      songs,
      setlist,
      settings,
      services,
      activeServiceId,
      updatedAt: new Date().toISOString(),
    };
    publishLocalState(snapshot, tabId);
    sharedBaseRef.current = snapshot;
    saveLocalUpdatedAt(snapshot.updatedAt);
    if (hydratedRef.current) scheduleSync();
  }, [songs, setlist, settings, services, activeServiceId, scheduleSync, tabId]);

  /** Estado vindo de outra aba do operador. */
  const applyFromOtherTab = useCallback(
    (state: LocalState, fromStorageEvent = false) => {
      const current = stateRef.current;
      const ensured = ensureServices({
        services: state.services ?? [],
        activeServiceId: state.activeServiceId,
        setlist: state.setlist,
        songs: state.songs,
      });
      const incoming: SyncSnapshot = {
        songs: state.songs,
        setlist: deriveSetlist(
          findActiveService(ensured.services, ensured.activeServiceId),
          state.songs,
        ),
        // Aba antiga sem uma área preserva a configuração atual dela.
        settings:
          state.themesAbsent ||
          state.audioAbsent ||
          state.bibleAbsent ||
          state.stageAbsent ||
          state.remoteAbsent ||
          state.streamAbsent ||
          state.syncAbsent ||
          state.backupAbsent ||
          state.followAbsent
            ? {
                ...state.settings,
                ...(state.themesAbsent
                  ? {
                      customThemes: current.settings.customThemes,
                      defaultThemeId: current.settings.defaultThemeId,
                    }
                  : {}),
                ...(state.audioAbsent
                  ? { audio: current.settings.audio }
                  : {}),
                ...(state.bibleAbsent
                  ? { bible: current.settings.bible }
                  : {}),
                ...(state.stageAbsent
                  ? { stageMonitor: current.settings.stageMonitor }
                  : {}),
                ...(state.remoteAbsent
                  ? { remote: current.settings.remote }
                  : {}),
                ...(state.streamAbsent
                  ? { stream: current.settings.stream }
                  : {}),
                ...(state.syncAbsent ? { sync: current.settings.sync } : {}),
                ...(state.backupAbsent
                  ? { backup: current.settings.backup }
                  : {}),
                ...(state.followAbsent
                  ? { followAlong: current.settings.followAlong }
                  : {}),
              }
            : state.settings,
        services: ensured.services,
        activeServiceId: ensured.activeServiceId,
        updatedAt: new Date().toISOString(),
      };
      const localSnapshot: SyncSnapshot = {
        ...current,
        updatedAt: loadLocalUpdatedAt(),
      };
      if (
        JSON.stringify({ ...localSnapshot, updatedAt: "" }) ===
        JSON.stringify({ ...incoming, updatedAt: "" })
      ) {
        sharedBaseRef.current = incoming;
        return;
      }
      // Edição simultânea entre abas: com base compartilhada conhecida,
      // mescla item a item; mesmo item dos dois lados pede decisão em
      // vez de sobrescrever em silêncio. O evento storage (reserva,
      // parcial) mantém o comportamento anterior.
      const base = sharedBaseRef.current;
      if (base && !fromStorageEvent && !pendingConflictRef.current) {
        const merged = mergeSnapshots(base, localSnapshot, incoming);
        if (merged.conflicts.length > 0) {
          const conflict: PendingConflict = {
            conflicts: merged.conflicts,
            local: localSnapshot,
            remote: incoming,
            base,
            source: "aba",
          };
          pendingConflictRef.current = conflict;
          setPendingConflict(conflict);
          recordHistory(
            "conflito",
            "Outra aba alterou o mesmo item ao mesmo tempo. Nada foi sobrescrito; aguardando sua escolha.",
          );
          return;
        }
        const applied = applySnapshotToState(
          { ...merged.snapshot, updatedAt: incoming.updatedAt },
          { resetCurrent: false },
        );
        if (
          JSON.stringify(itemFingerprints(applied)) !==
          JSON.stringify(itemFingerprints(incoming))
        ) {
          // A mesclagem manteve alteração desta aba: republica para a
          // outra convergir, sem eco (ela aplica e para).
          publishLocalState(applied, tabId);
          sharedBaseRef.current = applied;
        }
      } else {
        applySnapshotToState(incoming, { resetCurrent: false });
      }
      setCrossTabNotice(
        "Dados atualizados em outra aba do LouvorPro — esta tela já está com a versão mais recente.",
      );
      if (crossTabTimerRef.current) {
        window.clearTimeout(crossTabTimerRef.current);
      }
      crossTabTimerRef.current = window.setTimeout(
        () => setCrossTabNotice(null),
        6000,
      );
    },
    [applySnapshotToState, recordHistory, tabId],
  );

  // Conflito entre abas: BroadcastChannel (com id de origem) + evento
  // storage como reserva. Quem recebe aplica/mescla; ninguém ecoa.
  useEffect(() => {
    const unsubscribe = subscribeLocalState(tabId, (state) =>
      applyFromOtherTab(state),
    );
    const onStorage = (event: StorageEvent) => {
      if (isActiveStorageKey(event.key, STORAGE_KEYS.serviceMode)) {
        setServiceMode(loadServiceMode());
        return;
      }
      if (event.newValue === null) return;
      const current = stateRef.current;
      if (isActiveStorageKey(event.key, STORAGE_KEYS.songs)) {
        applyFromOtherTab(
          { ...current, songs: parseStoredSongs(event.newValue) },
          true,
        );
      } else if (isActiveStorageKey(event.key, STORAGE_KEYS.services)) {
        applyFromOtherTab(
          { ...current, services: parseStoredServices(event.newValue) },
          true,
        );
      } else if (isActiveStorageKey(event.key, STORAGE_KEYS.activeService)) {
        applyFromOtherTab(
          {
            ...current,
            activeServiceId: parseStoredActiveService(event.newValue),
          },
          true,
        );
      } else if (isActiveStorageKey(event.key, STORAGE_KEYS.setlist)) {
        if (current.services.length === 0) {
          applyFromOtherTab(
            {
              ...current,
              setlist: pruneSetlist(
                parseStoredSetlist(event.newValue),
                current.songs,
              ),
            },
            true,
          );
        }
      } else if (isActiveStorageKey(event.key, STORAGE_KEYS.settings)) {
        const absent = {
          themesAbsent: true,
          audioAbsent: true,
          bibleAbsent: true,
          stageAbsent: true,
          remoteAbsent: true,
          streamAbsent: true,
          syncAbsent: true,
          backupAbsent: true,
          followAbsent: true,
        };
        try {
          const raw = JSON.parse(event.newValue) as Record<string, unknown>;
          absent.themesAbsent = !("customThemes" in raw);
          absent.audioAbsent = !("audio" in raw);
          absent.bibleAbsent = !("bible" in raw);
          absent.stageAbsent = !("stageMonitor" in raw);
          absent.remoteAbsent = !("remote" in raw);
          absent.streamAbsent = !("stream" in raw);
          absent.syncAbsent = !("sync" in raw);
          absent.backupAbsent = !("backup" in raw);
          absent.followAbsent = !("followAlong" in raw);
        } catch {
          // Mantém tudo ausente: preserva as configurações atuais.
        }
        applyFromOtherTab(
          {
            ...current,
            settings: parseStoredSettings(event.newValue),
            ...absent,
          },
          true,
        );
      }
    };
    window.addEventListener("storage", onStorage);
    return () => {
      unsubscribe();
      window.removeEventListener("storage", onStorage);
    };
  }, [applyFromOtherTab, tabId]);

  /** Ao logar: nuvem vazia oferece importar; senão mescla item a item. */
  const reconcile = useCallback(
    async (account: AccountUser, generation: number) => {
      // Saneamento P0-2: o contexto já é o namespace desta conta —
      // fila/meta/dados são só dela; nada da conta anterior (nem do
      // modo local legado) entra aqui sem importação explícita.
      saveSyncOwner(account.id);
      try {
        const controller = new AbortController();
        inFlightRef.current = controller;
        const response = await fetch(apiUrl("/api/state"), {
          signal: controller.signal,
        });
        if (!sessionGenRef.current.isCurrent(generation)) return;
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = (await response.json()) as { snapshot?: unknown };
        const parsedRemote = parseStoredSnapshot(data.snapshot);
        if (!parsedRemote) throw new Error("Resposta inválida do servidor.");
        setServerReachable(true);
        const ensuredRemote = ensureServices({
          services: parsedRemote.services,
          activeServiceId: parsedRemote.activeServiceId,
          setlist: parsedRemote.setlist,
          songs: parsedRemote.songs,
        });
        const remote: SyncSnapshot = {
          ...parsedRemote,
          services: ensuredRemote.services,
          activeServiceId: ensuredRemote.activeServiceId,
          setlist: deriveSetlist(
            findActiveService(
              ensuredRemote.services,
              ensuredRemote.activeServiceId,
            ),
            parsedRemote.songs,
          ),
        };
        const local = loadLocalSnapshot();
        const legacy = withStorageContext(LOCAL_CONTEXT, () =>
          loadLocalSnapshot(),
        );
        if (
          shouldOfferImport(local, remote) ||
          shouldOfferImport(legacy, remote)
        ) {
          setImportOffer(true);
          setSyncStatus("conta vazia — importe os dados locais quando quiser");
          return;
        }
        const base = baseSnapshotRef.current;
        const merged = mergeSnapshots(base, local, remote);
        if (merged.conflicts.length > 0) {
          const conflict: PendingConflict = {
            conflicts: merged.conflicts,
            local,
            remote,
            base,
            source: "nuvem",
          };
          pendingConflictRef.current = conflict;
          setPendingConflict(conflict);
          setSyncStatus(
            "edição simultânea detectada — escolha qual versão manter",
          );
          recordHistory(
            "conflito",
            `Edição simultânea em ${merged.conflicts.length} item(ns) ao entrar. Nada foi sobrescrito; aguardando sua escolha.`,
          );
          return;
        }
        const mergedPrints = JSON.stringify(itemFingerprints(merged.snapshot));
        const remotePrints = JSON.stringify(itemFingerprints(remote));
        const localPrints = JSON.stringify(itemFingerprints(local));
        if (mergedPrints === remotePrints) {
          if (mergedPrints !== localPrints) {
            applyRemote(remote);
            recordHistory(
              "recebido",
              "Dados da nuvem carregados neste aparelho.",
            );
          }
          persistMeta(
            metaAfterSync(
              getMeta(),
              remote,
              new Date().toISOString(),
              remote.syncMeta?.lastOperationId,
              remote.syncMeta?.serverVersion,
            ),
          );
          baseSnapshotRef.current = remote;
          setSyncStatus("sincronizado com a nuvem");
          // Fila pendente antiga já está refletida na nuvem.
          if (queueRef.current.operations.length > 0) {
            void flushQueue(false);
          }
        } else {
          // Há alteração local que a nuvem não tem: aplica a mesclagem
          // e enfileira para subir com a base atual do servidor.
          const applied = applySnapshotToState(
            { ...merged.snapshot, updatedAt: new Date().toISOString() },
            { resetCurrent: mergedPrints !== localPrints },
          );
          persistMeta({
            ...getMeta(),
            baseUpdatedAt: remote.updatedAt,
            baseFingerprints: itemFingerprints(remote),
          });
          baseSnapshotRef.current = remote;
          enqueueSnapshotForSync(applied);
          recordHistory(
            "mesclado",
            "Alterações deste aparelho e da nuvem foram mescladas sem conflito.",
          );
          if (stateRef.current.settings.sync.autoSync) {
            void flushQueue(false);
          } else {
            setSyncStatus(
              "alterações na fila — sincronização automática desligada",
            );
          }
        }
      } catch {
        setServerReachable(false);
        setSyncStatus(
          navigator.onLine
            ? "servidor inacessível — modo local ativo, fila guardada"
            : "offline — modo local ativo, fila guardada",
        );
        recordHistory(
          "erro",
          "Não consegui falar com a nuvem ao entrar. O modo local continua e nada se perdeu.",
          `erro-reconcile-${new Date().toISOString().slice(0, 16)}`,
        );
        // Fila pendente tenta de novo com backoff (efeito da fila).
      }
    },
    [
      applyRemote,
      applySnapshotToState,
      enqueueSnapshotForSync,
      flushQueue,
      getMeta,
      persistMeta,
      recordHistory,
    ],
  );

  /**
   * Troca de contexto (Saneamento P0-2): suspende o sync anterior,
   * cancela requisições em voo, preserva os dados do contexto
   * anterior isolados no namespace dele, limpa o estado ativo e
   * carrega só o novo contexto. Nunca mescla contas diferentes.
   */
  const switchContext = useCallback((next: StorageContext) => {
    const plan = planContextSwitch(getStorageContext(), next);
    if (!plan.changed) return sessionGenRef.current.current;
    const generation = sessionGenRef.current.advance();
    inFlightRef.current?.abort();
    inFlightRef.current = null;
    if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
    flushingRef.current = false;
    setStorageContext(next);
    const initial = loadInitialLocalState();
    applyingRemoteRef.current = true;
    setSongs(initial.songs);
    setServices(initial.services);
    setActiveServiceId(initial.activeServiceId);
    setSettings(initial.settings);
    stateRef.current = {
      songs: initial.songs,
      setlist: initial.setlist,
      settings: initial.settings,
      services: initial.services,
      activeServiceId: initial.activeServiceId,
    };
    const queue = loadSyncQueue();
    queueRef.current = queue;
    setQueue(queue);
    setHistory(loadSyncHistory());
    metaRef.current = null;
    baseSnapshotRef.current = null;
    sharedBaseRef.current = null;
    pendingConflictRef.current = null;
    setPendingConflict(null);
    window.setTimeout(() => {
      applyingRemoteRef.current = false;
    }, 0);
    // Espelho durável (IndexedDB) do novo contexto, se houver.
    void migrateStorageToIndexedDb().then((migration) => {
      if (
        migration.restoredKeys.length > 0 &&
        sessionGenRef.current.isCurrent(generation)
      ) {
        const restored = loadInitialLocalState();
        applyingRemoteRef.current = true;
        setSongs(restored.songs);
        setServices(restored.services);
        setActiveServiceId(restored.activeServiceId);
        setSettings(restored.settings);
        const restoredQueue = loadSyncQueue();
        queueRef.current = restoredQueue;
        setQueue(restoredQueue);
        window.setTimeout(() => {
          applyingRemoteRef.current = false;
        }, 0);
      }
    });
    return generation;
  }, []);

  const handleAuth = useCallback(
    (account: AccountUser | null) => {
      const generation = switchContext(
        account ? { kind: "user", userId: account.id } : LOCAL_CONTEXT,
      );
      userRef.current = account;
      setUser(account);
      setImportOffer(false);
      if (account) {
        setCloudConfigured(true);
        void reconcile(account, generation);
      } else {
        setSyncStatus("modo local — dados só neste aparelho");
      }
    },
    [reconcile, switchContext],
  );

  /**
   * Resolve o conflito pendente com a escolha do operador (por item
   * ou uma escolha para todos). Aplica a mesclagem, confirma a
   * operação segurada e enfileira o resultado para subir.
   */
  const resolvePendingConflict = useCallback(
    (choice: ConflictChoice | Record<string, ConflictChoice>) => {
      const conflict = pendingConflictRef.current;
      if (!conflict) return;
      const choices: Record<string, ConflictChoice> =
        typeof choice === "string"
          ? Object.fromEntries(
              conflict.conflicts.map((item) => [item.key, choice]),
            )
          : choice;
      const merged = mergeSnapshots(
        conflict.base,
        conflict.local,
        conflict.remote,
        choices,
        new Date().toISOString(),
      );
      if (merged.conflicts.length > 0) return; // falta escolher algum item
      pendingConflictRef.current = null;
      setPendingConflict(null);
      const applied = applySnapshotToState(merged.snapshot, {
        resetCurrent: false,
      });
      if (conflict.source === "nuvem") {
        persistMeta({
          ...getMeta(),
          baseUpdatedAt: conflict.remote.updatedAt,
          baseFingerprints: itemFingerprints(conflict.remote),
        });
        baseSnapshotRef.current = conflict.remote;
        if (conflict.operationId) {
          persistQueue(ackOperation(queueRef.current, conflict.operationId));
        }
        enqueueSnapshotForSync(applied);
        recordHistory(
          "mesclado",
          "Conflito resolvido pela sua escolha e enfileirado para sincronizar.",
        );
        void flushQueue(true);
      } else {
        publishLocalState(applied, tabId);
        sharedBaseRef.current = applied;
        recordHistory(
          "mesclado",
          "Conflito entre abas resolvido pela sua escolha.",
        );
        if (userRef.current) scheduleSync();
      }
      setSyncStatus("conflito resolvido — sincronizando…");
    },
    [
      applySnapshotToState,
      enqueueSnapshotForSync,
      flushQueue,
      getMeta,
      persistMeta,
      persistQueue,
      recordHistory,
      scheduleSync,
      tabId,
    ],
  );

  // Abertura: metadados, migração IndexedDB sem perda, sessão,
  // online/offline, atualização do app e envio da fila ao reconectar.
  useEffect(() => {
    getMeta();
    void (async () => {
      await refreshStorageInfo();
      const migration = await migrateStorageToIndexedDb();
      if (migration.restoredKeys.length > 0) {
        recordHistory(
          "armazenamento",
          "Dados restaurados do armazenamento durável deste aparelho (IndexedDB).",
        );
        // Só reaplica o estado restaurado se o operador ainda não
        // editou nada nesta abertura — edição ao vivo manda mais.
        if (lastLocalEditRef.current < mountedAt) {
          const restored = loadInitialLocalState();
          applyingRemoteRef.current = true;
          setSongs(restored.songs);
          setServices(restored.services);
          setActiveServiceId(restored.activeServiceId);
          setSettings(restored.settings);
          window.setTimeout(() => {
            applyingRemoteRef.current = false;
          }, 0);
        }
        setQueue(loadSyncQueue());
        queueRef.current = loadSyncQueue();
        setHistory(loadSyncHistory());
      }
      void refreshStorageInfo();
    })();

    const goOnline = () => {
      setOnline(true);
      if (userRef.current && stateRef.current.settings.sync.autoSync) {
        void flushQueue(true);
      }
      if (!serviceModeRef.current) checkForAppUpdate();
    };
    const goOffline = () => {
      setOnline(false);
      setSyncStatus("offline — alterações ficam na fila e sincronizam ao reconectar");
    };
    const onVisible = () => {
      if (document.visibilityState === "visible" && !serviceModeRef.current) {
        checkForAppUpdate();
      }
    };
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    document.addEventListener("visibilitychange", onVisible);
    const unsubscribeUpdate = subscribeAppUpdate((available) => {
      setUpdateAvailable(available);
      if (available) {
        recordHistory(
          "atualizacao",
          "Nova versão do LouvorPro disponível — atualizar quando puder, fora do culto.",
          "atualizacao-disponivel",
        );
      }
    });
    void (async () => {
      // Aplicativo Windows sem base de API (Fase 20): modo local
      // declarado, sem tentar chamada que não existe neste aparelho.
      if (!cloudStatus().available) {
        setDesktopLocal(true);
        setSyncStatus("dados salvos neste computador");
        setServerReachable(false);
        setCloudConfigured(false);
        hydratedRef.current = true;
        return;
      }
      try {
        const response = await fetch(apiUrl("/api/auth/me"));
        const data = (await response.json()) as {
          user: AccountUser | null;
          cloudConfigured: boolean;
        };
        setServerReachable(true);
        setCloudConfigured(data.cloudConfigured);
        if (data.user) handleAuth(data.user);
        else if (queueRef.current.operations.length > 0) {
          setSyncStatus(describePending(queueRef.current, Date.now()));
        }
      } catch {
        // Sem resposta não significa nuvem desligada: pode ser só a
        // internet da igreja. O estado de conexão distingue os casos.
        setServerReachable(false);
      } finally {
        hydratedRef.current = true;
      }
    })();
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
      document.removeEventListener("visibilitychange", onVisible);
      unsubscribeUpdate();
      if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Primeiro login com conta vazia: envia os dados locais para a nuvem. */
  const importLocal = useCallback(() => {
    setImportOffer(false);
    // Importação EXPLÍCITA (P0-2): dados do namespace da conta ou,
    // se ele estiver vazio, os dados legados do modo local — nunca
    // mesclagem automática entre contextos.
    const own = loadLocalSnapshot();
    const source =
      own.songs.length > 0
        ? own
        : withStorageContext(LOCAL_CONTEXT, () => loadLocalSnapshot());
    const snapshot = { ...source, updatedAt: new Date().toISOString() };
    applySnapshotToState(snapshot, { resetCurrent: true });
    saveLocalUpdatedAt(snapshot.updatedAt);
    enqueueSnapshotForSync(snapshot);
    void flushQueue(true);
  }, [applySnapshotToState, enqueueSnapshotForSync, flushQueue]);

  const dismissImport = useCallback(() => setImportOffer(false), []);

  /** Modo culto: trava atualização e avisos intrusivos (só neste aparelho). */
  const toggleServiceMode = useCallback((enabled: boolean) => {
    setServiceMode(enabled);
    serviceModeRef.current = enabled;
    saveServiceMode(enabled);
    if (!enabled) checkForAppUpdate();
  }, []);

  /**
   * Aplica a atualização do app — só com confirmação e fora do culto.
   * Fase 19: antes, guarda um ponto de restauração local do estado
   * atual; se a versão nova estranhar algum dado, o operador volta
   * pelo painel de backup. Falha ao guardar o ponto não trava a
   * atualização (os dados locais não são apagados por atualizar),
   * mas fica registrada no histórico.
   */
  const applyUpdate = useCallback(() => {
    if (serviceModeRef.current) return false;
    const point = createRestorePoint(
      stateRef.current,
      "antes-de-atualizar",
      stateRef.current.settings.backup.restorePointLimit,
    );
    if (!point.ok) {
      recordHistory(
        "armazenamento",
        "Não consegui guardar o ponto de restauração antes de atualizar (armazenamento cheio). Exporte um backup na aba Músicas quando puder.",
      );
    }
    const applied = applyAppUpdate();
    if (applied) {
      recordHistory(
        "atualizacao",
        "Atualização do LouvorPro aplicada por você.",
      );
    }
    return applied;
  }, [recordHistory]);

  const dismissUpdate = useCallback(() => setUpdateDismissed(true), []);

  return {
    songs,
    setSongs,
    setlist,
    services,
    setServices,
    activeServiceId,
    setActiveServiceId,
    settings,
    setSettings,
    storageError,
    setStorageError,
    crossTabNotice,
    user,
    cloudConfigured,
    online,
    syncStatus,
    importOffer,
    handleAuth,
    importLocal,
    dismissImport,
    // Fase 14 — offline-first e sincronização profissional.
    connectionState,
    serverReachable,
    queue,
    pending,
    history,
    lastSyncAt,
    serviceMode,
    toggleServiceMode,
    syncNow,
    pendingConflict,
    resolvePendingConflict,
    updateAvailable,
    updateDismissed,
    dismissUpdate,
    applyUpdate,
    storageInfo,
    refreshStorageInfo,
    prepareOffline,
    clearOldCaches,
  };
}
