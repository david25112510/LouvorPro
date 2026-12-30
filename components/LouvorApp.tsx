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
 *
 * Fase 7 (motor de projeção): quatro saídas com papéis (telão,
 * retorno do palco, transmissão, celular), cada uma em janela própria
 * com configuração salva, posição lembrada e presença acompanhada —
 * saída caída é detectada e reaberta num clique, sem derrubar as
 * outras; projetar nesta tela continua o fallback.
 *
 * Fase 10 (Bíblia profissional): busca por palavra-chave, capítulo
 * navegável, favoritos/histórico/listas, traduções com comparação e
 * importação, leitura responsiva, versículo do dia na tela de logo e
 * atual/próximo no retorno — dados em Settings.bible (D19).
 *
 * Fase 11 (monitor de retorno do palco): a saída palco vira monitor
 * profissional — layouts, mensagens exclusivas do operador (nunca no
 * telão/transmissão/celular) e cronômetro do culto/item por timestamp;
 * configuração em Settings.stageMonitor (D20).
 *
 * Fase 13 (transmissão): a saída da live tem modos próprios
 * (lower-third, tela cheia, versículo, aviso/contagem, espera) que o
 * operador alterna sem afetar telão/retorno; créditos seguem a
 * música ao vivo e a mensagem do palco nunca entra na live (D22).
 *
 * Fase 12 (controle remoto): o celular pareado comanda pelo servidor
 * do app (polling); esta aba, como operador principal, aplica os
 * comandos pelos mesmos caminhos do teclado e publica o estado
 * refletido. Sem servidor/login, o painel declara o limite (D21).
 *
 * Fase 9 (áudio reativo): fonte (metrônomo/microfone/linha) com
 * detector puro, BPM da música como referência e avanço automático
 * opcional por compassos — desligado por padrão e cancelado por
 * qualquer ação manual.
 *
 * Fase 6 (plano do culto): o item atual do culto ativo manda no
 * conteúdo — música com frases/seções/arranjo, versículo, aviso,
 * contagem, relógio, mídia, preta/logo — e avançar atravessa os itens
 * respeitando prévia × ao vivo. Biblioteca/Bíblia avulsas continuam
 * como escape; sem plano, a fila antiga segue intacta.
 */

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AccountPanel } from "./AccountPanel";
import { SyncPanel } from "./SyncPanel";
import { shouldShowNotice } from "@/lib/offline";
import { Stage } from "./Stage";
import { lazyPanel, preloadAllLazyPanels } from "@/components/LazyPanel";
import { OperatorPanel, type OperatorWorkspaceTab } from "@/components/operator/OperatorPanel";
import { SimpleMode } from "@/components/operator/SimpleMode";

import { Logo, LogoSymbol } from "@/components/brand/Logo";
import { Alert, Button, Tabs } from "@/components/ui";
import { useAppState } from "@/hooks/useAppState";
import { useAutoHideControls } from "@/hooks/useAutoHideControls";
import { useBible } from "@/hooks/useBible";
import { useKeyboardShortcuts } from "@/hooks/useKeyboardShortcuts";
import { useLiveProjection } from "@/hooks/useLiveProjection";
import { useProjectionPublisher } from "@/hooks/useProjectionPublisher";
import { useRemoteOperator } from "@/hooks/useRemoteOperator";
import { useFollowOperator } from "@/hooks/useFollowOperator";
import { publicStateFromProjection } from "@/lib/follow-along";
import { transposeChordLine, transposeKey } from "@/lib/chords";
import { buildEventIcs, buildPixPayload } from "@/lib/pix-event";
import { usePerformanceMode } from "@/hooks/usePerformanceMode";
import { liveAnnouncement } from "@/lib/accessibility";
import type { RemoteQueuedCommand } from "@/lib/remote";
import type { StreamImmediate } from "@/lib/stream";
import {
  backupFileName,
  serializeBackup,
  type BackupData,
} from "@/lib/backup";
import {
  backupReminderDecision,
  resolveOperatorSession,
} from "@/lib/recovery";
import { downloadTextFile } from "@/components/library/download";
import {
  closeDesktopOutput,
  GLOBAL_SHORTCUTS_EVENT,
  globalShortcutsEnabled,
  isDesktop,
  openDesktopOutput,
  registerDesktopGlobalShortcuts,
} from "@/lib/platform/desktop";
import { buildPhraseKey } from "@/lib/phraseKey";
import {
  encodeLocalMediaRef,
  mediaKindOf,
  resolvePlanMedia,
  type MediaAsset,
} from "@/lib/media-library";
import {
  createRestorePoint,
  loadBackupReminderState,
  loadChurchLogo,
  loadMediaLibrary,
  saveMediaLibrary,
  loadOperatorSession,
  loadOutputWindowGeometries,
  loadThemeMedia,
  markSeeded,
  recordBackupExportNow,
  removeChurchLogo,
  removeOutputWindowGeometry,
  saveChurchLogo,
  saveOperatorSession,
  snoozeBackupReminderNow,
  isActiveStorageKey,
  STORAGE_KEYS,
  type ThemeMediaMap,
} from "@/lib/repository";
import {
  geometryForScreen,
  OUTPUT_LABELS,
  OUTPUT_ROLES,
  OUTPUT_ROUTES,
  outputNeedsAttention,
  outputWindowName,
  windowFeatures,
  type ScreenInfo,
} from "@/lib/outputs";
import {
  executionPhrases,
  isActiveSong,
  registerSongUse,
  warmSongSearchIndex,
} from "@/lib/library";
import {
  activeService as findActiveService,
  adjacentPlanIndex,
  countdownEndsAt,
  createPlanItem,
  createServicePlan,
  firstAvailablePlanIndex,
  PLAN_ITEM_TYPE_LABELS,
  planItemDurationSec,
  planItemTitle,
  songPlanItem,
  totalDurationSec,
} from "@/lib/service-plan";
import {
  createStageMessage,
  IDLE_SERVICE_TIMER,
  pauseServiceTimer,
  resetServiceTimer,
  startServiceTimer,
  syncTimerItem,
  type StageImmediate,
} from "@/lib/stage-monitor";
import {
  allThemes,
  builtinThemeIndex,
  effectiveWordMs,
  isBuiltinThemeId,
  resolveThemeSelection,
  themeContrast,
} from "@/lib/theme-studio";
import type {
  BibleSettings,
  OutputRole,
  PlanItem,
  PlanProjection,
  ProjectionState,
  FollowProjection,
  RemoteProjection,
  RemoteStateSnapshot,
  ServicePlan,
  ServiceTimerState,
  ShortcutAction,
  Song,
  StageMessage,
} from "@/lib/types";
import {
  beatsPerBarFromTimeSignature,
  projectionAudioFromSettings,
  referenceBpm,
  shouldAutoAdvance,
} from "@/lib/beat-detector";
import { useBeat, type BeatPulse } from "@/lib/useBeat";


type Tab = "operador" | "musicas" | "plano" | "midia" | "conta";

// Fase 18: abas fora do caminho crítico baixam sob demanda (o
// operador abre leve; "Preparar para offline" pré-carrega tudo).
const Library = lazyPanel(
  () => import("@/components/library/Library").then((m) => ({ default: m.Library })),
  "a biblioteca de músicas",
);
const BackupPanel = lazyPanel(
  () => import("@/components/library/BackupPanel").then((m) => ({ default: m.BackupPanel })),
  "o painel de backup",
);
const MediaLibraryPanel = lazyPanel(
  () =>
    import("@/components/media/MediaLibraryPanel").then((m) => ({
      default: m.MediaLibraryPanel,
    })),
  "a biblioteca de mídia",
);
const ServicePlanEditor = lazyPanel(
  () => import("@/components/setlist/ServicePlanEditor").then((m) => ({ default: m.ServicePlanEditor })),
  "o plano do culto",
);

/**
 * Seleção do operador (Fase 6): item do plano, conteúdo avulso da
 * biblioteca/Bíblia, ou automático (primeiro item executável do culto
 * ativo — o voluntário abre e já está no plano).
 */
type PlanSelection = { mode: "plan"; itemId: string } | { mode: "adhoc" } | null;

