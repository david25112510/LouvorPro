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

import Link from "next/link";
import { useCallback, useMemo, useState } from "react";
import { AccountPanel } from "./AccountPanel";
import { Stage } from "./Stage";
import { BackupPanel } from "@/components/library/BackupPanel";
import { Library } from "@/components/library/Library";
import { OperatorPanel } from "@/components/operator/OperatorPanel";
import { SetlistEditor } from "@/components/setlist/SetlistEditor";
import { Logo, LogoSymbol } from "@/components/brand/Logo";
import { Alert, Button, Tabs } from "@/components/ui";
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
          className={`absolute right-4 bottom-4 z-20 rounded-pilula bg-noite/60 px-4 py-2 text-sm font-semibold text-texto backdrop-blur transition-opacity duration-500 ${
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
    <main className="animate-surgir mx-auto min-h-screen w-full max-w-6xl px-4 py-6 text-texto">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <h1>
          <Logo tagline="Projeção de louvor — letra animada e fundo que pulsa com a banda." />
        </h1>
        <Tabs
          label="Seções"
          value={tab}
          onChange={setTab}
          items={[
            { value: "operador", label: "Operador" },
            { value: "musicas", label: "Músicas" },
            { value: "setlist", label: "Setlist do culto" },
          ]}
        />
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
        <Alert
          tone="perigo"
          className="mb-4"
          onDismiss={() => app.setStorageError(null)}
          dismissLabel="Entendi"
        >
          {app.storageError.message}
        </Alert>
      )}
      {popupError && (
        <Alert
          tone="alerta"
          className="mb-4"
          actions={
            <Button
              size="sm"
              onClick={() => {
                setPopupError(null);
                projectInPage();
              }}
            >
              Projetar nesta tela
            </Button>
          }
          onDismiss={() => setPopupError(null)}
        >
          {popupError}
        </Alert>
      )}
      {app.crossTabNotice && (
        <Alert tone="info" className="mb-4 text-sm">
          {app.crossTabNotice}
        </Alert>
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

      <footer className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-linha pt-5 text-sm text-texto-suave">
        <span className="inline-flex items-center gap-2">
          <LogoSymbol className="h-6 w-6" />
          LouvorPro — projeção de louvor para o telão da igreja.
        </span>
        <Link
          href="/design-system"
          className="font-semibold text-texto-secundario underline-offset-4 transition hover:text-dourado-luminoso hover:underline"
        >
          Design system
        </Link>
      </footer>
    </main>
  );
}
