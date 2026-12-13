"use client";

/**
 * Raiz de composição do LouvorPro.
 *
 * Aqui só mora a orquestração: estado do culto (hooks/useAppState),
 * Bíblia (hooks/useBible), publicação para a projeção
 * (hooks/useProjectionPublisher), atalhos (hooks/useKeyboardShortcuts)
 * e a troca de abas. A apresentação vive em components/operator,
 * components/library, components/setlist, components/bible e
 * components/Stage; as regras em lib/; os adaptadores de navegador em
 * lib/platform.
 *
 * Fase 4 (painel profissional): a seleção do operador é a PRÉVIA; o
 * telão mostra um snapshot AO VIVO separado (lib/operator.ts decide a
 * resolução). No modo direto (padrão, fluxo do voluntário) a prévia
 * vira ao vivo na hora; no modo prévia, só no "Enviar ao vivo".
 * Emergência/preta/logo/ocultar/congelar/pausar são comandos imediatos
 * nos dois modos; congelado bloqueia troca de conteúdo até descongelar.
 * Modo simplificado e projeção nesta tela operam sempre em direto.
 */

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AccountPanel } from "./AccountPanel";
import { Stage } from "./Stage";
import { BackupPanel } from "@/components/library/BackupPanel";
import { Library } from "@/components/library/Library";
import { OperatorPanel } from "@/components/operator/OperatorPanel";
import { SimpleMode } from "@/components/operator/SimpleMode";
import { SetlistEditor } from "@/components/setlist/SetlistEditor";
import { Logo, LogoSymbol } from "@/components/brand/Logo";
import { Alert, Button, Tabs } from "@/components/ui";
import { useAppState } from "@/hooks/useAppState";
import { useAutoHideControls } from "@/hooks/useAutoHideControls";
import { useBible } from "@/hooks/useBible";
import { useKeyboardShortcuts } from "@/hooks/useKeyboardShortcuts";
import { useLiveProjection } from "@/hooks/useLiveProjection";
import { useProjectionPublisher } from "@/hooks/useProjectionPublisher";
import { BIBLE_CREDIT, BIBLE_VERSION_NAME } from "@/lib/bible";
import type { BackupData } from "@/lib/backup";
import { buildPhraseKey } from "@/lib/phraseKey";
import {
  loadChurchLogo,
  markSeeded,
  removeChurchLogo,
  saveChurchLogo,
} from "@/lib/repository";
import {
  executionPhrases,
  isActiveSong,
  registerSongUse,
} from "@/lib/library";
import { pruneSetlist } from "@/lib/setlist";
import { THEMES } from "@/lib/themes";
import type {
  ProjectionState,
  ShortcutAction,
  Song,
} from "@/lib/types";
import { useBeat } from "@/lib/useBeat";


type Tab = "operador" | "musicas" | "setlist";