export function LouvorApp() {
  const [tab, setTab] = useState<Tab>("operador");
  const [operatorWorkspaceTab, setOperatorWorkspaceTab] = useState<OperatorWorkspaceTab>("conteudo");
  const [bibleFocusRequest, setBibleFocusRequest] = useState(0);
  const handledBibleFocus = useRef(0);
  const [currentSongId, setCurrentSongId] = useState<string | null>(null);
  const [phraseIndex, setPhraseIndex] = useState(0);
  const [planSelection, setPlanSelection] = useState<PlanSelection>(null);
  const [countdown, setCountdown] = useState<{
    itemId: string;
    endsAt: number;
  } | null>(null);
  const [planBibleError, setPlanBibleError] = useState<string | null>(null);
  const [churchLogo, setChurchLogo] = useState<string | null>(() =>
    loadChurchLogo(),
  );
  const [inPageProjection, setInPageProjection] = useState(false);
  // Fase 8: mídia local dos temas (só neste navegador). O estúdio
  // avisa ao guardar/remover; outra aba avisa pelo evento storage.
  const [themeMedia, setThemeMedia] = useState<ThemeMediaMap>(() =>
    loadThemeMedia(),
  );
  const reloadThemeMedia = useCallback(() => {
    setThemeMedia(loadThemeMedia());
  }, []);
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (isActiveStorageKey(event.key, STORAGE_KEYS.themeMedia)) reloadThemeMedia();
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [reloadThemeMedia]);
  // D33: biblioteca de mídia local (imagens do plano), isolada por
  // conta/igreja no IndexedDB. Recarrega ao trocar de conta e quando
  // outra aba altera (aviso no armazenamento); nunca mescla contextos.
  const [mediaAssets, setMediaAssets] = useState<MediaAsset[]>([]);
  const [mediaLoaded, setMediaLoaded] = useState(false);
  const reloadMediaLibrary = useCallback(async () => {
    const assets = await loadMediaLibrary();
    setMediaAssets(assets);
    setMediaLoaded(true);
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- biblioteca local (IndexedDB) carrega na abertura
    void reloadMediaLibrary();
  }, [reloadMediaLibrary]);
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (isActiveStorageKey(event.key, STORAGE_KEYS.mediaLibraryPing)) {
        void reloadMediaLibrary();
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [reloadMediaLibrary]);
  const handleMediaChange = useCallback(
    async (next: MediaAsset[]): Promise<string | null> => {
      const result = await saveMediaLibrary(next);
      if (!result.ok) return result.error;
      setMediaAssets(next);
      setMediaLoaded(true);
      return null;
    },
    [],
  );
  const [popupError, setPopupError] = useState<string | null>(null);
  // Fase 11: aviso exclusivo do palco e cronômetro do culto. São do
  // momento (não preferência): viajam no estado v8 por timestamp e a
  // mensagem só é renderizada na saída palco.
  const [stageMessage, setStageMessage] = useState<StageMessage | null>(
    null,
  );
  const [serviceTimer, setServiceTimer] =
    useState<ServiceTimerState>(IDLE_SERVICE_TIMER);
  // Fase 13: contagem da live (instante final). É do momento, não
  // preferência: viaja no estado v10 por timestamp e a janela da
  // transmissão conta sozinha, mesmo reconectando no meio.
  const [streamCountdownEndsAt, setStreamCountdownEndsAt] = useState<
    number | null
  >(null);

  const cancelAutoAdvanceRef = useRef<() => void>(() => undefined);
  const resetCurrent = useCallback(() => {
    cancelAutoAdvanceRef.current();
    setCurrentSongId(null);
    setPhraseIndex(0);
    setPlanSelection(null);
    setCountdown(null);
  }, []);

  const app = useAppState(resetCurrent);
  const {
    songs,
    setSongs,
    setlist,
    services,
    setServices,
    activeServiceId,
    setActiveServiceId,
    settings,
    setSettings,
  } = app;
  // D33: trocou de conta (namespace novo) → biblioteca é a daquela
  // conta, recarregada do zero; a anterior fica isolada no namespace dela.
  const mediaUserId = app.user?.id ?? null;
  const mediaContextRef = useRef<string | null>(null);
  useEffect(() => {
    const contextKey = mediaUserId ?? "local";
    if (mediaContextRef.current === null) {
      mediaContextRef.current = contextKey;
      return;
    }
    if (mediaContextRef.current !== contextKey) {
      mediaContextRef.current = contextKey;
      setMediaLoaded(false);
      setMediaAssets([]);
      void reloadMediaLibrary();
    }
  }, [mediaUserId, reloadMediaLibrary]);
  const bible = useBible(
    settings.bible,
    useCallback(
      (update: (current: BibleSettings) => BibleSettings) =>
        setSettings((current) => ({ ...current, bible: update(current.bible) })),
      [setSettings],
    ),
  );
  const [biblePlanNotice, setBiblePlanNotice] = useState<string | null>(null);
  // Fase 19: lembrete de backup (metadado local) e aviso de sessão
  // do operador recuperada após fechamento inesperado.
  const [backupReminderState, setBackupReminderState] = useState(
    loadBackupReminderState,
  );
  const [sessionRecovered, setSessionRecovered] = useState(false);
  const [mountedAtMs] = useState(() => Date.now());
  const sessionReadyRef = useRef(false);
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (isActiveStorageKey(event.key, STORAGE_KEYS.backupMeta)) {
        setBackupReminderState(loadBackupReminderState());
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);
  // Fase 18: desempenho deste computador (auto/manual, só local).
  const performance = usePerformanceMode();
  const controls = useAutoHideControls(inPageProjection);

  // Fase 5: arquivada/lixeira não entra no culto; sem plano, a fila é
  // a biblioteca ativa inteira (fluxo avulso do voluntário).
  const queue = useMemo(() => {
    const active = songs.filter(isActiveSong);
    const byId = new Map(active.map((song) => [song.id, song]));
    const fromSetlist = setlist
      .map((id) => byId.get(id))
      .filter((song): song is Song => Boolean(song));
    return fromSetlist.length > 0 ? fromSetlist : active;
  }, [songs, setlist]);

  // Fase 18: pré-aquece o índice de busca em tempo ocioso, em
  // fatias — a primeira busca não trava o campo com biblioteca grande.
  useEffect(() => {
    let cancelled = false;
    let index = 0;
    let idleId: number | null = null;
    let timerId: number | null = null;
    const step = () => {
      if (cancelled) return;
      index = warmSongSearchIndex(songs, index, 200);
      if (index < songs.length) schedule();
    };
    const schedule = () => {
      const idleWindow = window as Window & {
        requestIdleCallback?: (
          callback: () => void,
          options?: { timeout: number },
        ) => number;
      };
      if (idleWindow.requestIdleCallback) {
        idleId = idleWindow.requestIdleCallback(step, { timeout: 2000 });
      } else {
        timerId = window.setTimeout(step, 50);
      }
    };
    schedule();
    return () => {
      cancelled = true;
      if (idleId !== null) {
        const idleWindow = window as Window & {
          cancelIdleCallback?: (id: number) => void;
        };
        idleWindow.cancelIdleCallback?.(idleId);
      }
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [songs]);

  // Fase 6: culto ativo e item atual do plano. Seleção automática =
  // primeiro item executável; item removido/indisponível cai para ele.
  const planService: ServicePlan | null = findActiveService(
    services,
    activeServiceId,
  );
  const planItems = useMemo(() => planService?.items ?? [], [planService]);
  const currentPlanIndex = (() => {
    if (planSelection?.mode === "adhoc" || planItems.length === 0) return -1;
    if (planSelection?.mode === "plan") {
      const index = planItems.findIndex(
        (item) => item.id === planSelection.itemId,
      );
      if (index >= 0) return index;
    }
    return firstAvailablePlanIndex(planItems, songs) ?? -1;
  })();
  const currentPlanItem: PlanItem | null =
    currentPlanIndex >= 0 ? planItems[currentPlanIndex] : null;
  const nextPlanIndex =
    currentPlanIndex >= 0
      ? adjacentPlanIndex(planItems, currentPlanIndex, 1, songs)
      : null;
  const nextPlanItem: PlanItem | null =
    nextPlanIndex !== null ? planItems[nextPlanIndex] : null;

  const currentSong = currentPlanItem
    ? currentPlanItem.type === "song"
      ? (songs.find(
          (song) => song.id === currentPlanItem.songId && isActiveSong(song),
        ) ?? null)
      : null
    : (queue.find((song) => song.id === currentSongId) ?? queue[0] ?? null);
  // Frases na ordem de execução (arranjo V1 R V2 R… quando definido).
  const currentPhrases = useMemo(
    () => (currentSong ? executionPhrases(currentSong) : []),
    [currentSong],
  );
  const safePhraseIndex = currentSong
    ? Math.min(phraseIndex, Math.max(0, currentPhrases.length - 1))
    : 0;
  const currentPhrase = currentPhrases[safePhraseIndex] ?? null;

  // Fase 19: recuperação após fechamento inesperado. Na abertura,
  // se a sessão guardada é recente (<12h) e o culto/item/música
  // ainda existem, volta ao mesmo item/frase e avisa com saída para
  // o início. Depois disso, cada mudança de item/frase regrava a
  // sessão local (debounce curto; nunca sai deste navegador).
  useEffect(() => {
    if (sessionReadyRef.current) return;
    sessionReadyRef.current = true;
    const resolved = resolveOperatorSession(
      loadOperatorSession(),
      { songs, services },
      Date.now(),
    );
    if (!resolved) return;
    // Sistema externo (sessão guardada no navegador) sincronizando
    // para o estado na abertura — uma vez só, com aviso e saída.
    /* eslint-disable react-hooks/set-state-in-effect -- restauração da sessão interrompida */
    if (resolved.activeServiceId) {
      setActiveServiceId(resolved.activeServiceId);
    }
    if (resolved.planItemId) {
      setPlanSelection({ mode: "plan", itemId: resolved.planItemId });
    } else if (resolved.currentSongId) {
      setPlanSelection({ mode: "adhoc" });
    }
    if (resolved.currentSongId) setCurrentSongId(resolved.currentSongId);
    setPhraseIndex(resolved.phraseIndex);
    setSessionRecovered(true);
    /* eslint-enable react-hooks/set-state-in-effect */
    // Só na abertura: songs/services iniciais são a referência certa.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const sessionPlanItemId = currentPlanItem?.id ?? null;
  const sessionSongId = currentSong?.id ?? null;
  useEffect(() => {
    if (!sessionReadyRef.current) return;
    const timer = window.setTimeout(() => {
      saveOperatorSession({
        version: 1,
        savedAt: Date.now(),
        activeServiceId,
        planItemId: sessionPlanItemId,
        currentSongId: sessionSongId,
        phraseIndex: safePhraseIndex,
      });
    }, 400);
    return () => window.clearTimeout(timer);
  }, [activeServiceId, safePhraseIndex, sessionPlanItemId, sessionSongId]);

  const nextPhraseText = useMemo(() => {
    if (currentSong) {
      const nextInSong = currentPhrases[safePhraseIndex + 1];
      if (nextInSong) return nextInSong.text;
    }
    if (nextPlanItem) return planItemTitle(nextPlanItem, songs);
    if (!currentSong) return "";
    const songPos = queue.findIndex((song) => song.id === currentSong.id);
    const nextSong = queue[songPos + 1];
    return nextSong ? (executionPhrases(nextSong)[0]?.text ?? "") : "";
  }, [currentPhrases, currentSong, nextPlanItem, queue, safePhraseIndex, songs]);

  // Contagem regressiva do plano: começa ao selecionar o item (no modo
  // direto, é o momento em que entra no telão; botão reinicia). O
  // relógio é sistema externo: o efeito carimba o instante final.
  useEffect(() => {
    if (
      currentPlanItem?.type === "countdown" &&
      countdown?.itemId !== currentPlanItem.id
    ) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- carimbo do relógio ao entrar no item
      setCountdown({
        itemId: currentPlanItem.id,
        endsAt: countdownEndsAt(
          Date.now(),
          currentPlanItem.countdownSec ?? 300,
        ),
      });
    }
  }, [countdown?.itemId, currentPlanItem]);

  // Versículo do plano sem texto próprio: busca na Bíblia embutida e
  // projeta. Com texto informado, a prévia monta o versículo direto.
  const bibleProjectReference = useRef(bible.projectReference);
  useEffect(() => { bibleProjectReference.current = bible.projectReference; }, [bible.projectReference]);
  useEffect(() => {
    if (
      currentPlanItem?.type !== "bible" ||
      currentPlanItem.body ||
      !currentPlanItem.bibleReference
    ) {
      return;
    }
    let cancelled = false;
    void bibleProjectReference.current(currentPlanItem.bibleReference).then((error) => {
      if (cancelled) return;
      if (error) {
        setPlanBibleError(
          `Versículo do plano: ${error} Confira a referência no editor do plano ou informe o texto do versículo.`,
        );
      } else {
        setPlanBibleError(null);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [currentPlanItem]);

  // Prévia: o que o operador está preparando. Emergência/comandos de
  // exibição NÃO entram aqui — são do snapshot ao vivo, para o operador
  // continuar preparando o próximo conteúdo com o telão calado.
  // Fase 6: item do plano manda no conteúdo (música, versículo, aviso,
  // contagem, relógio, mídia, preta/logo) com tema/transição próprios
  // quando informados; frase/título clássicos viajam como reserva para
  // projeção antiga.
  const previewState: ProjectionState = useMemo(() => {
    const item = currentPlanItem;
    const manualBible =
      item?.type === "bible" && item.body
        ? {
            label: item.bibleReference || item.title,
            version: "Texto informado no plano",
            credit: "",
            pages: [[{ number: 0, text: item.body }]],
            pageIndex: 0,
          }
        : undefined;
    const fetchedBible =
      bible.projecting && bible.projectedPassage
        ? {
            label: bible.projectedPassage.label,
            version: bible.projectedPassage.translationName,
            credit: bible.projectedPassage.translationCredit,
            pages: bible.projectedPages,
            pageIndex: bible.projectedPage,
            // Fase 10: tradução, leitura responsiva e atual/próximo
            // para o retorno do palco/celular.
            translationId: bible.projectedPassage.translationId,
            responsive: bible.projectedMode === "responsiva",
            nextLabel: bible.projectedNextPreview?.label,
            nextText: bible.projectedNextPreview?.text,
          }
        : undefined;
    const bibleProjection = manualBible ?? fetchedBible;
    // D33 (+ movimento): mídia da biblioteca local resolvida NESTE
    // computador — o arquivo entra só neste estado (prévia/ao vivo
    // entre operador e saídas do mesmo navegador); ausente/removida
    // vira mediaMissing. Vale p/ item de imagem e de vídeo.
    const planMedia =
      item?.type === "image" || item?.type === "video"
        ? resolvePlanMedia({
            mediaRef: item.mediaRef,
            assets: mediaAssets,
            libraryLoaded: mediaLoaded,
          })
        : null;
    const planProjection: PlanProjection | undefined =
      item &&
      (item.type === "text" ||
        item.type === "custom" ||
        item.type === "countdown" ||
        item.type === "clock" ||
        item.type === "image" ||
        item.type === "video" ||
        item.type === "audio" ||
        item.type === "offering" ||
        item.type === "event")
        ? {
            itemId: item.id,
            kind: item.type,
            title: item.title,
            body: item.body,
            mediaRef: item.mediaRef,
            mediaDataUrl:
              planMedia?.status === "local-ok" ? planMedia.src : undefined,
            mediaName:
              planMedia && "name" in planMedia ? planMedia.name : undefined,
            mediaFit: planMedia && "fit" in planMedia ? planMedia.fit : undefined,
            mediaBackground:
              planMedia && "background" in planMedia
                ? planMedia.background
                : undefined,
            mediaMissing: planMedia?.status === "local-missing" || undefined,
            mediaKind:
              planMedia?.status === "local-ok" ? planMedia.kind : undefined,
            mediaLoop:
              planMedia && "loop" in planMedia ? planMedia.loop : undefined,
            mediaSound:
              planMedia && "sound" in planMedia ? planMedia.sound : undefined,
            mediaPosterDataUrl:
              planMedia?.status === "local-ok"
                ? planMedia.posterDataUrl
                : undefined,
            mediaDurationSec:
              planMedia?.status === "local-ok"
                ? planMedia.durationSec
                : undefined,
            mediaWidth:
              planMedia?.status === "local-ok" ? planMedia.width : undefined,
            mediaHeight:
              planMedia?.status === "local-ok" ? planMedia.height : undefined,
            mediaSize:
              planMedia?.status === "local-ok" ? planMedia.size : undefined,
            countdownSec: item.countdownSec,
            countdownEndsAt:
              item.type === "countdown" && countdown?.itemId === item.id
                ? countdown.endsAt
                : undefined,
            // D39: QR de oferta/evento montado 100% localmente; sem
            // chave/data, payload ausente e o telão mostra o estado
            // digno. Erro de validação nunca derruba o culto.
            ...(() => {
              if (item.type === "offering") {
                const key = item.pixKey ?? settings.church?.pixKey;
                if (!key) return {};
                try {
                  return {
                    qrPayload: buildPixPayload({
                      key,
                      name: item.pixName ?? settings.church?.pixName ?? "Igreja",
                      city: item.pixCity ?? settings.church?.pixCity ?? "Brasil",
                      amountCents: item.pixAmountCents,
                      description: item.title,
                    }),
                    pixKeyLabel: key,
                    pixAmountCents: item.pixAmountCents,
                    goalCents: item.goalCents,
                    goalRaisedCents: item.goalRaisedCents,
                  };
                } catch {
                  return { pixKeyLabel: key };
                }
              }
              if (item.type === "event" && item.eventStartsAt) {
                try {
                  return {
                    qrPayload: buildEventIcs({
                      title: item.title,
                      startsAt: item.eventStartsAt,
                      endsAt: item.eventEndsAt,
                      location: item.eventLocation,
                      description: item.body,
                      url: item.eventUrl,
                    }),
                    eventWhenLabel: new Date(
                      item.eventStartsAt,
                    ).toLocaleString("pt-BR", {
                      weekday: "short",
                      day: "2-digit",
                      month: "2-digit",
                      hour: "2-digit",
                      minute: "2-digit",
                    }),
                    eventLocation: item.eventLocation,
                  };
                } catch {
                  return { eventLocation: item.eventLocation };
                }
              }
              return {};
            })(),
          }
        : undefined;
    const itemTitle = item ? planItemTitle(item, songs) : "";
    // Fase 8: tema resolvido pela prioridade item > música > culto >
    // padrão global (D17). Bíblia/avulso não herda tema da música;
    // fora do plano, o tema do culto não entra. A mídia local deste
    // navegador é injetada só no estado ao vivo.
    const songForTheme =
      bibleProjection || (item && item.type !== "song") ? null : currentSong;
    const selection = resolveThemeSelection({
      itemThemeId: item?.themeId,
      itemThemeIndex: item?.themeIndex,
      songThemeId: songForTheme?.themeId,
      serviceThemeId: item ? planService?.themeId : undefined,
      defaultThemeId: settings.defaultThemeId,
      legacyThemeIndex: settings.themeIndex,
      customThemes: settings.customThemes,
    });
    const themeKind = selection.theme.background.kind;
    const localMedia =
      (themeKind === "image" || themeKind === "video") &&
      !selection.theme.background.mediaRef
        ? themeMedia[selection.theme.id]
        : undefined;
    const resolvedTheme = localMedia
      ? {
          ...selection.theme,
          background: {
            ...selection.theme.background,
            mediaDataUrl: localMedia,
          },
        }
      : selection.theme;
    // Fase 11: contexto do retorno do palco segue o conteúdo (prévia
    // × ao vivo decide); layout/mensagem/cronômetro entram depois,
    // imediatos, na resolução ao vivo.
    const nextQueueSong = (() => {
      if (!currentSong || item) return null;
      const pos = queue.findIndex((song) => song.id === currentSong.id);
      return queue[pos + 1] ?? null;
    })();
    return {
      version: 15,
      performance: performance.resolved.tier,
      phrase:
        currentPhrase?.text ??
        (item?.type === "bible"
          ? (item.body ?? item.bibleReference ?? itemTitle)
          : item
            ? (item.body ?? itemTitle)
            : ""),
      nextPhrase: nextPhraseText,
      songTitle: currentSong?.title ?? itemTitle,
      songId:
        bibleProjection || (item && item.type !== "song")
          ? undefined
          : currentSong?.id,
      section: currentPhrase?.section,
      themeIndex: selection.themeIndex,
      themeId: resolvedTheme.id,
      theme: resolvedTheme,
      wordMs: effectiveWordMs(settings.wordMs, resolvedTheme),
      emergency: false,
      phraseKey: buildPhraseKey({
        songId: currentSong?.id ?? item?.id,
        phraseIndex: safePhraseIndex,
        phraseText: currentPhrase?.text ?? itemTitle,
        nextPhraseText,
        bibleKey: bibleProjection
          ? `${bibleProjection.label}-${bibleProjection.pageIndex}`
          : undefined,
      }),
      updatedAt: 0,
      bible: bibleProjection,
      displayMode:
        item?.type === "black"
          ? "black"
          : item?.type === "logo"
            ? "logo"
            : "content",
      // Congelar é do telão: a prévia continua navegável/animada.
      frozen: false,
      // Pausar é comando do telão; o painel aplica na prévia para o
      // operador ver o efeito (ver OperatorPanel).
      animationsPaused: false,
      // Transição: item > tema > operador.
      transition: item?.transition ??
        resolvedTheme.transition ?? {
          type: settings.transitionType,
          durationMs: settings.transitionMs,
        },
      churchLogoDataUrl: churchLogo ?? undefined,
      planItemId: item?.id,
      planItem: planProjection,
      outputs: settings.outputs,
      audio: projectionAudioFromSettings(settings.audio),
      // Fase 10: versículo do dia na tela de espera/logo.
      verseOfDay: bible.verseOfDay ?? undefined,
      // Fase 13: transmissão — configuração salva + créditos da música
      // da prévia (seguem o conteúdo; modo/contagem imediatos entram
      // na resolução ao vivo). Só o cadastrado, nada inventado.
      stream: {
        settings: settings.stream,
        credits:
          bibleProjection || (item && item.type !== "song") || !currentSong
            ? undefined
            : {
                title: currentSong.title,
                artist: currentSong.artist,
                composers: currentSong.composers,
                ccli: currentSong.ccli,
                copyright: currentSong.copyright,
              },
      },
      stage: {
        layout: settings.stageMonitor.layout,
        showClock: settings.stageMonitor.showClock,
        showTimer: settings.stageMonitor.showTimer,
        showNextItem: settings.stageMonitor.showNextItem,
        showKeyBpm: settings.stageMonitor.showKeyBpm,
        showSection: settings.stageMonitor.showSection,
        overtimeAlert: settings.stageMonitor.overtimeAlert,
        nextSection: currentPhrases[safePhraseIndex + 1]?.section,
        currentItemTitle: itemTitle || currentSong?.title,
        nextItemTitle: nextPlanItem
          ? planItemTitle(nextPlanItem, songs)
          : nextQueueSong?.title,
        nextItemKind: nextPlanItem
          ? PLAN_ITEM_TYPE_LABELS[nextPlanItem.type]
          : nextQueueSong
            ? "Música"
            : undefined,
        musicalKey: bibleProjection ? undefined : currentSong?.musicalKey,
        bpm: bibleProjection ? undefined : currentSong?.bpm,
        bibleReference:
          bibleProjection?.label ?? item?.bibleReference ?? undefined,
        bibleNextReference:
          bible.projectedNextPreview?.label ?? nextPlanItem?.bibleReference,
        countdownEndsAt: planProjection?.countdownEndsAt,
        estimatedItemSec: item
          ? planItemDurationSec(item, songs) || undefined
          : currentSong?.durationSec,
        estimatedTotalSec: planService
          ? totalDurationSec(planService, songs) || undefined
          : undefined,
        // D37: cifra só no bloco do palco (retorno), já transposta
        // para exibição; telão/transmissão nunca renderizam.
        chordLine:
          !bibleProjection &&
          (settings.stageMonitor.showChords ?? true) &&
          currentPhrase?.chords
            ? transposeChordLine(
                currentPhrase.chords,
                settings.stageMonitor.chordTranspose ?? 0,
              )
            : undefined,
        nextChordLine:
          !bibleProjection &&
          (settings.stageMonitor.showChords ?? true) &&
          currentPhrases[safePhraseIndex + 1]?.chords
            ? transposeChordLine(
                currentPhrases[safePhraseIndex + 1].chords as string,
                settings.stageMonitor.chordTranspose ?? 0,
              )
            : undefined,
        displayKey: bibleProjection
          ? undefined
          : transposeKey(
              currentSong?.musicalKey,
              settings.stageMonitor.chordTranspose ?? 0,
            ),
      },
    };
  }, [
    bible.projectedNextPreview,
    bible.projectedPages,
    bible.projectedPassage,
    bible.projecting,
    bible.projectedPage,
    bible.projectedMode,
    bible.verseOfDay,
    churchLogo,
    countdown,
    currentPhrase,
    currentPhrases,
    currentPlanItem,
    currentSong,
    nextPhraseText,
    nextPlanItem,
    planService,
    queue,
    safePhraseIndex,
    settings,
    songs,
    themeMedia,
    mediaAssets,
    mediaLoaded,
    performance.resolved.tier,
  ]);

  // Modo simplificado e projeção nesta tela são sempre diretos (o
  // voluntário avança e vai ao vivo); o modo salvo volta ao sair deles.
  const effectiveMode =
    settings.simpleMode || inPageProjection
      ? "direct"
      : settings.operatorMode;
  const projectionAudio = useMemo(
    () => projectionAudioFromSettings(settings.audio),
    [settings.audio],
  );
  // Fase 11: parte imediata do retorno (configuração salva, aviso e
  // cronômetro) — vale na hora, mesmo em modo prévia/congelado.
  const stageImmediate: StageImmediate = useMemo(
    () => ({
      settings: settings.stageMonitor,
      message: stageMessage ?? undefined,
      timer: serviceTimer,
    }),
    [settings.stageMonitor, stageMessage, serviceTimer],
  );

  // Fase 13: parte imediata da transmissão (modo/configuração salvos
  // e contagem da live) — alternar a live vale na hora, mesmo em modo
  // prévia/congelado, sem tocar telão nem retorno.
  const streamImmediate: StreamImmediate = useMemo(
    () => ({
      settings: settings.stream,
      countdownEndsAt: streamCountdownEndsAt ?? undefined,
    }),
    [settings.stream, streamCountdownEndsAt],
  );

  // Fase 12: resumo do remoto (dispositivos/último comando) entra no
  // estado v9 como status imediato; o hook do remoto, mais abaixo,
  // atualiza este espelho quando os dispositivos mudam.
  const [remoteProjection, setRemoteProjection] = useState<RemoteProjection>({
    connectedDevices: 0,
    pendingDevices: 0,
  });

  // D31: endereço/código do QR entre músicas entra no estado v12
  // como status imediato; o hook da letra no celular, mais abaixo,
  // atualiza este espelho quando a sala muda.
  const [followProjection, setFollowProjection] = useState<
    FollowProjection | undefined
  >(undefined);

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
    outputs: settings.outputs,
    audio: projectionAudio,
    stage: stageImmediate,
    remote: remoteProjection,
    stream: streamImmediate,
    performance: performance.resolved.tier,
    followAlong: followProjection,
  });

  // Fase 11: aviso do palco expira sozinho também no operador (a
  // janela do palco esconde pelo timestamp mesmo sem este aviso).
  useEffect(() => {
    if (!stageMessage) return;
    const remaining = Math.max(0, stageMessage.expiresAt - Date.now());
    const timer = window.setTimeout(() => setStageMessage(null), remaining);
    return () => window.clearTimeout(timer);
  }, [stageMessage]);

  // Fase 11: cronômetro do item acompanha o item AO VIVO (não a
  // prévia): trocou o item no telão, o tempo do item recomeça.
  // Ajuste durante a renderização (mesmo padrão do useLiveProjection).
  const livePlanItemId = live.planItemId;
  const [timerItemId, setTimerItemId] = useState<string | undefined>(
    undefined,
  );
  if (timerItemId !== livePlanItemId) {
    setTimerItemId(livePlanItemId);
    setServiceTimer((current) =>
      syncTimerItem(current, livePlanItemId, Date.now()),
    );
  }

  const sendStageMessage = useCallback(
    (text: string) => {
      const message = createStageMessage(
        text,
        Date.now(),
        settings.stageMonitor.messageDurationSec,
      );
      if (message) setStageMessage(message);
    },
    [settings.stageMonitor.messageDurationSec],
  );
  const clearStageMessage = useCallback(() => setStageMessage(null), []);
  const handleTimerCommand = useCallback(
    (command: "start" | "pause" | "reset") => {
      setServiceTimer((current) => {
        const now = Date.now();
        if (command === "start") {
          return startServiceTimer(current, now, livePlanItemId);
        }
        if (command === "pause") return pauseServiceTimer(current, now);
        return resetServiceTimer(livePlanItemId);
      });
    },
    [livePlanItemId],
  );

  const {
    publishCurrent,
    handlePulse,
    stagePulse,
    beatFlash,
    connection,
    outputConnections,
    markOutputClosed,
  } = useProjectionPublisher(live, suppressPulse);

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

  // Fase 9: BPM/compasso da música atual como referência musical.
  const bpmReference = referenceBpm({
    songBpm: currentSong?.bpm,
    manualBpm: settings.bpm,
    useSongBpm: settings.audio.useSongBpm,
  });
  const effectiveBeatsPerBar = beatsPerBarFromTimeSignature(
    currentSong?.timeSignature,
    settings.audio.beatsPerBar,
  );
  const beatsFromSong = Boolean(
    currentSong?.timeSignature &&
      effectiveBeatsPerBar !== settings.audio.beatsPerBar,
  );
  // Avanço automático: compassos fechados nesta frase. Qualquer ação
  // manual cancela (desliga a opção) — o operador manda sempre.
  const [autoBarsElapsed, setAutoBarsElapsed] = useState(0);
  const autoBarsRef = useRef(0);
  const autoSeenFirstAccentRef = useRef(false);
  // A sessão sempre começa manual, mesmo com uma preferência antiga
  // autoAdvanceEnabled=true no backup/nuvem. Só o operador pode armar.
  const [autoAdvanceEnabled, setAutoAdvanceEnabled] = useState(false);
  const autoAdvanceEnabledRef = useRef(false);
  const changeAutoAdvance = useCallback((enabled: boolean) => {
    autoAdvanceEnabledRef.current = enabled;
    setAutoAdvanceEnabled(enabled);
    autoBarsRef.current = 0;
    autoSeenFirstAccentRef.current = false;
    setAutoBarsElapsed(0);
  }, []);
  const cancelAutoAdvance = useCallback(() => changeAutoAdvance(false), [changeAutoAdvance]);
  useEffect(() => { cancelAutoAdvanceRef.current = cancelAutoAdvance; }, [cancelAutoAdvance]);
  // Trocar de frase recomeça a contagem de compassos.
  const phraseKeyForAuto = previewState.phraseKey;
  useEffect(() => {
    autoBarsRef.current = 0;
    autoSeenFirstAccentRef.current = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- zera o progresso ao trocar de frase
    setAutoBarsElapsed(0);
  }, [phraseKeyForAuto]);

  const beatHandlerRef = useRef<(beat: BeatPulse) => void>(() => undefined);
  const beat = useBeat({
    mode: settings.pulseMode,
    bpm: bpmReference.bpm,
    sensitivity: settings.sensitivity,
    audio: settings.audio,
    beatsPerBar: effectiveBeatsPerBar,
    onPulse: useCallback((pulse: BeatPulse) => {
      beatHandlerRef.current(pulse);
    }, []),
  });

  /** Conteúdo avulso da biblioteca (fora do plano). */
  const goTo = useCallback(
    (songId: string, index: number) => {
      cancelAutoAdvance();
      setPlanSelection({ mode: "adhoc" });
      setCurrentSongId(songId);
      setPhraseIndex(index);
      bible.stopProjecting();
      clearLiveCommandsIfDirect();
    },
    [bible, cancelAutoAdvance, clearLiveCommandsIfDirect],
  );

  /** Item do plano do culto (Fase 6), respeitando prévia × ao vivo. */
  const goToPlanItem = useCallback(
    (itemId: string, index = 0) => {
      const item = planItems.find((candidate) => candidate.id === itemId);
      if (!item) return;
      cancelAutoAdvance();
      setPlanSelection({ mode: "plan", itemId });
      setPhraseIndex(index);
      if (item.type === "song" && item.songId) {
        setCurrentSongId(item.songId);
      }
      if (item.type === "countdown") {
        setCountdown({
          itemId: item.id,
          endsAt: countdownEndsAt(Date.now(), item.countdownSec ?? 300),
        });
      }
      if (item.type !== "bible") bible.stopProjecting();
      clearLiveCommandsIfDirect();
    },
    [bible, cancelAutoAdvance, clearLiveCommandsIfDirect, planItems],
  );

  const restartCountdown = useCallback(() => {
    if (currentPlanItem?.type !== "countdown") return;
    cancelAutoAdvance();
    setCountdown({
      itemId: currentPlanItem.id,
      endsAt: countdownEndsAt(
        Date.now(),
        currentPlanItem.countdownSec ?? 300,
      ),
    });
    clearLiveCommandsIfDirect();
  }, [cancelAutoAdvance, clearLiveCommandsIfDirect, currentPlanItem]);

  /**
   * Avançar (espaço/seta/botão): frase → próxima frase; fim da música →
   * próximo item do plano; versículo do plano → próxima tela e depois
   * próximo item; fora do plano, o fluxo antigo (fila de músicas e
   * Bíblia avulsa) continua igual para o voluntário.
   */
  const nextInternal = useCallback(() => {
    clearLiveCommandsIfDirect();
    if (bible.projecting && bible.projectedPassage) {
      if (currentPlanItem?.type === "bible" && !currentPlanItem.body) {
        if (bible.projectedPage + 1 < bible.projectedPages.length) {
          bible.setProjectedPage(bible.projectedPage + 1);
          return;
        }
        if (nextPlanItem) goToPlanItem(nextPlanItem.id, 0);
        return;
      }
      if (!currentPlanItem) {
        bible.next();
        return;
      }
    }
    if (currentSong && safePhraseIndex + 1 < currentPhrases.length) {
      setPhraseIndex(safePhraseIndex + 1);
      return;
    }
    if (currentPlanItem) {
      if (nextPlanItem) goToPlanItem(nextPlanItem.id, 0);
      return;
    }
    if (!currentSong) return;
    const songPos = queue.findIndex((song) => song.id === currentSong.id);
    const nextSong = queue[songPos + 1];
    if (nextSong) goTo(nextSong.id, 0);
  }, [
    bible,
    clearLiveCommandsIfDirect,
    currentPhrases.length,
    currentPlanItem,
    currentSong,
    goTo,
    goToPlanItem,
    nextPlanItem,
    queue,
    safePhraseIndex,
  ]);

  const prevInternal = useCallback(() => {
    clearLiveCommandsIfDirect();
    if (bible.projecting && bible.projectedPassage) {
      if (currentPlanItem?.type === "bible" && !currentPlanItem.body) {
        if (bible.projectedPage > 0) {
          bible.setProjectedPage(bible.projectedPage - 1);
          return;
        }
      } else if (!currentPlanItem) {
        bible.prev();
        return;
      }
    }
    if (currentSong && safePhraseIndex > 0) {
      setPhraseIndex(safePhraseIndex - 1);
      return;
    }
    if (currentPlanItem && currentPlanIndex > 0) {
      const prevIndex = adjacentPlanIndex(
        planItems,
        currentPlanIndex,
        -1,
        songs,
      );
      if (prevIndex !== null) {
        const prevItem = planItems[prevIndex];
        const prevSong =
          prevItem.type === "song"
            ? songs.find((song) => song.id === prevItem.songId)
            : undefined;
        goToPlanItem(
          prevItem.id,
          prevSong
            ? Math.max(0, executionPhrases(prevSong).length - 1)
            : 0,
        );
      }
      return;
    }
    if (!currentSong) return;
    const songPos = queue.findIndex((song) => song.id === currentSong.id);
    const prevSong = queue[songPos - 1];
    if (prevSong) {
      goTo(prevSong.id, Math.max(0, executionPhrases(prevSong).length - 1));
    }
  }, [
    bible,
    clearLiveCommandsIfDirect,
    currentPlanIndex,
    currentPlanItem,
    currentSong,
    goTo,
    goToPlanItem,
    planItems,
    queue,
    safePhraseIndex,
    songs,
  ]);

  /** Avançar/voltar manuais cancelam o avanço automático. */
  const next = useCallback(() => {
    cancelAutoAdvance();
    nextInternal();
  }, [cancelAutoAdvance, nextInternal]);
  const prev = useCallback(() => {
    cancelAutoAdvance();
    prevInternal();
  }, [cancelAutoAdvance, prevInternal]);
  /** Enviar ao vivo/comandos manuais também cancelam o automático. */
  const handleSendLive = useCallback(() => {
    cancelAutoAdvance();
    sendLive();
  }, [cancelAutoAdvance, sendLive]);

  const handleRunCommand = useCallback(
    (command: Parameters<typeof runCommand>[0]) => {
      cancelAutoAdvance();
      runCommand(command);
    },
    [cancelAutoAdvance, runCommand],
  );

  // Fase 12: estado refletido publicado para os dispositivos remotos
  // (derivado do AO VIVO, nunca da prévia) e aplicação dos comandos
  // remotos pelos mesmos caminhos locais — prévia × ao vivo,
  // congelado e emergência do operador continuam mandando.
  const remoteSnapshot: RemoteStateSnapshot = useMemo(
    () => ({
      phrase: live.bible
        ? (live.bible.pages[live.bible.pageIndex] ?? [])
            .map((verse) => verse.text)
            .join(" ")
        : live.phrase,
      nextPhrase: live.bible?.nextText ?? live.nextPhrase,
      title: live.songTitle,
      section: live.section,
      displayMode: live.displayMode ?? "content",
      emergency: live.emergency,
      frozen: live.frozen ?? false,
      operatorMode: effectiveMode,
      pendingPreview,
      planItems: planItems.map((item) => ({
        id: item.id,
        title: planItemTitle(item, songs),
        kind: PLAN_ITEM_TYPE_LABELS[item.type],
        current: item.id === live.planItemId,
      })),
      // O aviso do palco some do estado ao expirar (efeito acima).
      stageMessageText: stageMessage?.text,
      // O heartbeat carimba o instante da publicação no servidor.
      updatedAt: 0,
    }),
    [effectiveMode, live, pendingPreview, planItems, songs, stageMessage],
  );

  const applyRemoteCommand = useCallback(
    (command: RemoteQueuedCommand) => {
      switch (command.type) {
        case "next":
          next();
          break;
        case "prev":
          prev();
          break;
        case "planItem":
          if (command.payload.itemId) goToPlanItem(command.payload.itemId, 0);
          break;
        case "emergency":
          handleRunCommand("toggleEmergency");
          break;
        case "black":
          handleRunCommand("toggleBlack");
          break;
        case "logo":
          handleRunCommand("toggleLogo");
          break;
        case "hidden":
          handleRunCommand("toggleHidden");
          break;
        case "sendLive":
          if (effectiveMode === "preview") handleSendLive();
          break;
        case "stageMessage":
          if (command.payload.text) sendStageMessage(command.payload.text);
          break;
        case "clearStageMessage":
          clearStageMessage();
          break;
      }
    },
    [
      clearStageMessage,
      effectiveMode,
      goToPlanItem,
      handleRunCommand,
      handleSendLive,
      next,
      prev,
      sendStageMessage,
    ],
  );

  const remoteOperator = useRemoteOperator({
    settings: settings.remote,
    snapshot: remoteSnapshot,
    onCommand: applyRemoteCommand,
  });
  const {
    connectedDevices: remoteConnected,
    pendingDevices: remotePending,
    lastCommandAt: remoteLastAt,
    lastCommandLabel: remoteLastLabel,
  } = remoteOperator.projection;
  // Ajuste durante a renderização (mesmo padrão do cronômetro do
  // item): o resumo do remoto entra no estado v9 sem efeito nem loop.
  if (
    remoteProjection.connectedDevices !== remoteConnected ||
    remoteProjection.pendingDevices !== remotePending ||
    remoteProjection.lastCommandAt !== remoteLastAt ||
    remoteProjection.lastCommandLabel !== remoteLastLabel
  ) {
    setRemoteProjection({
      connectedDevices: remoteConnected,
      pendingDevices: remotePending,
      lastCommandAt: remoteLastAt,
      lastCommandLabel: remoteLastLabel,
    });
  }

  // D31: letra no celular — estado público derivado do AO VIVO
  // (lista branca; mensagem do palco/plano/biblioteca nunca entram)
  // publicado para a congregação ler somente. Desligar corta na hora.
  const followPublicState = useMemo(
    () =>
      publicStateFromProjection(live, {
        showChords: settings.followAlong.showChords ?? false,
      }),
    [live, settings.followAlong.showChords],
  );
  const followOperator = useFollowOperator({
    settings: settings.followAlong,
    publicState: followPublicState,
  });
  const nextFollowProjection = followOperator.projection;
  if (
    JSON.stringify(followProjection ?? null) !==
    JSON.stringify(nextFollowProjection ?? null)
  ) {
    setFollowProjection(nextFollowProjection);
  }

  // Batida → pulso no telão + avanço automático opcional por
  // compassos (só dentro da música, só no direto, nunca calado).
  useEffect(() => {
    beatHandlerRef.current = (pulse: BeatPulse) => {
      handlePulse(pulse);
      if (!autoAdvanceEnabledRef.current || !pulse.tempo.accent) return;
      if (!autoSeenFirstAccentRef.current) {
        autoSeenFirstAccentRef.current = true;
        return;
      }
      const bars = autoBarsRef.current + 1;
      const advance = shouldAutoAdvance({
        enabled: true,
        barsElapsed: bars,
        barsPerPhrase: settings.audio.autoAdvanceBars,
        isLastPhrase:
          !currentSong || safePhraseIndex >= currentPhrases.length - 1,
        suppressed: suppressPulse,
        directMode: effectiveMode === "direct",
      });
      if (advance) {
        autoBarsRef.current = 0;
        autoSeenFirstAccentRef.current = false;
        setAutoBarsElapsed(0);
        nextInternal();
      } else {
        autoBarsRef.current = bars;
        setAutoBarsElapsed(bars);
      }
    };
  });

  const cycleTheme = useCallback(() => {
    setSettings((prevSettings) => {
      const themes = allThemes(prevSettings.customThemes);
      const current = themes.findIndex(
        (theme) => theme.id === prevSettings.defaultThemeId,
      );
      const next = themes[(current + 1) % themes.length];
      return {
        ...prevSettings,
        defaultThemeId: next.id,
        themeIndex: isBuiltinThemeId(next.id)
          ? builtinThemeIndex(next.id)
          : prevSettings.themeIndex,
      };
    });
  }, [setSettings]);

  const projectBible = useCallback((alreadyPrepared = false) => {
    cancelAutoAdvance();
    setPlanSelection({ mode: "adhoc" });
    if (!alreadyPrepared) bible.project();
    clearLiveCommandsIfDirect();
  }, [bible, cancelAutoAdvance, clearLiveCommandsIfDirect]);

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
    setOperatorWorkspaceTab("biblia");
    setBibleFocusRequest((current) => current + 1);
  }, []);

  // A Bíblia carrega sob demanda. Só focamos quando a aba e o campo
  // estiverem realmente visíveis; funciona também vindo de Músicas.
  useEffect(() => {
    if (tab !== "operador" || operatorWorkspaceTab !== "biblia" ||
        bibleFocusRequest <= handledBibleFocus.current) return;
    let frame = 0;
    const deadline = window.performance.now() + 3000;
    const focusWhenReady = () => {
      const field = bible.inputRef.current;
      if (field && field.getClientRects().length > 0) {
        field.focus();
        handledBibleFocus.current = bibleFocusRequest;
      } else if (window.performance.now() < deadline) {
        frame = window.requestAnimationFrame(focusWhenReady);
      }
    };
    frame = window.requestAnimationFrame(focusWhenReady);
    return () => window.cancelAnimationFrame(frame);
  }, [tab, operatorWorkspaceTab, bibleFocusRequest, bible.inputRef]);

  const handleShortcut = useCallback(
    (action: ShortcutAction) => {
      // Qualquer ação manual cancela o avanço automático (Fase 9).
      cancelAutoAdvance();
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
          next();
          break;
        case "prev":
          prev();
          break;
        case "sendLive":
          if (effectiveMode === "preview") handleSendLive();
          break;
        case "emergency":
          handleRunCommand("toggleEmergency");
          break;
        case "black":
          handleRunCommand("toggleBlack");
          break;
        case "logo":
          handleRunCommand("toggleLogo");
          break;
        case "hidden":
          handleRunCommand("toggleHidden");
          break;
        case "freeze":
          handleRunCommand("toggleFreeze");
          break;
        case "pauseAnimations":
          handleRunCommand("togglePauseAnimations");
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
      cancelAutoAdvance,
      cycleTheme,
      effectiveMode,
      focusBibleSearch,
      handleRunCommand,
      handleSendLive,
      inPageProjection,
      next,
      prev,
      settings.simpleMode,
    ],
  );

  useKeyboardShortcuts({
    shortcuts: settings.shortcuts,
    navigationEnabled: tab === "operador" || inPageProjection,
    bibleSearchEnabled: !inPageProjection && !settings.simpleMode,
    onAction: handleShortcut,
  });

  // Fase 7: janelas das saídas abertas por esta aba. O handle permite
  // focar a janela existente e detectar o fechamento (complemento ao
  // aviso `bye` e ao heartbeat) para oferecer reabrir num clique.
  const outputWindowsRef = useRef<
    Partial<Record<OutputRole, Window | null>>
  >({});

  useEffect(() => {
    const timer = window.setInterval(() => {
      for (const role of OUTPUT_ROLES) {
        const handle = outputWindowsRef.current[role];
        if (handle) markOutputClosed(role, handle.closed);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [markOutputClosed]);

  /**
   * Abre (ou foca/reabre) a janela de uma saída: posição/tamanho
   * lembrados neste computador, ou a tela detectada escolhida. Popup
   * bloqueado vira mensagem compreensível com o fallback nesta tela.
   */
  const openOutput = useCallback(
    (role: OutputRole, screen?: ScreenInfo) => {
      publishCurrent();
      // Aplicativo Windows (Fase 20): janela nativa por saída, com
      // monitor/tela cheia pelo adaptador. Na web, segue o
      // window.open de sempre, sem mudar nada.
      if (isDesktop()) {
        void openDesktopOutput({
          role,
          screen,
          geometry: screen
            ? null
            : (loadOutputWindowGeometries()[role] ?? null),
          onClosed: (closedRole) => markOutputClosed(closedRole, true),
        }).then((result) => {
          if (result.ok) {
            markOutputClosed(role, false);
            setPopupError(null);
          } else if (result.error) {
            setPopupError(result.error);
          }
        });
        return;
      }
      const existing = outputWindowsRef.current[role];
      if (existing && !existing.closed && !screen) {
        existing.focus();
        setPopupError(null);
        return;
      }
      const geometry = screen
        ? geometryForScreen(screen)
        : (loadOutputWindowGeometries()[role] ?? null);
      const popup = window.open(
        OUTPUT_ROUTES[role],
        outputWindowName(role),
        windowFeatures(role, geometry),
      );
      if (!popup) {
        setPopupError(
          `O navegador bloqueou a janela de ${OUTPUT_LABELS[role].toLowerCase()}. Permita pop-ups para este site e tente de novo — ou use “Projetar nesta tela”.`,
        );
        return;
      }
      outputWindowsRef.current[role] = popup;
      markOutputClosed(role, false);
      setPopupError(null);
      popup.focus();
    },
    [markOutputClosed, publishCurrent],
  );

  const openProjection = useCallback(() => openOutput("main"), [openOutput]);

  /** Fecha uma saída sem derrubar o operador (desktop: janela nativa). */
  const closeOutput = useCallback(
    (role: OutputRole) => {
      if (isDesktop()) {
        void closeDesktopOutput(role).then((closed) => {
          if (closed) markOutputClosed(role, true);
        });
        return;
      }
      const handle = outputWindowsRef.current[role];
      if (handle && !handle.closed) handle.close();
      markOutputClosed(role, true);
    },
    [markOutputClosed],
  );

  // Atalhos globais do desktop (Fase 20): opt-in desligado por
  // padrão; quando ligado nos ajustes, Ctrl+Alt+setas/P/E chamam as
  // mesmas ações do operador mesmo com outra janela em foco.
  useEffect(() => {
    if (!isDesktop()) return;
    let cancel: (() => void) | null = null;
    let disposed = false;
    const sync = () => {
      cancel?.();
      cancel = null;
      if (!globalShortcutsEnabled()) return;
      void registerDesktopGlobalShortcuts((action) =>
        handleShortcut(action),
      ).then((stop) => {
        if (disposed) stop?.();
        else cancel = stop;
      });
    };
    sync();
    window.addEventListener(GLOBAL_SHORTCUTS_EVENT, sync);
    return () => {
      disposed = true;
      window.removeEventListener(GLOBAL_SHORTCUTS_EVENT, sync);
      cancel?.();
    };
  }, [handleShortcut]);

  const forgetOutputGeometry = useCallback((role: OutputRole) => {
    removeOutputWindowGeometry(role);
  }, []);

  const projectInPage = () => {
    controls.show();
    setInPageProjection(true);
  };

  /**
   * Biblioteca alterada: o plano mantém os itens (histórico), mas música
   * arquivada/lixeira fica indisponível e é pulada na navegação.
   */
  const handleSongsChange = (nextSongs: Song[]) => {
    setSongs(nextSongs);
    if (
      currentSongId &&
      !nextSongs.some(
        (song) => song.id === currentSongId && isActiveSong(song),
      )
    ) {
      resetCurrent();
    }
  };

  /** Cultos alterados no editor; trocar o culto ativo volta ao início. */
  const handleServicesChange = (
    nextServices: ServicePlan[],
    nextActiveId: string | null,
  ) => {
    setServices(nextServices);
    setActiveServiceId(nextActiveId);
    if (nextActiveId !== activeServiceId) resetCurrent();
  };

  /** Biblioteca → plano: adiciona ao culto ativo (cria um se não houver). */
  const addSongToPlan = (songId: string) => {
    const song = songs.find((candidate) => candidate.id === songId);
    if (!song || !isActiveSong(song)) return;
    if (!planService) {
      const service = createServicePlan({
        name: "Culto sem data",
        type: "personalizado",
        items: [songPlanItem(song)],
      });
      setServices([...services, service]);
      setActiveServiceId(service.id);
      return;
    }
    if (
      planService.items.some(
        (item) => item.type === "song" && item.songId === songId,
      )
    ) {
      return;
    }
    setServices(
      services.map((service) =>
        service.id === planService.id
          ? {
              ...service,
              items: [...service.items, songPlanItem(song)],
              updatedAt: new Date().toISOString(),
            }
          : service,
      ),
    );
  };

  /** Bíblia → plano: adiciona a referência ao culto ativo (cria um se não houver). */
  const addBibleToPlan = (referenceLabel: string) => {
    const item = createPlanItem({
      type: "bible",
      title: referenceLabel,
      bibleReference: referenceLabel,
      group: "Palavra",
    });
    if (!planService) {
      const service = createServicePlan({
        name: "Culto sem data",
        type: "personalizado",
        items: [item],
      });
      setServices([...services, service]);
      setActiveServiceId(service.id);
    } else {
      setServices(
        services.map((service) =>
          service.id === planService.id
            ? {
                ...service,
                items: [...service.items, item],
                updatedAt: new Date().toISOString(),
              }
            : service,
        ),
      );
    }
    setBiblePlanNotice(
      `${referenceLabel} adicionado ao plano do culto${planService ? ` (${planService.name})` : ""}.`,
    );
  };

  /** D33: biblioteca de mídia → item de imagem/vídeo no culto ativo. */
  const addMediaToPlan = (asset: MediaAsset) => {
    const kind = mediaKindOf(asset.mime, asset.animated);
    const item = createPlanItem({
      type: kind === "video" ? "video" : "image",
      title: asset.name,
      mediaRef: encodeLocalMediaRef({
        mediaId: asset.id,
        fit: kind === "still" ? "contain" : "cover",
        background: "#000000",
        loop: true,
        sound: false,
        kind,
        name: asset.name,
      }),
    });
    if (!planService) {
      const service = createServicePlan({
        name: "Culto sem data",
        type: "personalizado",
        items: [item],
      });
      setServices([...services, service]);
      setActiveServiceId(service.id);
    } else {
      setServices(
        services.map((service) =>
          service.id === planService.id
            ? {
                ...service,
                items: [...service.items, item],
                updatedAt: new Date().toISOString(),
              }
            : service,
        ),
      );
    }
    setBiblePlanNotice(
      `“${asset.name}” adicionada ao plano do culto${planService ? ` (${planService.name})` : ""} como item de ${kind === "video" ? "vídeo" : "imagem"}. No operador, selecione o item para projetar em tela cheia${kind === "still" ? "" : " em loop (mudo; loop/som ajustáveis no item)"}; Congelar (F) trava no telão.`,
    );
    setTab("plano");
  };

  /** Iniciar apresentação a partir do editor do plano. */
  const startPlan = (serviceId: string, itemId: string | null) => {
    setActiveServiceId(serviceId);
    setPhraseIndex(0);
    setPlanSelection(itemId ? { mode: "plan", itemId } : null);
    bible.stopProjecting();
    clearLiveCommandsIfDirect();
    setTab("operador");
  };

  /**
   * Backup aplicado pelo painel (Fase 19): substituir/mesclar e a
   * preservação de área ausente já foram calculados em lib/backup.ts
   * e o ponto de restauração do estado anterior já foi criado lá.
   */
  const handleApplyBackup = (data: BackupData) => {
    markSeeded();
    setSongs(data.songs);
    setServices(data.services);
    setActiveServiceId(data.activeServiceId);
    setSettings(data.settings);
    resetCurrent();
    resetLive();
    bible.stopProjecting();
  };

  /**
   * Ponto de restauração antes de exclusão definitiva (esvaziar
   * lixeira, excluir culto). Falha de armazenamento pede confirmação
   * explícita para seguir sem rede de segurança.
   */
  const ensureDestructiveRestorePoint = useCallback((): boolean => {
    const result = createRestorePoint(
      { songs, setlist, settings, services, activeServiceId },
      "antes-de-excluir",
      settings.backup.restorePointLimit,
    );
    if (result.ok) return true;
    return window.confirm(
      "Não consegui guardar o ponto de restauração do estado atual (armazenamento cheio neste navegador).\n\nExcluir mesmo assim, sem rede de segurança local?",
    );
  }, [activeServiceId, services, setlist, settings, songs]);

  const backupReminder = backupReminderDecision({
    settings: settings.backup,
    state: backupReminderState,
    hasData: songs.length > 0 || services.length > 0,
    nowMs: mountedAtMs,
  });

  const exportBackupFromBanner = () => {
    const ok = downloadTextFile(
      backupFileName(),
      serializeBackup({ songs, setlist, settings, services, activeServiceId }),
      "application/json",
    );
    if (ok) setBackupReminderState(recordBackupExportNow());
  };

  if (inPageProjection) {
    return (
      <div
        className={`fixed inset-0 ${controls.visible ? "" : "cursor-none"}`}
        onMouseMove={controls.wake}
        onTouchStart={controls.wake}
      >
        <Stage state={live} pulse={stagePulse} role="main" output={settings.outputs.main} />
        <button
          type="button"
          className={`absolute right-4 bottom-4 z-20 min-h-11 rounded-pilula bg-noite/60 px-4 py-2 text-sm font-semibold text-texto backdrop-blur transition-opacity duration-500 ${
            controls.visible ? "opacity-100" : "pointer-events-none opacity-0"
          }`}
          onClick={() => setInPageProjection(false)}
        >
          Sair da projeção
        </button>
      </div>
    );
  }

  // Fase 18: anúncio discreto ao leitor de tela a cada troca do
  // telão (frase/comando), nunca palavra por palavra.
  const announcement = liveAnnouncement({
    emergency: live.emergency,
    displayMode: live.displayMode,
    frozen: live.frozen,
    songTitle: live.songTitle,
    phrase: live.phrase,
    bibleLabel: live.bible?.label,
  });

  const operatorFocused = tab === "operador" && !settings.simpleMode;
  const backupDue = backupReminder.due && shouldShowNotice("lembrete-backup", app.serviceMode);
  const accountNeedsAttention = Boolean(app.pendingConflict || app.pending.count > 0 ||
    (app.updateAvailable && !app.updateDismissed) || app.importOffer ||
    app.user?.deletionScheduledFor || app.user?.pendingEmail || app.user?.emailVerified === false);

  return (
    <main
      id="conteudo"
      className={`louvor-workspace mx-auto min-h-screen w-full max-w-[1500px] px-4 py-6 text-texto ${operatorFocused ? "operator-shell" : "animate-surgir"}`}
    >
      <a href="#conteudo" className="skip-link">
        Pular para o conteúdo
      </a>
      <p className="sr-only" role="status" aria-live="polite">
        {announcement}
      </p>
      <header className="workspace-header mb-6 flex flex-wrap items-end justify-between gap-4">
        <h1 className="workspace-brand">
          <Logo
            tagline={operatorFocused ? undefined : "Projeção de louvor — letras, Bíblia, mídia e temas personalizáveis."}
            symbolClassName={operatorFocused ? "h-10 w-10" : undefined}
            wordmarkClassName={operatorFocused ? "text-2xl" : undefined}
          />
        </h1>
        <Tabs
          idPrefix="secoes"
          className="workspace-main-nav"
          label="Seções"
          value={tab}
          onChange={setTab}
          items={[
            { value: "operador", label: "Operador" },
            { value: "musicas", label: "Músicas" },
            { value: "plano", label: "Plano do culto" },
            { value: "midia", label: "Mídia" },
            { value: "conta", label: "Conta e sincronização" },
          ]}
        />
        {operatorFocused && (
          <div className="workspace-header-actions flex flex-wrap items-center gap-1.5">
            <Button size="sm" variant={app.serviceMode ? "primary" : "secondary"} aria-pressed={app.serviceMode} onClick={() => app.toggleServiceMode(!app.serviceMode)}>
              {app.serviceMode ? "Modo culto ativo" : "Modo culto"}
            </Button>
            {backupDue && (
              <Button size="sm" onClick={() => setTab("conta")} title="Exportar backup ou lembrar depois">Backup pendente</Button>
            )}
            {accountNeedsAttention && (
              <Button size="sm" variant="danger" onClick={() => setTab("conta")}>Conta: atenção</Button>
            )}
          </div>
        )}
      </header>

      <div role="tabpanel" id="painel-secoes-conta" aria-labelledby="aba-secoes-conta" hidden={tab !== "conta"} className="workspace-account-panel">
      <AccountPanel
        user={app.user}
        cloudConfigured={app.cloudConfigured}
        online={app.online}
        connectionState={app.connectionState}
        syncStatus={app.syncStatus}
        importOffer={
          app.importOffer &&
          shouldShowNotice("importar-local", app.serviceMode)
        }
        onAuth={app.handleAuth}
        onImportLocal={app.importLocal}
        onDismissImport={app.dismissImport}
      />

      <SyncPanel
        connectionState={app.connectionState}
        syncStatus={app.syncStatus}
        queue={app.queue}
        pending={app.pending}
        history={app.history}
        lastSyncAt={app.lastSyncAt}
        serviceMode={app.serviceMode}
        onToggleServiceMode={app.toggleServiceMode}
        onSyncNow={app.syncNow}
        pendingConflict={app.pendingConflict}
        onResolveConflict={app.resolvePendingConflict}
        updateAvailable={app.updateAvailable}
        updateDismissed={app.updateDismissed}
        onApplyUpdate={app.applyUpdate}
        onDismissUpdate={app.dismissUpdate}
        storageInfo={app.storageInfo}
        onPrepareOffline={async () => {
          // Fase 18: painéis sob demanda entram no cache antes do
          // preparo, para abrir offline sem nunca ter clicado neles.
          await preloadAllLazyPanels();
          return app.prepareOffline();
        }}
        onClearOldCaches={app.clearOldCaches}
        settings={settings}
        setSettings={setSettings}
        loggedIn={Boolean(app.user)}
      />
      {backupReminder.due &&
        shouldShowNotice("lembrete-backup", app.serviceMode) && (
          <Alert
            tone="alerta"
            className="mb-4"
            actions={
              <>
                <Button size="sm" variant="primary" onClick={exportBackupFromBanner}>
                  Exportar backup agora
                </Button>
                <Button
                  size="sm"
                  onClick={() =>
                    setBackupReminderState(snoozeBackupReminderNow())
                  }
                >
                  Lembrar depois
                </Button>
              </>
            }
          >
            {backupReminder.daysSinceExport === null
              ? "Você ainda não exportou um backup neste computador. Guarde uma cópia fora daqui (pendrive ou sua nuvem pessoal) para não perder a biblioteca se o disco ou o navegador falhar."
              : `Faz ${backupReminder.daysSinceExport} dia(s) desde o último backup exportado neste computador.`}
          </Alert>
        )}
      </div>

      <div className="operator-critical-notices">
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
      {outputNeedsAttention(outputConnections.main) &&
        !inPageProjection && (
          <Alert
            tone="alerta"
            className="mb-4"
            actions={
              <>
                <Button size="sm" variant="primary" onClick={openProjection}>
                  Reabrir telão
                </Button>
                <Button
                  size="sm"
                  onClick={() => {
                    projectInPage();
                  }}
                >
                  Projetar nesta tela
                </Button>
              </>
            }
          >
            {outputConnections.main === "fechada"
              ? "A janela do telão foi fechada. Reabra com um clique — ela volta ao conteúdo atual sozinha, sem reiniciar o culto."
              : "A janela do telão parou de responder. Se ela voltar, reconecta sozinha; ou reabra com um clique."}
          </Alert>
        )}
      {planBibleError && (
        <Alert
          tone="alerta"
          className="mb-4"
          onDismiss={() => setPlanBibleError(null)}
        >
          {planBibleError}
        </Alert>
      )}
      {biblePlanNotice && (
        <Alert
          tone="sucesso"
          className="mb-4"
          onDismiss={() => setBiblePlanNotice(null)}
          dismissLabel="Entendi"
        >
          {biblePlanNotice}
        </Alert>
      )}
      {sessionRecovered && (
        <Alert
          tone="info"
          className="mb-4"
          actions={
            <Button
              size="sm"
              onClick={() => {
                resetCurrent();
                setSessionRecovered(false);
              }}
            >
              Voltar ao início
            </Button>
          }
          onDismiss={() => setSessionRecovered(false)}
          dismissLabel="Continuar daqui"
        >
          Recuperei onde o operador parou (culto, item e frase da última
          sessão neste computador). Se foi fechamento inesperado no meio do
          culto, é só seguir daqui.
        </Alert>
      )}
      {app.crossTabNotice &&
        shouldShowNotice("outra-aba", app.serviceMode) && (
        <Alert tone="info" className="mb-4 text-sm">
          {app.crossTabNotice}
        </Alert>
      )}

      </div>
      {tab === "operador" && (
        <div
          role="tabpanel"
          id="painel-secoes-operador"
          aria-labelledby="aba-secoes-operador"
        >
          {settings.simpleMode ? (
          <SimpleMode
            title={
              currentPlanItem
                ? planItemTitle(currentPlanItem, songs)
                : bible.projecting && bible.projectedPassage
                  ? bible.projectedPassage.label
                  : (currentSong?.title ?? "LouvorPro")
            }
            currentText={
              bible.projecting && bible.projectedPassage
                ? (bible.projectedPages[bible.projectedPage] ?? [])
                    .map((verse) => verse.text)
                    .join(" ")
                : (currentPhrase?.text ??
                  currentPlanItem?.body ??
                  (currentPlanItem
                    ? planItemTitle(currentPlanItem, songs)
                    : "Nenhum item selecionado."))
            }
            nextText={
              bible.projecting && bible.projectedPassage && !currentPlanItem
                ? (bible.projectedNextPreview?.text ?? "Próximo versículo")
                : nextPhraseText
            }
            emergency={commands.emergency}
            onPrev={() => handleShortcut("prev")}
            onNext={() => handleShortcut("next")}
            onToggleEmergency={() => handleRunCommand("toggleEmergency")}
            onExit={() =>
              setSettings((current) => ({ ...current, simpleMode: false }))
            }
          />
        ) : (
          <OperatorPanel
            workspaceTab={operatorWorkspaceTab}
            onWorkspaceTab={setOperatorWorkspaceTab}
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
            planService={planService}
            currentPlanItem={currentPlanItem}
            nextPlanItem={nextPlanItem}
            currentSong={currentSong}
            executionPhrases={currentPhrases}
            safePhraseIndex={safePhraseIndex}
            micActive={beat.micActive}
            micError={beat.micError}
            audioLevel={beat.audioLevel}
            beat={beat}
            referenceBpm={bpmReference.bpm}
            bpmFromSong={bpmReference.fromSong}
            effectiveBeatsPerBar={effectiveBeatsPerBar}
            beatsFromSong={beatsFromSong}
            autoAdvanceEnabled={autoAdvanceEnabled}
            onAutoAdvanceChange={changeAutoAdvance}
            autoAdvanceProgress={
              autoAdvanceEnabled
                ? {
                    bars: autoBarsElapsed,
                    target: settings.audio.autoAdvanceBars,
                  }
                : null
            }
            connection={connection}
            cloudConnection={app.connectionState}
            syncStatus={app.syncStatus}
            history={history}
            churchLogo={churchLogo}
            bible={bible}
            onPrev={() => handleShortcut("prev")}
            onNext={() => handleShortcut("next")}
            onSendLive={handleSendLive}
            onOpenProjection={openProjection}
            onProjectInPage={projectInPage}
            onCommand={handleRunCommand}
            onGoTo={goTo}
            onGoToPlanItem={(itemId) => goToPlanItem(itemId, 0)}
            onRestartCountdown={restartCountdown}
            onProjectBible={projectBible}
            onAddBibleToPlan={addBibleToPlan}
            onBackToSong={() => {
              cancelAutoAdvance();
              bible.stopProjecting();
              setPlanSelection({ mode: "adhoc" });
              clearLiveCommandsIfDirect();
            }}
            onOpenLibrary={() => setTab("musicas")}
            onOpenSetlist={() => setTab("plano")}
            onLogoChange={handleLogoChange}
            onClearHistory={clearHistory}
            outputConnections={outputConnections}
            stageMessage={stageMessage}
            onSendStageMessage={sendStageMessage}
            onClearStageMessage={clearStageMessage}
            serviceTimer={serviceTimer}
            onTimerCommand={handleTimerCommand}
            onOpenOutput={openOutput}
            onCloseOutput={closeOutput}
            onForgetGeometry={forgetOutputGeometry}
            streamCountdownEndsAt={streamCountdownEndsAt}
            onStreamCountdown={setStreamCountdownEndsAt}
            themeMedia={themeMedia}
            onThemeMediaChange={reloadThemeMedia}
            remote={remoteOperator}
            follow={followOperator}
            performanceMode={performance.mode}
            performanceResolved={performance.resolved}
            onPerformanceMode={performance.setMode}
          />
          )}
        </div>
      )}

      {tab === "musicas" && (
        <div
          role="tabpanel"
          id="painel-secoes-musicas"
          aria-labelledby="aba-secoes-musicas"
        >
          <Library
            songs={songs}
            onChange={handleSongsChange}
            onAddToSetlist={addSongToPlan}
            setlist={setlist}
            settings={settings}
            setSettings={setSettings}
            themeMedia={themeMedia}
            onThemeMediaChange={reloadThemeMedia}
            onBeforeDestructive={ensureDestructiveRestorePoint}
          />
          <BackupPanel
            data={{ songs, setlist, settings, services, activeServiceId }}
            onApply={handleApplyBackup}
            setSettings={setSettings}
          />
        </div>
      )}

      {tab === "plano" && (
        <div
          role="tabpanel"
          id="painel-secoes-plano"
          aria-labelledby="aba-secoes-plano"
        >
          <ServicePlanEditor
          songs={songs}
          services={services}
          activeServiceId={activeServiceId}
          onChange={handleServicesChange}
            onStart={startPlan}
            customThemes={settings.customThemes}
            onBeforeDestructive={ensureDestructiveRestorePoint}
            mediaAssets={mediaAssets}
            mediaLoaded={mediaLoaded}
            onOpenMediaLibrary={() => setTab("midia")}
            churchPixKey={settings.church?.pixKey}
            themeContrastRatio={
              themeContrast(
                resolveThemeSelection({
                  defaultThemeId: settings.defaultThemeId,
                  legacyThemeIndex: settings.themeIndex,
                  customThemes: settings.customThemes,
                }).theme,
              ).textRatio
            }
          />
        </div>
      )}

      {tab === "midia" && (
        <div
          role="tabpanel"
          id="painel-secoes-midia"
          aria-labelledby="aba-secoes-midia"
        >
          <MediaLibraryPanel
            assets={mediaAssets}
            loaded={mediaLoaded}
            services={services}
            onChange={handleMediaChange}
            onAddToPlan={addMediaToPlan}
          />
        </div>
      )}

      <footer className="workspace-footer mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-linha pt-5 text-sm text-texto-suave">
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
