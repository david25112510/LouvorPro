"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AccountUser } from "@/components/AccountPanel";
import { newId } from "@/lib/lyrics";
import {
  loadInitialLocalState,
  loadLocalSnapshot,
  loadLocalUpdatedAt,
  loadOfflineQueue,
  onStorageWriteError,
  onStorageWriteSuccess,
  parseStoredActiveService,
  parseStoredServices,
  parseStoredSetlist,
  parseStoredSettings,
  parseStoredSongs,
  publishLocalState,
  saveActiveServiceId,
  saveLocalSnapshot,
  saveLocalUpdatedAt,
  saveOfflineQueue,
  saveServices,
  saveSetlist,
  saveSettings,
  saveSongs,
  STORAGE_KEYS,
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
import {
  resolveSync,
  shouldOfferImport,
  type SyncSnapshot,
} from "@/lib/sync";
import type { ServicePlan, Settings, Song } from "@/lib/types";

/**
 * Estado do culto: músicas, cultos (plano, Fase 6) e preferências com persistência
 * local imediata, sincronização entre abas do operador e, logado,
 * sincronização com a nuvem (última escrita vence, fila offline).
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
  const [cloudConfigured, setCloudConfigured] = useState<boolean | null>(null);
  const [online, setOnline] = useState(() => typeof navigator === "undefined" || navigator.onLine);
  const [syncStatus, setSyncStatus] = useState("sincronizado");
  const [importOffer, setImportOffer] = useState(false);
  const userRef = useRef<AccountUser | null>(null);
  const hydratedRef = useRef(false);
  const applyingRemoteRef = useRef(false);
  const syncTimerRef = useRef<number | null>(null);
  const stateRef = useRef({ songs, setlist, settings, services, activeServiceId });
  useEffect(() => {
    stateRef.current = { songs, setlist, settings, services, activeServiceId };
  }, [songs, setlist, settings, services, activeServiceId]);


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

  const pushSnapshot = useCallback(async (snapshot: SyncSnapshot) => {
    try {
      const response = await fetch("/api/state", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(snapshot),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = (await response.json()) as { snapshot?: unknown };
      const remote = parseStoredSnapshot(data.snapshot);
      if (!remote) throw new Error("Resposta inválida do servidor.");
      saveOfflineQueue(null);
      saveLocalUpdatedAt(remote.updatedAt);
      setSyncStatus("sincronizado com a nuvem");
      return true;
    } catch {
      // Offline ou servidor fora: guarda na fila para enviar ao reconectar.
      saveOfflineQueue(snapshot);
      setSyncStatus("alterações na fila, aguardando conexão");
      return false;
    }
  }, []);

  const scheduleSync = useCallback(() => {
    if (!userRef.current) return;
    if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
    setSyncStatus("sincronizando…");
    syncTimerRef.current = window.setTimeout(() => {
      const snapshot: SyncSnapshot = {
        ...stateRef.current,
        updatedAt: loadLocalUpdatedAt(),
      };
      void pushSnapshot(snapshot);
    }, 800);
  }, [pushSnapshot]);

  const firstSaveRef = useRef(true);
  // Salva local sempre; logado, agenda o envio para a nuvem (com fila offline).
  // Mudança vinda de outra aba/nuvem não é regravada nem republicada
  // (sem loop de gravação entre abas).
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
    publishLocalState(
      { songs, setlist, settings, services, activeServiceId },
      tabId,
    );
    saveLocalUpdatedAt(new Date().toISOString());
    if (hydratedRef.current) scheduleSync();
  }, [songs, setlist, settings, services, activeServiceId, scheduleSync, tabId]);

  const applyRemote = useCallback((snapshot: SyncSnapshot) => {
    const ensured = ensureServices({
      services: snapshot.services ?? [],
      activeServiceId: snapshot.activeServiceId,
      setlist: snapshot.setlist,
      songs: snapshot.songs,
    });
    const pruned: SyncSnapshot = {
      ...snapshot,
      // Fase 10: nuvem/cliente antigo sem dados da Bíblia não apaga
      // favoritos/histórico/listas locais ao aplicar o snapshot.
      settings:
        snapshot.bibleAbsent ||
        snapshot.stageAbsent ||
        snapshot.remoteAbsent ||
        snapshot.streamAbsent
          ? {
              ...snapshot.settings,
              ...(snapshot.bibleAbsent
                ? { bible: stateRef.current.settings.bible }
                : {}),
              // Fase 11: idem para layout/mensagens prontas do palco.
              ...(snapshot.stageAbsent
                ? { stageMonitor: stateRef.current.settings.stageMonitor }
                : {}),
              // Fase 12: idem para a preferência do controle remoto.
              ...(snapshot.remoteAbsent
                ? { remote: stateRef.current.settings.remote }
                : {}),
              // Fase 13: idem para a configuração da transmissão.
              ...(snapshot.streamAbsent
                ? { stream: stateRef.current.settings.stream }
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
    setSongs(pruned.songs);
    setServices(pruned.services);
    setActiveServiceId(pruned.activeServiceId);
    setSettings(pruned.settings);
    onRemoteAppliedRef.current();
    window.setTimeout(() => {
      applyingRemoteRef.current = false;
    }, 0);
  }, []);

  /** Estado vindo de outra aba do operador: aplica sem regravar/republicar. */
  const applyFromOtherTab = useCallback((state: LocalState) => {
    const current = stateRef.current;
    const ensured = ensureServices({
      services: state.services ?? [],
      activeServiceId: state.activeServiceId,
      setlist: state.setlist,
      songs: state.songs,
    });
    const next: LocalState = {
      songs: state.songs,
      setlist: deriveSetlist(
        findActiveService(ensured.services, ensured.activeServiceId),
        state.songs,
      ),
      // Fase 8: aba antiga não conhece temas personalizados — os
      // atuais são preservados em vez de apagados pelo sync.
      settings:
        state.themesAbsent ||
        state.audioAbsent ||
        state.bibleAbsent ||
        state.stageAbsent ||
        state.remoteAbsent ||
        state.streamAbsent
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
            }
          : state.settings,
      services: ensured.services,
      activeServiceId: ensured.activeServiceId,
    };
    if (JSON.stringify(current) === JSON.stringify(next)) return;
    applyingRemoteRef.current = true;
    setSongs(next.songs);
    setServices(next.services);
    setActiveServiceId(next.activeServiceId);
    setSettings(next.settings);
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
    window.setTimeout(() => {
      applyingRemoteRef.current = false;
    }, 0);
  }, []);

  // Conflito entre abas: BroadcastChannel (com id de origem) + evento
  // storage como reserva. Quem recebe aplica; ninguém ecoa.
  useEffect(() => {
    const unsubscribe = subscribeLocalState(tabId, applyFromOtherTab);
    const onStorage = (event: StorageEvent) => {
      if (event.newValue === null) return;
      const current = stateRef.current;
      if (event.key === STORAGE_KEYS.songs) {
        const songsFromTab = parseStoredSongs(event.newValue);
        applyFromOtherTab({ ...current, songs: songsFromTab });
      } else if (event.key === STORAGE_KEYS.services) {
        applyFromOtherTab({
          ...current,
          services: parseStoredServices(event.newValue),
        });
      } else if (event.key === STORAGE_KEYS.activeService) {
        applyFromOtherTab({
          ...current,
          activeServiceId: parseStoredActiveService(event.newValue),
        });
      } else if (event.key === STORAGE_KEYS.setlist) {
        // Espelho legado: só migra se ainda não há cultos nesta aba.
        if (current.services.length === 0) {
          applyFromOtherTab({
            ...current,
            setlist: pruneSetlist(
              parseStoredSetlist(event.newValue),
              current.songs,
            ),
          });
        }
      } else if (event.key === STORAGE_KEYS.settings) {
        // Aba antiga gravando preferências sem temas: preserva os
        // temas personalizados atuais (Fase 8).
        let themesAbsent = true;
        let audioAbsent = true;
        let bibleAbsent = true;
        let stageAbsent = true;
        let remoteAbsent = true;
        let streamAbsent = true;
        try {
          const raw = JSON.parse(event.newValue) as Record<string, unknown>;
          themesAbsent = !("customThemes" in raw);
          audioAbsent = !("audio" in raw);
          bibleAbsent = !("bible" in raw);
          stageAbsent = !("stageMonitor" in raw);
          remoteAbsent = !("remote" in raw);
          streamAbsent = !("stream" in raw);
        } catch {
          themesAbsent = true;
          audioAbsent = true;
          bibleAbsent = true;
          stageAbsent = true;
          remoteAbsent = true;
          streamAbsent = true;
        }
        applyFromOtherTab({
          ...current,
          settings: parseStoredSettings(event.newValue),
          themesAbsent,
          audioAbsent,
          bibleAbsent,
          stageAbsent,
          remoteAbsent,
          streamAbsent,
        });
      }
    };
    window.addEventListener("storage", onStorage);
    return () => {
      unsubscribe();
      window.removeEventListener("storage", onStorage);
    };
  }, [applyFromOtherTab, tabId]);

  /** Ao logar: nuvem vazia oferece importar o local; senão, última escrita vence. */
  const reconcile = useCallback(
    async (account: AccountUser) => {
      try {
        const response = await fetch("/api/state");
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = (await response.json()) as { snapshot?: unknown };
        const parsedRemote = parseStoredSnapshot(data.snapshot);
        if (!parsedRemote) throw new Error("Resposta inválida do servidor.");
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
        if (shouldOfferImport(local, remote)) {
          setImportOffer(true);
          setSyncStatus("conta vazia — importe os dados locais quando quiser");
          return;
        }
        const decision = resolveSync(local, remote);
        if (decision === "remoto") {
          applyRemote(remote);
          setSyncStatus("dados da nuvem carregados");
        } else if (decision === "local") {
          await pushSnapshot(local);
        } else {
          setSyncStatus("sincronizado com a nuvem");
        }
      } catch {
        setSyncStatus("sem conexão com a nuvem — modo local ativo");
      }
      void account;
    },
    [applyRemote, pushSnapshot],
  );

  const handleAuth = useCallback(
    (account: AccountUser | null) => {
      userRef.current = account;
      setUser(account);
      setImportOffer(false);
      if (account) {
        setCloudConfigured(true);
        void reconcile(account);
      } else {
        setSyncStatus("sincronizado");
      }
    },
    [reconcile],
  );

  // Sessão existente + estado online/offline + envio da fila ao reconectar.
  useEffect(() => {
    const goOnline = () => {
      setOnline(true);
      const queued = loadOfflineQueue();
      if (queued && userRef.current) void pushSnapshot(queued);
    };
    const goOffline = () => setOnline(false);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    void (async () => {
      try {
        const response = await fetch("/api/auth/me");
        const data = (await response.json()) as {
          user: AccountUser | null;
          cloudConfigured: boolean;
        };
        setCloudConfigured(data.cloudConfigured);
        if (data.user) handleAuth(data.user);
      } catch {
        setCloudConfigured(false);
      } finally {
        hydratedRef.current = true;
      }
    })();
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
    };
  }, [handleAuth, pushSnapshot]);
  /** Primeiro login com conta vazia: envia os dados locais para a nuvem. */
  const importLocal = useCallback(() => {
    setImportOffer(false);
    const local = loadLocalSnapshot();
    const snapshot = { ...local, updatedAt: new Date().toISOString() };
    saveLocalUpdatedAt(snapshot.updatedAt);
    void pushSnapshot(snapshot);
  }, [pushSnapshot]);

  const dismissImport = useCallback(() => setImportOffer(false), []);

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
  };
}
