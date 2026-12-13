"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AccountPanel, type AccountUser } from "./AccountPanel";
import { Stage } from "./Stage";
import {
  BIBLE_CREDIT,
  BIBLE_VERSION_NAME,
  fetchPassage,
  paginateVerses,
  parseReference,
  type BiblePassage,
  type BibleReference,
} from "@/lib/bible";
import {
  backupFileName,
  parseBackup,
  serializeBackup,
  type BackupData,
} from "@/lib/backup";
import { moveItem, newId, parseLyrics } from "@/lib/lyrics";
import { buildPhraseKey } from "@/lib/phraseKey";
import { publishProjection, subscribeProjection } from "@/lib/projection";
import {
  loadBibleHistory,
  loadInitialLocalState,
  loadLocalSnapshot,
  loadLocalUpdatedAt,
  loadOfflineQueue,
  markSeeded,
  onStorageWriteError,
  onStorageWriteSuccess,
  parseStoredSetlist,
  parseStoredSettings,
  parseStoredSongs,
  publishLocalState,
  saveBibleHistory,
  saveLocalSnapshot,
  saveLocalUpdatedAt,
  saveOfflineQueue,
  saveSetlist,
  saveSettings,
  saveSongs,
  STORAGE_KEYS,
  subscribeLocalState,
  type LocalState,
} from "@/lib/repository";
import { parseStoredSnapshot } from "@/lib/schemas";
import { pruneSetlist, reorderSetlist } from "@/lib/setlist";
import {
  resolveSync,
  shouldOfferImport,
  type SyncSnapshot,
} from "@/lib/sync";
import { THEMES, themeAt } from "@/lib/themes";
import type { Phrase, ProjectionState, PulseMode, Settings, Song } from "@/lib/types";
import { useBeat } from "@/lib/useBeat";

type Tab = "operador" | "musicas" | "setlist";

const btn =
  "rounded-full border border-white/25 bg-white/10 px-5 py-3 text-base font-semibold text-white transition hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-40";
const btnPrimary =
  "rounded-full border border-amber-500 bg-amber-500 px-6 py-3 text-base font-bold text-amber-950 transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-40";
const btnSmall =
  "rounded-full border border-white/25 bg-white/10 px-3 py-1.5 text-sm font-semibold text-white transition hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-40";
const input =
  "w-full rounded-xl border border-white/20 bg-black/40 px-4 py-3 text-base text-white placeholder-white/35 outline-none focus:border-amber-400";

