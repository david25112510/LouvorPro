"use client";

/**
 * Raiz de composição do LouvorPro (Fase 2 da evolução — refatoração).
 *
 * Aqui só mora a orquestração: estado do culto (hooks/useAppState),
 * Bíblia (hooks/useBible), publicação para a projeção
 * (hooks/useProjectionPublisher), atalhos (hooks/useKeyboardShortcuts)
 * e a troca de abas. A apresentação vive em components/operator,
 * components/library, components/setlist, components/bible e
 * components/Stage; as regras em lib/; os adaptadores de navegador em
 * lib/platform. Comportamento idêntico ao pré-refatoração.
 */

import { useCallback, useMemo, useState } from "react";
import { AccountPanel } from "./AccountPanel";
import { Stage } from "./Stage";
import { BackupPanel } from "@/components/library/BackupPanel";
import { Library } from "@/components/library/Library";
import { OperatorPanel } from "@/components/operator/OperatorPanel";
import { SetlistEditor } from "@/components/setlist/SetlistEditor";
import { btn, btnPrimary, btnSmall } from "@/components/ui/styles";
import { useAppState } from "@/hooks/useAppState";
import { useAutoHideControls } from "@/hooks/useAutoHideControls";
import { useBible } from "@/hooks/useBible";
import { useKeyboardShortcuts } from "@/hooks/useKeyboardShortcuts";
import { useProjectionPublisher } from "@/hooks/useProjectionPublisher";
import { BIBLE_CREDIT, BIBLE_VERSION_NAME } from "@/lib/bible";
import type { BackupData } from "@/lib/backup";
import { buildPhraseKey } from "@/lib/phraseKey";
import { markSeeded } from "@/lib/repository";
import { pruneSetlist } from "@/lib/setlist";
import { THEMES } from "@/lib/themes";
import type { ProjectionState, Song } from "@/lib/types";
import { useBeat } from "@/lib/useBeat";


type Tab = "operador" | "musicas" | "setlist";

export function LouvorApp() {
  const [tab, setTab] = useState<Tab>("operador");
  const [currentSongId, setCurrentSongId] = useState<string | null>(null);
  const [phraseIndex, setPhraseIndex] = useState(0);
  const [emergency, setEmergency] = useState(false);
  const [inPageProjection, setInPageProjection] = useState(false);
  const [popupError, setPopupError] = useState<string | null>(null);

  const resetCurrent = useCallback(() => {
    setCurrentSongId(null);
    setPhraseIndex(0);
  }, []);

  const app = useAppState(resetCurrent);
  const {
    songs,
    setSongs,
    setlist,
    setSetlist,
    settings,
    setSettings,
  } = app;
  const bible = useBible();
  const controls = useAutoHideControls(inPageProjection);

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
          bible.projecting && bible.passage
            ? `${bible.passage.label}-${bible.page}`
            : undefined,
      }),
      updatedAt: 0,
      bible:
        bible.projecting && bible.passage
          ? {
              label: bible.passage.label,
              version: BIBLE_VERSION_NAME,
              credit: BIBLE_CREDIT,
              pages: bible.pages,
              pageIndex: bible.page,
            }
          : undefined,
    }),
    [
      bible.pages,
      bible.passage,
      bible.projecting,
      bible.page,
      currentPhrase,
      currentSong,
      emergency,
      nextPhraseText,
      safePhraseIndex,
      settings,
    ],
  );

  const { publishCurrent, handlePulse, stagePulse, beatFlash } =
    useProjectionPublisher(projectionState, emergency);

  const { micError, micActive } = useBeat({
    mode: settings.pulseMode,
    bpm: settings.bpm,
    sensitivity: settings.sensitivity,
    onPulse: handlePulse,
  });

  const goTo = useCallback((songId: string, index: number) => {
    setCurrentSongId(songId);
    setPhraseIndex(index);
    setEmergency(false);
  }, []);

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
  }, [setSettings]);

  const projectBible = useCallback(() => {
    bible.project();
    setEmergency(false);
  }, [bible]);

  const focusBibleSearch = useCallback(() => {
    setTab("operador");
    window.setTimeout(() => bible.inputRef.current?.focus(), 0);
  }, [bible.inputRef]);

  useKeyboardShortcuts({
    navigationEnabled: tab === "operador" || inPageProjection,
    bibleSearchEnabled: !inPageProjection,
    onNext: bible.projecting ? bible.next : next,
    onPrev: bible.projecting ? bible.prev : prev,
    onCycleTheme: cycleTheme,
    onToggleEmergency: () => setEmergency((value) => !value),
    onBibleSearch: focusBibleSearch,
  });

  const openProjection = () => {
    publishCurrent();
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

  const projectInPage = () => {
    controls.show();
    setInPageProjection(true);
  };

  /** Biblioteca alterada (criar/editar/excluir): setlist é podado junto. */
  const handleSongsChange = (nextSongs: Song[]) => {
    setSongs(nextSongs);
    setSetlist((list) => pruneSetlist(list, nextSongs));
    if (
      currentSongId &&
      !nextSongs.some((song) => song.id === currentSongId)
    ) {
      resetCurrent();
    }
  };

  /** Backup importado e confirmado: substitui tudo (setlist já podado). */
  const handleImportBackup = (data: BackupData) => {
    markSeeded();
    setSongs(data.songs);
    setSetlist(pruneSetlist(data.setlist, data.songs));
    setSettings(data.settings);
    resetCurrent();
    setEmergency(false);
    bible.stopProjecting();
  };

  if (inPageProjection) {
    return (
      <div
        className={`fixed inset-0 ${controls.visible ? "" : "cursor-none"}`}
        onMouseMove={controls.wake}
        onTouchStart={controls.wake}
      >
        <Stage state={projectionState} pulse={stagePulse} />
        <button
          type="button"
          className={`absolute right-4 bottom-4 z-20 rounded-full bg-black/50 px-4 py-2 text-sm font-semibold text-white/80 backdrop-blur transition-opacity duration-500 ${
            controls.visible ? "opacity-100" : "pointer-events-none opacity-0"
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
        user={app.user}
        cloudConfigured={app.cloudConfigured}
        online={app.online}
        syncStatus={app.syncStatus}
        importOffer={app.importOffer}
        onAuth={app.handleAuth}
        onImportLocal={app.importLocal}
        onDismissImport={app.dismissImport}
      />

      {app.storageError && (
        <div
          role="alert"
          className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-400/40 bg-red-500/15 px-5 py-4 text-red-100"
        >
          <p>{app.storageError.message}</p>
          <button
            type="button"
            className={btnSmall}
            onClick={() => app.setStorageError(null)}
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
                projectInPage();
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
      {app.crossTabNotice && (
        <div
          role="status"
          className="mb-4 rounded-2xl border border-white/15 bg-white/5 px-5 py-3 text-sm text-white/70"
        >
          {app.crossTabNotice}
        </div>
      )}

      {tab === "operador" && (
        <OperatorPanel
          projectionState={projectionState}
          stagePulse={stagePulse}
          beatFlash={beatFlash}
          emergency={emergency}
          settings={settings}
          setSettings={setSettings}
          queue={queue}
          currentSong={currentSong}
          safePhraseIndex={safePhraseIndex}
          micActive={micActive}
          micError={micError}
          bible={bible}
          onPrev={prev}
          onNext={next}
          onOpenProjection={openProjection}
          onProjectInPage={projectInPage}
          onToggleEmergency={() => setEmergency((value) => !value)}
          onGoTo={goTo}
          onProjectBible={projectBible}
        />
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