export function LouvorApp() {
  const [tab, setTab] = useState<Tab>("operador");
  const [currentSongId, setCurrentSongId] = useState<string | null>(null);
  const [phraseIndex, setPhraseIndex] = useState(0);
  const [churchLogo, setChurchLogo] = useState<string | null>(() =>
    loadChurchLogo(),
  );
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

  // Fase 5: arquivada/lixeira não entra no culto; sem setlist, o plano
  // é a biblioteca ativa inteira.
  const queue = useMemo(() => {
    const active = songs.filter(isActiveSong);
    const byId = new Map(active.map((song) => [song.id, song]));
    const fromSetlist = setlist
      .map((id) => byId.get(id))
      .filter((song): song is Song => Boolean(song));
    return fromSetlist.length > 0 ? fromSetlist : active;
  }, [songs, setlist]);

  const currentSong =
    queue.find((song) => song.id === currentSongId) ?? queue[0] ?? null;
  // Frases na ordem de execução (arranjo V1 R V2 R… quando definido).
  const currentPhrases = useMemo(
    () => (currentSong ? executionPhrases(currentSong) : []),
    [currentSong],
  );
  const safePhraseIndex = currentSong
    ? Math.min(phraseIndex, Math.max(0, currentPhrases.length - 1))
    : 0;
  const currentPhrase = currentPhrases[safePhraseIndex] ?? null;

  const nextPhraseText = useMemo(() => {
    if (!currentSong) return "";
    const nextInSong = currentPhrases[safePhraseIndex + 1];
    if (nextInSong) return nextInSong.text;
    const songPos = queue.findIndex((song) => song.id === currentSong.id);
    const nextSong = queue[songPos + 1];
    return nextSong ? (executionPhrases(nextSong)[0]?.text ?? "") : "";
  }, [currentPhrases, currentSong, queue, safePhraseIndex]);

  // Prévia: o que o operador está preparando. Emergência/comandos de
  // exibição NÃO entram aqui — são do snapshot ao vivo, para o operador
  // continuar preparando o próximo conteúdo com o telão calado.
  const previewState: ProjectionState = useMemo(
    () => ({
      version: 2,
      phrase: currentPhrase?.text ?? "",
      nextPhrase: nextPhraseText,
      songTitle: currentSong?.title ?? "",
      songId: bible.projecting ? undefined : currentSong?.id,
      section: currentPhrase?.section,
      themeIndex: settings.themeIndex,
      wordMs: settings.wordMs,
      emergency: false,
      phraseKey: buildPhraseKey({
        songId: currentSong?.id,
        phraseIndex: safePhraseIndex,
        phraseText: currentPhrase?.text ?? "",
        nextPhraseText,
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
      displayMode: "content",
      // Congelar é do telão: a prévia continua navegável/animada.
      frozen: false,
      // Pausar é comando do telão; o painel aplica na prévia para o
      // operador ver o efeito (ver OperatorPanel).
      animationsPaused: false,
      transition: {
        type: settings.transitionType,
        durationMs: settings.transitionMs,
      },
      churchLogoDataUrl: churchLogo ?? undefined,
    }),
    [
      bible.pages,
      bible.passage,
      bible.projecting,
      bible.page,
      churchLogo,
      currentPhrase,
      currentSong,
      nextPhraseText,
      safePhraseIndex,
      settings,
    ],
  );

  // Modo simplificado e projeção nesta tela são sempre diretos (o
  // voluntário avança e vai ao vivo); o modo salvo volta ao sair deles.
  const effectiveMode =
    settings.simpleMode || inPageProjection
      ? "direct"
      : settings.operatorMode;

  const {
    live,
    commands,
    pendingPreview,
    suppressPulse,
    history,
    runCommand,
    clearLiveCommandsIfDirect,
    sendLive,
    resetLive,
    clearHistory,
  } = useLiveProjection({
    preview: previewState,
    mode: effectiveMode,
    churchLogo,
  });

  const { publishCurrent, handlePulse, stagePulse, beatFlash, connection } =
    useProjectionPublisher(live, suppressPulse);

  // Fase 5: utilização registrada ao projetar — quando uma música
  // entra no telão (conteúdo visível, sem Bíblia/emergência), conta
  // uma vez por entrada. A primeira abertura não conta (o telão nasce
  // no conteúdo atual sem o operador ter projetado nada ainda).
  const countedLiveSongRef = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    const liveSongId =
      live.songId &&
      !live.bible &&
      !live.emergency &&
      (live.displayMode ?? "content") === "content"
        ? live.songId
        : null;
    if (countedLiveSongRef.current === undefined) {
      countedLiveSongRef.current = liveSongId;
      return;
    }
    if (liveSongId === countedLiveSongRef.current) return;
    countedLiveSongRef.current = liveSongId;
    if (!liveSongId) return;
    setSongs((current) =>
      current.map((song) =>
        song.id === liveSongId && isActiveSong(song)
          ? registerSongUse(song)
          : song,
      ),
    );
  }, [live, setSongs]);

  const { micError, micActive, audioLevel } = useBeat({
    mode: settings.pulseMode,
    bpm: settings.bpm,
    sensitivity: settings.sensitivity,
    onPulse: handlePulse,
  });

  const goTo = useCallback(
    (songId: string, index: number) => {
      setCurrentSongId(songId);
      setPhraseIndex(index);
      bible.stopProjecting();
      clearLiveCommandsIfDirect();
    },
    [bible, clearLiveCommandsIfDirect],
  );

  const next = useCallback(() => {
    if (!currentSong) return;
    if (safePhraseIndex + 1 < currentPhrases.length) {
      goTo(currentSong.id, safePhraseIndex + 1);
      return;
    }
    const songPos = queue.findIndex((song) => song.id === currentSong.id);
    const nextSong = queue[songPos + 1];
    if (nextSong) goTo(nextSong.id, 0);
  }, [currentPhrases.length, currentSong, goTo, queue, safePhraseIndex]);

  const prev = useCallback(() => {
    if (!currentSong) return;
    if (safePhraseIndex > 0) {
      goTo(currentSong.id, safePhraseIndex - 1);
      return;
    }
    const songPos = queue.findIndex((song) => song.id === currentSong.id);
    const prevSong = queue[songPos - 1];
    if (prevSong) {
      goTo(prevSong.id, Math.max(0, executionPhrases(prevSong).length - 1));
    }
  }, [currentSong, goTo, queue, safePhraseIndex]);

  const cycleTheme = useCallback(() => {
    setSettings((prevSettings) => ({
      ...prevSettings,
      themeIndex: (prevSettings.themeIndex + 1) % THEMES.length,
    }));
  }, [setSettings]);

  const projectBible = useCallback(() => {
    bible.project();
    clearLiveCommandsIfDirect();
  }, [bible, clearLiveCommandsIfDirect]);

  /** Logo da igreja: guarda só neste navegador; devolve se salvou. */
  const handleLogoChange = useCallback((dataUrl: string | null) => {
    if (dataUrl === null) {
      removeChurchLogo();
      setChurchLogo(null);
      return true;
    }
    const saved = saveChurchLogo(dataUrl);
    setChurchLogo(dataUrl);
    return saved;
  }, []);

  const focusBibleSearch = useCallback(() => {
    setTab("operador");
    window.setTimeout(() => bible.inputRef.current?.focus(), 0);
  }, [bible.inputRef]);

  const handleShortcut = useCallback(
    (action: ShortcutAction) => {
      // Modo simplificado: só avançar/voltar/emergência (o resto nem
      // existe na tela do voluntário).
      if (
        settings.simpleMode &&
        !inPageProjection &&
        action !== "next" &&
        action !== "prev" &&
        action !== "emergency"
      ) {
        return;
      }
      switch (action) {
        case "next":
          clearLiveCommandsIfDirect();
          if (bible.projecting) bible.next();
          else next();
          break;
        case "prev":
          clearLiveCommandsIfDirect();
          if (bible.projecting) bible.prev();
          else prev();
          break;
        case "sendLive":
          if (effectiveMode === "preview") sendLive();
          break;
        case "emergency":
          runCommand("toggleEmergency");
          break;
        case "black":
          runCommand("toggleBlack");
          break;
        case "logo":
          runCommand("toggleLogo");
          break;
        case "hidden":
          runCommand("toggleHidden");
          break;
        case "freeze":
          runCommand("toggleFreeze");
          break;
        case "pauseAnimations":
          runCommand("togglePauseAnimations");
          break;
        case "theme":
          cycleTheme();
          break;
        case "bibleSearch":
          focusBibleSearch();
          break;
      }
    },
    [
      bible,
      clearLiveCommandsIfDirect,
      cycleTheme,
      effectiveMode,
      focusBibleSearch,
      inPageProjection,
      next,
      prev,
      runCommand,
      sendLive,
      settings.simpleMode,
    ],
  );

  useKeyboardShortcuts({
    shortcuts: settings.shortcuts,
    navigationEnabled: tab === "operador" || inPageProjection,
    bibleSearchEnabled: !inPageProjection && !settings.simpleMode,
    onAction: handleShortcut,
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
      !nextSongs.some(
        (song) => song.id === currentSongId && isActiveSong(song),
      )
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
    resetLive();
    bible.stopProjecting();
  };

  if (inPageProjection) {
    return (
      <div
        className={`fixed inset-0 ${controls.visible ? "" : "cursor-none"}`}
        onMouseMove={controls.wake}
        onTouchStart={controls.wake}
      >
        <Stage state={live} pulse={stagePulse} />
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
    <main className="animate-surgir mx-auto min-h-screen w-full max-w-[1500px] px-4 py-6 text-texto">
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

      {tab === "operador" &&
        (settings.simpleMode ? (
          <SimpleMode
            title={
              bible.projecting && bible.passage
                ? bible.passage.label
                : (currentSong?.title ?? "LouvorPro")
            }
            currentText={
              bible.projecting && bible.passage
                ? (bible.pages[bible.page] ?? [])
                    .map((verse) => verse.text)
                    .join(" ")
                : (currentPhrase?.text ?? "Nenhuma música selecionada.")
            }
            nextText={
              bible.projecting && bible.passage
                ? bible.page + 1 < bible.pages.length
                  ? (bible.pages[bible.page + 1] ?? [])
                      .map((verse) => verse.text)
                      .join(" ")
                  : "Próximo versículo"
                : nextPhraseText
            }
            emergency={commands.emergency}
            onPrev={() => handleShortcut("prev")}
            onNext={() => handleShortcut("next")}
            onToggleEmergency={() => runCommand("toggleEmergency")}
            onExit={() =>
              setSettings((current) => ({ ...current, simpleMode: false }))
            }
          />
        ) : (
          <OperatorPanel
            previewState={previewState}
            liveState={live}
            pendingPreview={pendingPreview}
            commands={commands}
            stagePulse={stagePulse}
            beatFlash={beatFlash}
            settings={settings}
            setSettings={setSettings}
            songs={songs}
            queue={queue}
            hasSetlist={setlist.length > 0}
            currentSong={currentSong}
            executionPhrases={currentPhrases}
            safePhraseIndex={safePhraseIndex}
            micActive={micActive}
            micError={micError}
            audioLevel={audioLevel}
            connection={connection}
            online={app.online}
            syncStatus={app.syncStatus}
            history={history}
            churchLogo={churchLogo}
            bible={bible}
            onPrev={() => handleShortcut("prev")}
            onNext={() => handleShortcut("next")}
            onSendLive={sendLive}
            onOpenProjection={openProjection}
            onProjectInPage={projectInPage}
            onCommand={runCommand}
            onGoTo={goTo}
            onProjectBible={projectBible}
            onBackToSong={() => {
              bible.stopProjecting();
              clearLiveCommandsIfDirect();
            }}
            onOpenLibrary={() => setTab("musicas")}
            onOpenSetlist={() => setTab("setlist")}
            onLogoChange={handleLogoChange}
            onClearHistory={clearHistory}
          />
        ))}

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