export function LouvorApp() {
  const [tab, setTab] = useState<Tab>("operador");
  const [initialLocal] = useState(loadInitialLocalState);
  const [songs, setSongs] = useState<Song[]>(initialLocal.songs);
  const [setlist, setSetlist] = useState<string[]>(initialLocal.setlist);
  const [settings, setSettings] = useState<Settings>(initialLocal.settings);
  // Avisos compreensíveis (salvar local, pop-up, outra aba, backup).
  const [storageError, setStorageError] = useState<{ key: string; message: string } | null>(null);
  const [popupError, setPopupError] = useState<string | null>(null);
  const [crossTabNotice, setCrossTabNotice] = useState<string | null>(null);
  const crossTabTimerRef = useRef<number | null>(null);
  // Identidade desta aba (sync entre abas) e desta sessão de projeção.
  const [tabId] = useState(() => newId("aba"));
  const [projectionSession] = useState(() => newId("operador"));
  const projectionSeqRef = useRef(0);
  const [currentSongId, setCurrentSongId] = useState<string | null>(null);
  const [phraseIndex, setPhraseIndex] = useState(0);
  const [emergency, setEmergency] = useState(false);
  const emergencyRef = useRef(false);
  const [inPageProjection, setInPageProjection] = useState(false);
  // Controles da projeção nesta tela esmaecem sozinhos e voltam ao
  // mover o mouse ou tocar (redesign do telão aprovado em 12/12/2026).
  const [projectionControlsVisible, setProjectionControlsVisible] = useState(true);
  const projectionControlsTimer = useRef<number | null>(null);
  const wakeProjectionControls = useCallback(() => {
    setProjectionControlsVisible(true);
    if (projectionControlsTimer.current) {
      window.clearTimeout(projectionControlsTimer.current);
    }
    projectionControlsTimer.current = window.setTimeout(
      () => setProjectionControlsVisible(false),
      3000,
    );
  }, []);
  useEffect(() => {
    if (!inPageProjection) return;
    projectionControlsTimer.current = window.setTimeout(
      () => setProjectionControlsVisible(false),
      3000,
    );
    return () => {
      if (projectionControlsTimer.current) {
        window.clearTimeout(projectionControlsTimer.current);
      }
    };
  }, [inPageProjection]);
  const [pulse, setPulse] = useState({ strength: 0, seq: 0 });
  const [beatFlash, setBeatFlash] = useState(false);
  useEffect(() => {
    emergencyRef.current = emergency;
  }, [emergency]);
  // Em emergência o Stage recebe pulso zerado, mesmo que uma batida
  // antiga ainda esteja no estado.
  const stagePulse = emergency ? { strength: 0, seq: pulse.seq } : pulse;
  // Bíblia (Fase 2): trecho encontrado, tela atual e se está no telão.
  const [biblePassage, setBiblePassage] = useState<BiblePassage | null>(null);
  const [biblePage, setBiblePage] = useState(0);
  const [bibleProjecting, setBibleProjecting] = useState(false);
  const [bibleHistory, setBibleHistory] = useState<string[]>(() =>
    loadBibleHistory(),
  );
  const bibleInputRef = useRef<HTMLInputElement>(null);
  // Conta/nuvem/offline (Fase 3)
  const [user, setUser] = useState<AccountUser | null>(null);
  const [cloudConfigured, setCloudConfigured] = useState<boolean | null>(null);
  const [online, setOnline] = useState(() => typeof navigator === "undefined" || navigator.onLine);
  const [syncStatus, setSyncStatus] = useState("sincronizado");
  const [importOffer, setImportOffer] = useState(false);
  const userRef = useRef<AccountUser | null>(null);
  const hydratedRef = useRef(false);
  const applyingRemoteRef = useRef(false);
  const syncTimerRef = useRef<number | null>(null);
  const stateRef = useRef({ songs, setlist, settings });
  useEffect(() => {
    stateRef.current = { songs, setlist, settings };
  }, [songs, setlist, settings]);

  useEffect(() => {
    saveBibleHistory(bibleHistory);
  }, [bibleHistory]);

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
    saveSettings(settings);
    if (firstSaveRef.current) {
      firstSaveRef.current = false;
      return;
    }
    publishLocalState({ songs, setlist, settings }, tabId);
    saveLocalUpdatedAt(new Date().toISOString());
    if (hydratedRef.current) scheduleSync();
  }, [songs, setlist, settings, scheduleSync, tabId]);

  const applyRemote = useCallback((snapshot: SyncSnapshot) => {
    const pruned: SyncSnapshot = {
      ...snapshot,
      setlist: pruneSetlist(snapshot.setlist, snapshot.songs),
    };
    applyingRemoteRef.current = true;
    saveLocalSnapshot(pruned);
    setSongs(pruned.songs);
    setSetlist(pruned.setlist);
    setSettings(pruned.settings);
    setCurrentSongId(null);
    setPhraseIndex(0);
    window.setTimeout(() => {
      applyingRemoteRef.current = false;
    }, 0);
  }, []);

  /** Estado vindo de outra aba do operador: aplica sem regravar/republicar. */
  const applyFromOtherTab = useCallback((state: LocalState) => {
    const current = stateRef.current;
    const next: LocalState = {
      songs: state.songs,
      setlist: pruneSetlist(state.setlist, state.songs),
      settings: state.settings,
    };
    if (JSON.stringify(current) === JSON.stringify(next)) return;
    applyingRemoteRef.current = true;
    setSongs(next.songs);
    setSetlist(next.setlist);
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
        applyFromOtherTab({
          songs: songsFromTab,
          setlist: pruneSetlist(current.setlist, songsFromTab),
          settings: current.settings,
        });
      } else if (event.key === STORAGE_KEYS.setlist) {
        applyFromOtherTab({
          ...current,
          setlist: pruneSetlist(parseStoredSetlist(event.newValue), current.songs),
        });
      } else if (event.key === STORAGE_KEYS.settings) {
        applyFromOtherTab({
          ...current,
          settings: parseStoredSettings(event.newValue),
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
        const remote: SyncSnapshot = {
          ...parsedRemote,
          setlist: pruneSetlist(parsedRemote.setlist, parsedRemote.songs),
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

  const queue = useMemo(() => {
    const byId = new Map(songs.map((song) => [song.id, song]));
    const fromSetlist = setlist
      .map((id) => byId.get(id))
      .filter((song): song is Song => Boolean(song));
    return fromSetlist.length > 0 ? fromSetlist : songs;
  }, [songs, setlist]);

  const currentSong =
    queue.find((song) => song.id === currentSongId) ?? queue[0] ?? null;
  const safePhraseIndex = currentSong
    ? Math.min(phraseIndex, Math.max(0, currentSong.phrases.length - 1))
    : 0;
  const currentPhrase = currentSong?.phrases[safePhraseIndex] ?? null;

  const nextPhraseText = useMemo(() => {
    if (!currentSong) return "";
    const nextInSong = currentSong.phrases[safePhraseIndex + 1];
    if (nextInSong) return nextInSong.text;
    const songPos = queue.findIndex((song) => song.id === currentSong.id);
    return queue[songPos + 1]?.phrases[0]?.text ?? "";
  }, [currentSong, queue, safePhraseIndex]);

  const biblePages = useMemo(
    () => (biblePassage ? paginateVerses(biblePassage.verses) : []),
    [biblePassage],
  );
  const safeBiblePage = Math.min(biblePage, Math.max(0, biblePages.length - 1));

  const projectionState: ProjectionState = useMemo(
    () => ({
      phrase: currentPhrase?.text ?? "",
      nextPhrase: nextPhraseText,
      songTitle: currentSong?.title ?? "",
      section: currentPhrase?.section,
      themeIndex: settings.themeIndex,
      wordMs: settings.wordMs,
      emergency,
      phraseKey: buildPhraseKey({
        songId: currentSong?.id,
        phraseIndex: safePhraseIndex,
        phraseText: currentPhrase?.text ?? "",
        nextPhraseText,
        emergency,
        bibleKey:
          bibleProjecting && biblePassage
            ? `${biblePassage.label}-${safeBiblePage}`
            : undefined,
      }),
      updatedAt: 0,
      bible:
        bibleProjecting && biblePassage
          ? {
              label: biblePassage.label,
              version: BIBLE_VERSION_NAME,
              credit: BIBLE_CREDIT,
              pages: biblePages,
              pageIndex: safeBiblePage,
            }
          : undefined,
    }),
    [
      biblePages,
      biblePassage,
      bibleProjecting,
      currentPhrase,
      currentSong,
      emergency,
      nextPhraseText,
      safeBiblePage,
      safePhraseIndex,
      settings,
    ],
  );

  const projectionStateRef = useRef(projectionState);
  useEffect(() => {
    projectionStateRef.current = projectionState;
  }, [projectionState]);

  /** Publica com seq crescente + sessão, para a projeção ignorar o velho. */
  const publishCurrentProjection = useCallback(() => {
    projectionSeqRef.current += 1;
    publishProjection({
      type: "state",
      state: {
        ...projectionStateRef.current,
        seq: projectionSeqRef.current,
        session: projectionSession,
        updatedAt: Date.now(),
      },
    });
  }, [projectionSession]);

  useEffect(() => {
    publishCurrentProjection();
  }, [projectionState, publishCurrentProjection]);

  // Reconexão: a janela de projeção pede o estado ao abrir/ganhar foco;
  // respondemos com o estado atual. (Estados/pulsos recebidos aqui são
  // o eco de outros operadores e são ignorados.)
  useEffect(
    () =>
      subscribeProjection((message) => {
        if (message.type === "request-state") publishCurrentProjection();
      }),
    [publishCurrentProjection],
  );

  const handlePulse = useCallback((strength: number) => {
    // Emergência: nenhum pulso é publicado nem exibido.
    if (emergencyRef.current) return;
    setPulse((prev) => ({ strength, seq: prev.seq + 1 }));
    setBeatFlash(true);
    window.setTimeout(() => setBeatFlash(false), 90);
    publishProjection({ type: "pulse", strength });
  }, []);

  const { micError, micActive } = useBeat({
    mode: settings.pulseMode,
    bpm: settings.bpm,
    sensitivity: settings.sensitivity,
    onPulse: handlePulse,
  });

  const goTo = useCallback(
    (songId: string, index: number) => {
      setCurrentSongId(songId);
      setPhraseIndex(index);
      setEmergency(false);
    },
    [],
  );

  const next = useCallback(() => {
    if (!currentSong) return;
    if (safePhraseIndex + 1 < currentSong.phrases.length) {
      goTo(currentSong.id, safePhraseIndex + 1);
      return;
    }
    const songPos = queue.findIndex((song) => song.id === currentSong.id);
    const nextSong = queue[songPos + 1];
    if (nextSong) goTo(nextSong.id, 0);
  }, [currentSong, goTo, queue, safePhraseIndex]);

  const prev = useCallback(() => {
    if (!currentSong) return;
    if (safePhraseIndex > 0) {
      goTo(currentSong.id, safePhraseIndex - 1);
      return;
    }
    const songPos = queue.findIndex((song) => song.id === currentSong.id);
    const prevSong = queue[songPos - 1];
    if (prevSong) goTo(prevSong.id, Math.max(0, prevSong.phrases.length - 1));
  }, [currentSong, goTo, queue, safePhraseIndex]);

  const cycleTheme = useCallback(() => {
    setSettings((prevSettings) => ({
      ...prevSettings,
      themeIndex: (prevSettings.themeIndex + 1) % THEMES.length,
    }));
  }, []);

  /** Busca a referência digitada; devolve a mensagem de erro, se houver. */
  const searchBible = useCallback(
    async (input: string): Promise<string | null> => {
      const parsed = parseReference(input);
      if (!parsed.ok) return parsed.error;
      const result = await fetchPassage(parsed.reference);
      if (!result.ok) return result.error;
      setBiblePassage(result.passage);
      setBiblePage(0);
      return null;
    },
    [],
  );

  const projectBible = useCallback(() => {
    if (!biblePassage) return;
    setBibleProjecting(true);
    setEmergency(false);
    setBibleHistory((history) =>
      [biblePassage.label, ...history.filter((item) => item !== biblePassage.label)].slice(0, 12),
    );
  }, [biblePassage]);

  /** Anda um versículo para frente/trás dentro do capítulo, mantendo o tamanho do trecho. */
  const shiftBibleVerse = useCallback(
    async (delta: number): Promise<string | null> => {
      if (!biblePassage) return null;
      const ref: BibleReference = biblePassage.reference;
      const start = (ref.verseStart ?? 1) + delta;
      const size = biblePassage.verses.length;
      if (start < 1) return "Já está no primeiro versículo do capítulo.";
      if (start + size - 1 > biblePassage.chapterVerseCount) {
        return "Já está no último versículo do capítulo.";
      }
      const result = await fetchPassage({
        ...ref,
        verseStart: start,
        verseEnd: size > 1 ? start + size - 1 : undefined,
      });
      if (!result.ok) return result.error;
      setBiblePassage(result.passage);
      setBiblePage(0);
      if (bibleProjecting) {
        setBibleHistory((history) =>
          [result.passage.label, ...history.filter((item) => item !== result.passage.label)].slice(0, 12),
        );
      }
      return null;
    },
    [biblePassage, bibleProjecting],
  );

  /** Espaço/seta com a Bíblia no telão: próxima tela do trecho ou próximo versículo. */
  const bibleNext = useCallback(() => {
    if (safeBiblePage + 1 < biblePages.length) {
      setBiblePage(safeBiblePage + 1);
    } else {
      void shiftBibleVerse(1);
    }
  }, [biblePages.length, safeBiblePage, shiftBibleVerse]);

  const biblePrev = useCallback(() => {
    if (safeBiblePage > 0) {
      setBiblePage(safeBiblePage - 1);
    } else {
      void shiftBibleVerse(-1);
    }
  }, [safeBiblePage, shiftBibleVerse]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // Ctrl+K (busca na Bíblia) é o único atalho com modificador.
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        if (event.repeat) return;
        event.preventDefault();
        setTab("operador");
        window.setTimeout(() => bibleInputRef.current?.focus(), 0);
        return;
      }
      // Segurar a tecla ou usar Ctrl/Alt/Meta não dispara atalho nenhum.
      if (event.repeat || event.ctrlKey || event.altKey || event.metaKey) {
        return;
      }
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      // B (busca na Bíblia) funciona de qualquer aba do operador.
      if (event.key.toLowerCase() === "b" && !inPageProjection) {
        setTab("operador");
        window.setTimeout(() => bibleInputRef.current?.focus(), 0);
        return;
      }
      // Avançar/voltar/tema/emergência só no Operador ou na projeção
      // nesta tela — espaço na aba Músicas não mexe na letra.
      if (tab !== "operador" && !inPageProjection) return;
      // Espaço com botão focado clicaria o botão E avançaria: o clique
      // do botão vence, o atalho não dispara.
      const buttonFocused =
        target?.tagName === "BUTTON" || target?.closest?.("button") != null;
      if (event.code === "Space" && buttonFocused) return;
      if (event.code === "Space" || event.code === "ArrowRight") {
        event.preventDefault();
        if (bibleProjecting) bibleNext();
        else next();
      } else if (event.code === "ArrowLeft") {
        event.preventDefault();
        if (bibleProjecting) biblePrev();
        else prev();
      } else if (event.key.toLowerCase() === "t") {
        cycleTheme();
      } else if (event.key.toLowerCase() === "e") {
        setEmergency((value) => !value);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    bibleNext,
    biblePrev,
    bibleProjecting,
    cycleTheme,
    inPageProjection,
    next,
    prev,
    tab,
  ]);

  const openProjection = () => {
    publishCurrentProjection();
    const popup = window.open(
      "/projecao",
      "louvorpro-projecao",
      "popup,width=1280,height=720",
    );
    if (!popup) {
      setPopupError(
        "O navegador bloqueou a janela de projeção. Permita pop-ups para este site e tente de novo — ou use “Projetar nesta tela”.",
      );
      return;
    }
    setPopupError(null);
    popup.focus();
  };

  /** Biblioteca alterada (criar/editar/excluir): setlist é podado junto. */
  const handleSongsChange = (nextSongs: Song[]) => {
    setSongs(nextSongs);
    setSetlist((list) => pruneSetlist(list, nextSongs));
    if (
      currentSongId &&
      !nextSongs.some((song) => song.id === currentSongId)
    ) {
      setCurrentSongId(null);
      setPhraseIndex(0);
    }
  };

  /** Backup importado e confirmado: substitui tudo (setlist já podado). */
  const handleImportBackup = (data: BackupData) => {
    markSeeded();
    setSongs(data.songs);
    setSetlist(pruneSetlist(data.setlist, data.songs));
    setSettings(data.settings);
    setCurrentSongId(null);
    setPhraseIndex(0);
    setEmergency(false);
    setBibleProjecting(false);
  };

  if (inPageProjection) {
    return (
      <div
        className={`fixed inset-0 ${projectionControlsVisible ? "" : "cursor-none"}`}
        onMouseMove={wakeProjectionControls}
        onTouchStart={wakeProjectionControls}
      >
        <Stage state={projectionState} pulse={stagePulse} />
        <button
          type="button"
          className={`absolute right-4 bottom-4 z-20 rounded-full bg-black/50 px-4 py-2 text-sm font-semibold text-white/80 backdrop-blur transition-opacity duration-500 ${
            projectionControlsVisible ? "opacity-100" : "pointer-events-none opacity-0"
          }`}
          onClick={() => setInPageProjection(false)}
        >
          Sair da projeção
        </button>
      </div>
    );
  }

  return (
    <main className="mx-auto min-h-screen w-full max-w-6xl px-4 py-6 text-white">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight">LouvorPro</h1>
          <p className="text-white/60">
            Projeção de louvor — letra animada e fundo que pulsa com a banda.
          </p>
        </div>
        <nav className="flex gap-2" aria-label="Seções">
          {(
            [
              ["operador", "Operador"],
              ["musicas", "Músicas"],
              ["setlist", "Setlist do culto"],
            ] as [Tab, string][]
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => setTab(value)}
              className={tab === value ? btnPrimary : btn}
            >
              {label}
            </button>
          ))}
        </nav>
      </header>

      <AccountPanel
        user={user}
        cloudConfigured={cloudConfigured}
        online={online}
        syncStatus={syncStatus}
        importOffer={importOffer}
        onAuth={handleAuth}
        onImportLocal={() => {
          setImportOffer(false);
          const local = loadLocalSnapshot();
          const snapshot = { ...local, updatedAt: new Date().toISOString() };
          saveLocalUpdatedAt(snapshot.updatedAt);
          void pushSnapshot(snapshot);
        }}
        onDismissImport={() => setImportOffer(false)}
      />

      {storageError && (
        <div
          role="alert"
          className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-400/40 bg-red-500/15 px-5 py-4 text-red-100"
        >
          <p>{storageError.message}</p>
          <button
            type="button"
            className={btnSmall}
            onClick={() => setStorageError(null)}
          >
            Entendi
          </button>
        </div>
      )}
      {popupError && (
        <div
          role="alert"
          className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-400/40 bg-amber-500/15 px-5 py-4 text-amber-100"
        >
          <p>{popupError}</p>
          <div className="flex gap-2">
            <button
              type="button"
              className={btnSmall}
              onClick={() => {
                setPopupError(null);
                setProjectionControlsVisible(true);
                setInPageProjection(true);
              }}
            >
              Projetar nesta tela
            </button>
            <button
              type="button"
              className={btnSmall}
              onClick={() => setPopupError(null)}
            >
              Fechar
            </button>
          </div>
        </div>
      )}
      {crossTabNotice && (
        <div
          role="status"
          className="mb-4 rounded-2xl border border-white/15 bg-white/5 px-5 py-3 text-sm text-white/70"
        >
          {crossTabNotice}
        </div>
      )}

      {tab === "operador" && (
        <section className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
          <div>
            <div className="aspect-video overflow-hidden rounded-2xl border border-white/15 shadow-2xl">
              <Stage state={projectionState} pulse={stagePulse} compact />
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button type="button" className={btn} onClick={prev}>
                ← Anterior
              </button>
              <button type="button" className={btnPrimary} onClick={next}>
                Próxima frase →
              </button>
              <button type="button" className={btn} onClick={openProjection}>
                Abrir projeção
              </button>
              <button
                type="button"
                className={btn}
                onClick={() => {
                  setProjectionControlsVisible(true);
                  setInPageProjection(true);
                }}
              >
                Projetar nesta tela
              </button>
              <button
                type="button"
                className={emergency ? btnPrimary : btn}
                onClick={() => setEmergency((value) => !value)}
              >
                Emergência (E)
              </button>
            </div>
            <p className="mt-3 text-sm text-white/50">
              Atalhos: <strong>espaço</strong> avança · <strong>←</strong> volta ·{" "}
              <strong>T</strong> troca o tema · <strong>E</strong> tela de emergência ·{" "}
              <strong>B</strong> busca na Bíblia.
              Arraste a janela de projeção para o projetor/TV e clique nela para tela
              cheia.
            </p>

            <div className="mt-6 rounded-2xl border border-white/10 bg-white/5 p-5">
              <h2 className="mb-3 text-lg font-bold">Tema e ritmo da letra</h2>
              <div className="flex flex-wrap gap-2">
                {THEMES.map((theme, index) => (
                  <button
                    key={theme.name}
                    type="button"
                    onClick={() =>
                      setSettings((s) => ({ ...s, themeIndex: index }))
                    }
                    className={
                      settings.themeIndex === index ? btnPrimary : btnSmall
                    }
                  >
                    {theme.name}
                  </button>
                ))}
              </div>
              <label className="mt-4 flex items-center gap-3 font-semibold">
                Velocidade da letra
                <input
                  type="range"
                  min={180}
                  max={900}
                  step={20}
                  value={settings.wordMs}
                  onChange={(event) =>
                    setSettings((s) => ({ ...s, wordMs: Number(event.target.value) }))
                  }
                  className="w-44 accent-amber-500"
                />
                <span className="text-white/60">
                  {settings.wordMs <= 300
                    ? "rápida"
                    : settings.wordMs >= 650
                      ? "lenta"
                      : "normal"}
                </span>
              </label>
            </div>

            <div className="mt-4 rounded-2xl border border-white/10 bg-white/5 p-5">
              <h2 className="mb-3 flex items-center gap-3 text-lg font-bold">
                Fundo pulsando
                <span
                  aria-hidden
                  className={`inline-block h-3.5 w-3.5 rounded-full transition ${
                    beatFlash && !emergency ? "scale-150 bg-amber-400" : "bg-white/20"
                  }`}
                />
              </h2>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    ["off", "Desligado"],
                    ["demo", "Batida demo"],
                    ["mic", "Microfone"],
                  ] as [PulseMode, string][]
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() =>
                      setSettings((s) => ({ ...s, pulseMode: value }))
                    }
                    className={settings.pulseMode === value ? btnPrimary : btnSmall}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {settings.pulseMode === "demo" && (
                <label className="mt-4 flex items-center gap-3 font-semibold">
                  BPM
                  <input
                    type="range"
                    min={60}
                    max={160}
                    step={1}
                    value={settings.bpm}
                    onChange={(event) =>
                      setSettings((s) => ({ ...s, bpm: Number(event.target.value) }))
                    }
                    className="w-44 accent-amber-500"
                  />
                  <span className="text-white/60">{settings.bpm} BPM</span>
                </label>
              )}
              {settings.pulseMode === "mic" && (
                <>
                  <label className="mt-4 flex items-center gap-3 font-semibold">
                    Sensibilidade do bumbo
                    <input
                      type="range"
                      min={0.5}
                      max={2}
                      step={0.1}
                      value={settings.sensitivity}
                      onChange={(event) =>
                        setSettings((s) => ({
                          ...s,
                          sensitivity: Number(event.target.value),
                        }))
                      }
                      className="w-44 accent-amber-500"
                    />
                    <span className="text-white/60">
                      {micActive ? "ouvindo…" : "aguardando microfone"}
                    </span>
                  </label>
                  {micError && <p className="mt-2 text-red-300">{micError}</p>}
                </>
              )}
            </div>

            <BiblePanel
              inputRef={bibleInputRef}
              passage={biblePassage}
              page={safeBiblePage}
              pageCount={biblePages.length}
              projecting={bibleProjecting}
              history={bibleHistory}
              onSearch={searchBible}
              onProject={projectBible}
              onBackToSong={() => setBibleProjecting(false)}
              onShiftVerse={shiftBibleVerse}
              onPage={setBiblePage}
            />
          </div>

          <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
            <h2 className="text-lg font-bold">
              {currentSong ? currentSong.title : "Nenhuma música"}
            </h2>
            <p className="mb-4 text-sm text-white/50">
              {queue.length > 0
                ? `Música ${queue.findIndex((s) => s.id === currentSong?.id) + 1} de ${queue.length} no setlist · tema ${themeAt(settings.themeIndex).name}`
                : "Cadastre uma música na aba Músicas."}
            </p>
            <div className="mb-4 flex flex-wrap gap-2">
              {queue.map((song) => (
                <button
                  key={song.id}
                  type="button"
                  onClick={() => goTo(song.id, 0)}
                  className={song.id === currentSong?.id ? btnPrimary : btnSmall}
                >
                  {song.title}
                </button>
              ))}
            </div>
            <ol className="max-h-[55vh] space-y-1.5 overflow-y-auto pr-1">
              {currentSong?.phrases.map((phrase, index) => (
                <li key={phrase.id}>
                  <button
                    type="button"
                    onClick={() => goTo(currentSong.id, index)}
                    className={`w-full rounded-xl px-4 py-2.5 text-left transition ${
                      index === safePhraseIndex
                        ? "bg-amber-500 font-bold text-amber-950"
                        : "bg-white/5 text-white/85 hover:bg-white/10"
                    }`}
                  >
                    {phrase.section && (
                      <span className="mr-2 text-xs font-bold tracking-wider uppercase opacity-60">
                        {phrase.section}
                      </span>
                    )}
                    {phrase.text}
                  </button>
                </li>
              ))}
            </ol>
          </div>
        </section>
      )}

      {tab === "musicas" && (
        <>
          <Library
            songs={songs}
            onChange={handleSongsChange}
            onAddToSetlist={(id) =>
              setSetlist((list) =>
                list.includes(id) ? list : pruneSetlist([...list, id], songs),
              )
            }
            setlist={setlist}
          />
          <BackupPanel
            data={{ songs, setlist, settings }}
            onImport={handleImportBackup}
          />
        </>
      )}

      {tab === "setlist" && (
        <SetlistEditor
          songs={songs}
          setlist={setlist}
          onChange={setSetlist}
          onStart={(songId) => {
            goTo(songId, 0);
            setTab("operador");
          }}
        />
      )}
    </main>
  );
}

function Library({
  songs,
  onChange,
  onAddToSetlist,
  setlist,
}: {
  songs: Song[];
  onChange: (songs: Song[]) => void;
  onAddToSetlist: (id: string) => void;
  setlist: string[];
}) {
  const [search, setSearch] = useState("");
  const [title, setTitle] = useState("");
  const [artist, setArtist] = useState("");
  const [lyrics, setLyrics] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);

  const filtered = songs.filter((song) => {
    const term = search.trim().toLowerCase();
    if (!term) return true;
    return (
      song.title.toLowerCase().includes(term) ||
      (song.artist ?? "").toLowerCase().includes(term) ||
      song.phrases.some((phrase) => phrase.text.toLowerCase().includes(term))
    );
  });

  const create = () => {
    const phrases = parseLyrics(lyrics);
    if (!title.trim() || phrases.length === 0) return;
    const now = new Date().toISOString();
    onChange([
      ...songs,
      {
        id: newId("musica"),
        title: title.trim(),
        artist: artist.trim() || undefined,
        phrases,
        createdAt: now,
        updatedAt: now,
      },
    ]);
    setTitle("");
    setArtist("");
    setLyrics("");
  };

  const updateSong = (song: Song) =>
    onChange(
      songs.map((item) =>
        item.id === song.id
          ? { ...song, updatedAt: new Date().toISOString() }
          : item,
      ),
    );

  return (
    <section className="grid gap-6 lg:grid-cols-2">
      <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
        <h2 className="mb-1 text-lg font-bold">Nova música</h2>
        <p className="mb-4 text-sm text-white/50">
          Cole a letra: cada linha vira uma frase na tela. Use [Verso], [Refrão]
          para marcar as seções.
        </p>
        <div className="space-y-3">
          <input
            className={input}
            placeholder="Título da música"
            maxLength={500}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
          <input
            className={input}
            placeholder="Artista / ministério (opcional)"
            maxLength={500}
            value={artist}
            onChange={(event) => setArtist(event.target.value)}
          />
          <textarea
            className={`${input} min-h-56`}
            placeholder={"[Verso]\nPrimeira frase da letra\nSegunda frase da letra\n[Refrão]\nFrase do refrão"}
            value={lyrics}
            onChange={(event) => setLyrics(event.target.value)}
          />
          <button
            type="button"
            className={btnPrimary}
            onClick={create}
            disabled={!title.trim() || parseLyrics(lyrics).length === 0}
          >
            Salvar música
          </button>
        </div>
      </div>

      <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
        <h2 className="mb-4 text-lg font-bold">Biblioteca ({songs.length})</h2>
        <input
          className={`${input} mb-4`}
          placeholder="Buscar por título ou trecho da letra…"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <ul className="space-y-3">
          {filtered.map((song) => (
            <li key={song.id} className="rounded-xl bg-black/30 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-bold">{song.title}</p>
                  <p className="text-sm text-white/50">
                    {song.artist ? `${song.artist} · ` : ""}
                    {song.phrases.length} frases
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    className={btnSmall}
                    disabled={setlist.includes(song.id)}
                    onClick={() => onAddToSetlist(song.id)}
                  >
                    {setlist.includes(song.id) ? "No setlist" : "+ Setlist"}
                  </button>
                  <button
                    type="button"
                    className={btnSmall}
                    onClick={() =>
                      setEditingId(editingId === song.id ? null : song.id)
                    }
                  >
                    {editingId === song.id ? "Fechar" : "Editar frases"}
                  </button>
                  <button
                    type="button"
                    className={btnSmall}
                    onClick={() => {
                      if (window.confirm(`Excluir "${song.title}"?`)) {
                        onChange(songs.filter((item) => item.id !== song.id));
                      }
                    }}
                  >
                    Excluir
                  </button>
                </div>
              </div>
              {editingId === song.id && (
                <PhraseEditor song={song} onChange={updateSong} />
              )}
            </li>
          ))}
          {filtered.length === 0 && (
            <li className="text-white/50">Nenhuma música encontrada.</li>
          )}
        </ul>
      </div>
    </section>
  );
}

function PhraseEditor({
  song,
  onChange,
}: {
  song: Song;
  onChange: (song: Song) => void;
}) {
  const setPhrases = (phrases: Phrase[]) => onChange({ ...song, phrases });

  return (
    <div className="mt-4 space-y-2">
      {song.phrases.map((phrase, index) => (
        <div key={phrase.id} className="flex items-center gap-2">
          <span className="w-16 shrink-0 text-xs font-bold tracking-wider text-white/40 uppercase">
            {phrase.section ?? ""}
          </span>
          <input
            className="min-w-0 flex-1 rounded-lg border border-white/15 bg-black/40 px-3 py-2 text-white outline-none focus:border-amber-400"
            maxLength={2000}
            value={phrase.text}
            onChange={(event) =>
              setPhrases(
                song.phrases.map((item) =>
                  item.id === phrase.id
                    ? { ...item, text: event.target.value }
                    : item,
                ),
              )
            }
          />
          <button
            type="button"
            className={btnSmall}
            disabled={index === 0}
            onClick={() => setPhrases(moveItem(song.phrases, index, index - 1))}
            aria-label="Mover frase para cima"
          >
            ↑
          </button>
          <button
            type="button"
            className={btnSmall}
            disabled={index === song.phrases.length - 1}
            onClick={() => setPhrases(moveItem(song.phrases, index, index + 1))}
            aria-label="Mover frase para baixo"
          >
            ↓
          </button>
          <button
            type="button"
            className={btnSmall}
            onClick={() =>
              setPhrases(song.phrases.filter((item) => item.id !== phrase.id))
            }
            aria-label="Excluir frase"
          >
            ✕
          </button>
        </div>
      ))}
      <button
        type="button"
        className={btnSmall}
        onClick={() =>
          setPhrases([
            ...song.phrases,
            { id: newId("frase"), text: "Nova frase" },
          ])
        }
      >
        + Adicionar frase
      </button>
    </div>
  );
}

function SetlistEditor({
  songs,
  setlist,
  onChange,
  onStart,
}: {
  songs: Song[];
  setlist: string[];
  onChange: (setlist: string[]) => void;
  onStart: (songId: string) => void;
}) {
  const byId = new Map(songs.map((song) => [song.id, song]));
  // Índices da tela são os da lista podada — reordenar/remover/adicionar
  // opera sobre ela, nunca sobre o array bruto com ids órfãos.
  const pruned = pruneSetlist(setlist, songs);
  const items = pruned
    .map((id) => byId.get(id))
    .filter((song): song is Song => Boolean(song));
  const available = songs.filter((song) => !pruned.includes(song.id));

  return (
    <section className="grid gap-6 lg:grid-cols-2">
      <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
        <h2 className="mb-4 text-lg font-bold">Ordem do culto</h2>
        {items.length === 0 && (
          <p className="text-white/50">
            Setlist vazio. Adicione músicas ao lado — sem setlist, o operador usa
            a biblioteca inteira.
          </p>
        )}
        <ol className="space-y-2">
          {items.map((song, index) => (
            <li
              key={song.id}
              className="flex items-center gap-2 rounded-xl bg-black/30 p-3"
            >
              <span className="w-8 text-center font-extrabold text-amber-400">
                {index + 1}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-bold">{song.title}</span>
                <span className="text-sm text-white/50">
                  {song.phrases.length} frases
                </span>
              </span>
              <button
                type="button"
                className={btnSmall}
                disabled={index === 0}
                onClick={() => onChange(reorderSetlist(setlist, songs, index, index - 1))}
                aria-label="Subir no setlist"
              >
                ↑
              </button>
              <button
                type="button"
                className={btnSmall}
                disabled={index === items.length - 1}
                onClick={() => onChange(reorderSetlist(setlist, songs, index, index + 1))}
                aria-label="Descer no setlist"
              >
                ↓
              </button>
              <button
                type="button"
                className={btnSmall}
                onClick={() => onChange(pruned.filter((id) => id !== song.id))}
              >
                Remover
              </button>
            </li>
          ))}
        </ol>
        {items.length > 0 && (
          <button
            type="button"
            className={`${btnPrimary} mt-4`}
            onClick={() => onStart(items[0].id)}
          >
            Iniciar apresentação
          </button>
        )}
      </div>

      <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
        <h2 className="mb-4 text-lg font-bold">Adicionar da biblioteca</h2>
        <ul className="space-y-2">
          {available.map((song) => (
            <li
              key={song.id}
              className="flex items-center justify-between gap-2 rounded-xl bg-black/30 p-3"
            >
              <span className="font-semibold">{song.title}</span>
              <button
                type="button"
                className={btnSmall}
                onClick={() => onChange([...pruned, song.id])}
              >
                + Adicionar
              </button>
            </li>
          ))}
          {available.length === 0 && (
            <li className="text-white/50">
              Todas as músicas já estão no setlist.
            </li>
          )}
        </ul>
      </div>
    </section>
  );
}

function BackupPanel({
  data,
  onImport,
}: {
  data: BackupData;
  onImport: (data: BackupData) => void;
}) {
  const [feedback, setFeedback] = useState<{
    kind: "ok" | "erro";
    message: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const exportBackup = () => {
    try {
      const blob = new Blob([serializeBackup(data)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = backupFileName();
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setFeedback({
        kind: "ok",
        message: `Backup exportado com ${data.songs.length} música(s). Guarde o arquivo em lugar seguro.`,
      });
    } catch {
      setFeedback({
        kind: "erro",
        message: "Não consegui gerar o arquivo de backup neste navegador.",
      });
    }
  };

  const importBackup = async (file: File) => {
    let text: string;
    try {
      text = await file.text();
    } catch {
      setFeedback({ kind: "erro", message: "Não consegui ler este arquivo." });
      return;
    }
    const parsed = parseBackup(text);
    if (!parsed.ok) {
      setFeedback({ kind: "erro", message: parsed.error });
      return;
    }
    const confirmed = window.confirm(
      `Importar backup com ${parsed.data.songs.length} música(s) e setlist de ${parsed.data.setlist.length} item(ns)?\n\nIsso substitui as músicas, o setlist e as preferências atuais neste navegador.`,
    );
    if (!confirmed) {
      setFeedback({ kind: "ok", message: "Importação cancelada. Nada foi alterado." });
      return;
    }
    onImport(parsed.data);
    setFeedback({
      kind: "ok",
      message: `Backup importado: ${parsed.data.songs.length} música(s) restauradas.`,
    });
  };

  return (
    <section className="mt-6 rounded-2xl border border-white/10 bg-white/5 p-5">
      <h2 className="mb-1 text-lg font-bold">Backup</h2>
      <p className="mb-4 text-sm text-white/50">
        Exporte um arquivo com músicas, setlist e preferências para guardar
        fora do navegador, ou restaure um backup exportado antes. Importar
        substitui os dados atuais — o arquivo é validado antes e você
        confirma a troca.
      </p>
      <div className="flex flex-wrap gap-3">
        <button type="button" className={btn} onClick={exportBackup}>
          Exportar backup
        </button>
        <button
          type="button"
          className={btn}
          onClick={() => fileInputRef.current?.click()}
        >
          Importar backup
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          aria-label="Arquivo de backup do LouvorPro"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void importBackup(file);
          }}
        />
      </div>
      {feedback && (
        <p
          role={feedback.kind === "erro" ? "alert" : "status"}
          className={`mt-3 ${feedback.kind === "erro" ? "text-red-300" : "text-emerald-300"}`}
        >
          {feedback.message}
        </p>
      )}
    </section>
  );
}

function BiblePanel({
  inputRef,
  passage,
  page,
  pageCount,
  projecting,
  history,
  onSearch,
  onProject,
  onBackToSong,
  onShiftVerse,
  onPage,
}: {
  inputRef: React.RefObject<HTMLInputElement | null>;
  passage: BiblePassage | null;
  page: number;
  pageCount: number;
  projecting: boolean;
  history: string[];
  onSearch: (input: string) => Promise<string | null>;
  onProject: () => void;
  onBackToSong: () => void;
  onShiftVerse: (delta: number) => Promise<string | null>;
  onPage: (page: number) => void;
}) {
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const run = async (action: () => Promise<string | null>) => {
    setLoading(true);
    try {
      setError(await action());
    } finally {
      setLoading(false);
    }
  };

  const search = (value: string) => {
    if (!value.trim()) return;
    void run(() => onSearch(value));
  };

  return (
    <div className="mt-4 rounded-2xl border border-white/10 bg-white/5 p-5">
      <h2 className="mb-1 text-lg font-bold">Bíblia na tela</h2>
      <p className="mb-4 text-sm text-white/50">
        Digite a referência como falar: <em>joao 3 16</em>, <em>sl 23</em>,{" "}
        <em>1co 13 4-7</em>. Atalho <strong>B</strong> ou <strong>Ctrl+K</strong>.
        Texto da {BIBLE_VERSION_NAME}.
      </p>
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          search(query);
        }}
      >
        <input
          ref={inputRef}
          className={input}
          placeholder="Ex.: João 3:16"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          aria-label="Referência bíblica"
        />
        <button type="submit" className={btn} disabled={loading || !query.trim()}>
          {loading ? "Buscando…" : "Buscar"}
        </button>
      </form>
      {error && <p className="mt-3 text-red-300">{error}</p>}

      {passage && (
        <div className="mt-4 rounded-xl bg-black/30 p-4">
          <p className="font-bold text-amber-300">
            {passage.label}
            <span className="ml-2 text-sm font-semibold text-white/50">
              {BIBLE_VERSION_NAME}
              {pageCount > 1 ? ` · tela ${page + 1} de ${pageCount}` : ""}
            </span>
          </p>
          <p className="mt-2 leading-relaxed text-white/90">
            {passage.verses.map((verse) => (
              <span key={verse.number}>
                <sup className="mr-1 font-bold text-amber-400">{verse.number}</sup>
                {verse.text}{" "}
              </span>
            ))}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            {projecting ? (
              <button type="button" className={btnPrimary} onClick={onBackToSong}>
                Voltar ao louvor
              </button>
            ) : (
              <button type="button" className={btnPrimary} onClick={onProject}>
                Projetar versículo
              </button>
            )}
            <button
              type="button"
              className={btnSmall}
              disabled={loading}
              onClick={() => void run(() => onShiftVerse(-1))}
            >
              ← Versículo anterior
            </button>
            <button
              type="button"
              className={btnSmall}
              disabled={loading}
              onClick={() => void run(() => onShiftVerse(1))}
            >
              Próximo versículo →
            </button>
            {pageCount > 1 && (
              <>
                <button
                  type="button"
                  className={btnSmall}
                  disabled={page === 0}
                  onClick={() => onPage(page - 1)}
                >
                  Tela anterior
                </button>
                <button
                  type="button"
                  className={btnSmall}
                  disabled={page >= pageCount - 1}
                  onClick={() => onPage(page + 1)}
                >
                  Próxima tela
                </button>
              </>
            )}
          </div>
          {projecting && (
            <p className="mt-3 text-sm text-white/50">
              No telão agora. Espaço/setas navegam as telas e os versículos;
              “Voltar ao louvor” retoma a música de onde parou.
            </p>
          )}
        </div>
      )}

      {history.length > 0 && (
        <div className="mt-4">
          <p className="mb-2 text-sm font-semibold text-white/50">
            Projetados recentemente
          </p>
          <div className="flex flex-wrap gap-2">
            {history.map((label) => (
              <button
                key={label}
                type="button"
                className={btnSmall}
                disabled={loading}
                onClick={() => {
                  setQuery(label);
                  search(label);
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}
      <p className="mt-4 text-xs text-white/35">{BIBLE_CREDIT}</p>
    </div>
  );
}
