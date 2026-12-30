"use client";

import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { DeferredMount, lazyPanel } from "@/components/LazyPanel";
import { Stage } from "@/components/Stage";
import {
  Badge,
  Button,
  Card,
  CardTitle,
  Input,
  Select,
  StatusBadge,
  Tabs,
} from "@/components/ui";
import type { useBible } from "@/hooks/useBible";
import type { BeatState } from "@/hooks/useBeat";
import {
  audioStatusLabel,
  CONNECTION_LABELS,
  sectionJumps,
  shortcutLabel,
  type LiveCommand,
  type LiveCommands,
  type LiveHistoryEntry,
  type ProjectionConnection,
} from "@/lib/operator";
import type { ThemeMediaMap } from "@/lib/repository";
import { filterSongs } from "@/lib/library";
import {
  PLAN_ITEM_TYPE_LABELS,
  formatPlanDuration,
  groupPlanItems,
  isPlanItemAvailable,
  planItemDurationSec,
  planItemTitle,
  totalDurationSec,
} from "@/lib/service-plan";
import type { OutputConnection, ScreenInfo } from "@/lib/outputs";
import type {
  OutputRole,
  Phrase,
  PlanItem,
  ProjectionState,
  ServicePlan,
  ServiceTimerState,
  Settings,
  Song,
  StageMessage,
  TransitionType,
} from "@/lib/types";
import type { RemoteOperatorState } from "@/hooks/useRemoteOperator";
import type { FollowOperatorState } from "@/hooks/useFollowOperator";
import {
  LIST_PAGE_SIZE,
  PERFORMANCE_MODE_LABELS,
  PERFORMANCE_MODES,
  PERFORMANCE_TIER_LABELS,
  visibleSlice,
  type PerformanceMode,
  type ResolvedPerformance,
} from "@/lib/performance";
import { ariaKeyShortcut } from "@/lib/accessibility";
import { CONNECTION_LABELS as CLOUD_LABELS, type ConnectionState } from "@/lib/offline";
// Fase 18: painéis abaixo do caminho crítico (Bíblia, palco,
// remoto, transmissão, saídas, ajustes) baixam sob demanda; o
// preparo offline pré-carrega todos (components/LazyPanel.tsx).
const BiblePanel = lazyPanel(
  () => import("@/components/bible/BiblePanel").then((m) => ({ default: m.BiblePanel })),
  "o painel da Bíblia",
);
const OperatorSettings = lazyPanel(
  () => import("./OperatorSettings").then((m) => ({ default: m.OperatorSettings })),
  "os ajustes do operador",
);
const OutputsPanel = lazyPanel(
  () => import("./OutputsPanel").then((m) => ({ default: m.OutputsPanel })),
  "as saídas de projeção",
);
const RemotePanel = lazyPanel(
  () => import("./RemotePanel").then((m) => ({ default: m.RemotePanel })),
  "o controle remoto",
);
const FollowPanel = lazyPanel(
  () => import("./FollowPanel").then((m) => ({ default: m.FollowPanel })),
  "a letra no celular",
);
const StageMonitorPanel = lazyPanel(
  () => import("./StageMonitorPanel").then((m) => ({ default: m.StageMonitorPanel })),
  "o retorno do palco",
);
const StreamPanel = lazyPanel(
  () => import("./StreamPanel").then((m) => ({ default: m.StreamPanel })),
  "o painel de transmissão",
);

export type OperatorWorkspaceTab =
  | "conteudo" | "biblia" | "palco" | "saidas" | "remoto"
  | "celular" | "transmissao" | "ajustes" | "historico";

export interface OperatorPanelProps {
  workspaceTab: OperatorWorkspaceTab;
  onWorkspaceTab: (tab: OperatorWorkspaceTab) => void;
  previewState: ProjectionState;
  liveState: ProjectionState;
  pendingPreview: boolean;
  commands: LiveCommands;
  stagePulse: { strength: number; seq: number };
  beatFlash: boolean;
  settings: Settings;
  setSettings: Dispatch<SetStateAction<Settings>>;
  songs: Song[];
  queue: Song[];
  hasSetlist: boolean;
  /** Fase 6: culto ativo e item atual/próximo do plano. */
  planService: ServicePlan | null;
  currentPlanItem: PlanItem | null;
  nextPlanItem: PlanItem | null;
  currentSong: Song | null;
  /** Frases da música atual já na ordem de execução (Fase 5). */
  executionPhrases: Phrase[];
  safePhraseIndex: number;
  micActive: boolean;
  micError: string | null;
  audioLevel: number;
  /** Fase 9: estado completo do áudio reativo para o AudioPanel. */
  beat: BeatState;
  referenceBpm: number;
  bpmFromSong: boolean;
  effectiveBeatsPerBar: number;
  beatsFromSong: boolean;
  autoAdvanceProgress: { bars: number; target: number } | null;
  autoAdvanceEnabled: boolean;
  onAutoAdvanceChange: (enabled: boolean) => void;
  connection: ProjectionConnection;
  cloudConnection: ConnectionState;
  syncStatus: string;
  history: LiveHistoryEntry[];
  churchLogo: string | null;
  bible: ReturnType<typeof useBible>;
  onPrev: () => void;
  onNext: () => void;
  onSendLive: () => void;
  onOpenProjection: () => void;
  onProjectInPage: () => void;
  onCommand: (command: LiveCommand) => void;
  onGoTo: (songId: string, index: number) => void;
  onGoToPlanItem: (itemId: string) => void;
  onRestartCountdown: () => void;
  onProjectBible: (alreadyPrepared?: boolean) => void;
  onBackToSong: () => void;
  /** Fase 10: adiciona referência bíblica ao plano do culto ativo. */
  onAddBibleToPlan: (referenceLabel: string) => void;
  onOpenLibrary: () => void;
  onOpenSetlist: () => void;
  onLogoChange: (dataUrl: string | null) => boolean;
  onClearHistory: () => void;
  /** Fase 7: status por saída e abertura/reabertura de cada janela. */
  outputConnections: Record<OutputRole, OutputConnection>;
  /** Fase 11: aviso exclusivo do palco e cronômetro do culto. */
  stageMessage: StageMessage | null;
  onSendStageMessage: (text: string) => void;
  onClearStageMessage: () => void;
  serviceTimer: ServiceTimerState;
  onTimerCommand: (command: "start" | "pause" | "reset") => void;
  onOpenOutput: (role: OutputRole, screen?: ScreenInfo) => void;
  onCloseOutput: (role: OutputRole) => void;
  onForgetGeometry: (role: OutputRole) => void;
  /** Fase 8: mídia local dos temas e recarga após guardar/remover. */
  themeMedia: ThemeMediaMap;
  onThemeMediaChange: () => void;
  /** Fase 12: controle remoto (pareamento, dispositivos, auditoria). */
  remote: RemoteOperatorState;
  /** D31: letra no celular (QR, código opcional, leitores). */
  follow: FollowOperatorState;
  /** Fase 13: contagem da live (instante final) e seu comando. */
  streamCountdownEndsAt: number | null;
  onStreamCountdown: (endsAt: number | null) => void;
  /** Fase 18: desempenho deste computador (auto/manual, só local). */
  performanceMode: PerformanceMode;
  performanceResolved: ResolvedPerformance;
  onPerformanceMode: (mode: PerformanceMode) => void;
}

const DISPLAY_LABELS: Record<string, string> = {
  content: "Conteúdo no telão",
  black: "Tela preta",
  logo: "Logo no telão",
  hidden: "Letras ocultas",
};

/**
 * Painel profissional do operador (Fase 4): quatro áreas claras —
 * biblioteca de conteúdos, plano do culto, pré-visualização e projeção
 * ao vivo — com indicadores de conexão/áudio/online/sync. Só
 * apresentação: prévia×ao vivo e comandos vivem no LouvorApp e em
 * lib/operator.ts.
 */
/** O monitor do operador é uma miniatura, não um telão cortado.
 * Renderizamos a prévia compacta em 640×360 e reduzimos a cena inteira,
 * inclusive Bíblia, logo e mídia, sem alterar a geometria da saída real. */
function ScreenThumbnail({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => setScale(element.clientWidth / 640);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={ref} className="operator-screen-canvas">
      <div className="operator-thumbnail" style={{ transform: `scale(${scale})` }}>
        {children}
      </div>
    </div>
  );
}

export function OperatorPanel(props: OperatorPanelProps) {
  const {
    previewState,
    liveState,
    pendingPreview,
    commands,
    stagePulse,
    settings,
    setSettings,
    songs,
    queue,
    hasSetlist,
    currentSong,
    executionPhrases,
    safePhraseIndex,
    connection,
    history,
    bible,
    onGoTo,
  } = props;
  const [sourceTab, setSourceTab] = useState<"biblioteca" | "plano">(
    props.planService?.items.length ? "plano" : "biblioteca",
  );
  const [libraryQuery, setLibraryQuery] = useState("");
  const [libraryView, setLibraryView] = useState<"todas" | "favoritas" | "recentes">("todas");
  const phraseListRef = useRef<HTMLDivElement>(null);
  // Fase 18: lista incremental — biblioteca grande não monta
  // milhares de botões de uma vez no caminho crítico.
  const [libraryVisible, setLibraryVisible] = useState(LIST_PAGE_SIZE);
  const previewMode = settings.operatorMode === "preview";
  // inputRef vai separado: o objeto do painel não carrega ref.
  const { inputRef: _bibleInputRef, ...biblePanelState } = bible;
  void _bibleInputRef;
  const bibleLive = Boolean(
    liveState.bible &&
      liveState.bible.label === bible.projectedPassage?.label &&
      liveState.bible.translationId === bible.projectedPassage?.translationId &&
      !liveState.emergency &&
      (liveState.displayMode ?? "content") === "content",
  );
  const sections = useMemo(
    () => sectionJumps(executionPhrases),
    [executionPhrases],
  );
  // Fase 5: busca sem acento (título/trecho/autor/etiqueta) e só
  // músicas ativas — arquivada/lixeira não aparece para projetar.
  const librarySongs = useMemo(
    () => filterSongs(songs, { query: libraryQuery, view: libraryView }),
    [libraryQuery, libraryView, songs],
  );
  const libraryPage = visibleSlice(librarySongs, libraryVisible);

  const kbd = (code: string) => (
    <kbd className="rounded-md border border-linha-forte bg-superficie-alta px-1.5 py-0.5 font-sans text-xs font-bold text-texto">
      {shortcutLabel(code)}
    </kbd>
  );

  const workspaceTab = props.workspaceTab;
  const panelProps = (value: OperatorWorkspaceTab) => ({
    role: "tabpanel" as const,
    id: `painel-operacao-${value}`,
    "aria-labelledby": `aba-operacao-${value}`,
    hidden: workspaceTab !== value,
  });
  // Não deixa a frase atual desaparecer no fim de uma lista longa. Ajusta
  // apenas a rolagem interna (nunca a página nem o foco do operador).
  useEffect(() => {
    const container = phraseListRef.current;
    const selected = container?.querySelector<HTMLElement>('button[aria-current="true"]');
    if (workspaceTab !== "conteudo" || !container || !selected) return;
    const area = container.getBoundingClientRect();
    const item = selected.getBoundingClientRect();
    if (item.top < area.top) container.scrollTop += item.top - area.top;
    else if (item.bottom > area.bottom) container.scrollTop += item.bottom - area.bottom;
  }, [workspaceTab, currentSong?.id, safePhraseIndex]);
  const pendingRemoteCount = props.remote.devices.filter(
    (device) => device.status === "pending",
  ).length;
  const modeTip = previewMode
    ? "Modo prévia: selecionar e avançar mexe só na pré-visualização. O telão muda no ‘Enviar ao vivo’ — emergência, tela preta, logo, ocultar, congelar e pausar continuam imediatos."
    : "Modo direto: selecionar e avançar vai ao telão na hora. Voltar da prévia para o direto envia a prévia atual ao telão.";

  return (
    <div className="operator-workspace">
      {/* A operação ao vivo fica sempre disponível; painéis pesados têm abas próprias. */}
      <Card flush className="operator-toolbar">
        <StatusBadge
          tone={
            connection === "conectada"
              ? "sucesso"
              : connection === "reconectando"
                ? "alerta"
                : "neutro"
          }
          pulsing={connection === "conectada"}
          label={CONNECTION_LABELS[connection]}
        />
        <span className="inline-flex items-center gap-2 text-sm font-semibold text-texto-secundario">
          {audioStatusLabel({
            mode: settings.pulseMode,
            micActive: props.micActive,
            micError: props.micError,
            inputKind: settings.audio.inputKind,
            bpm: props.beat.estimatedBpm,
          })}
          <span
            className="h-2 w-20 overflow-hidden rounded-pilula bg-superficie-fundo"
            role="meter"
            aria-label="Nível de áudio"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(props.audioLevel * 100)}
          >
            <span
              className="block h-full bg-dourado transition-[width] duration-150"
              style={{ width: `${Math.round(props.audioLevel * 100)}%` }}
            />
          </span>
        </span>
        <StatusBadge
          tone={props.cloudConnection === "online" || props.cloudConnection === "desktop-local" ? "sucesso" : props.cloudConnection === "sem-conta" || props.cloudConnection === "nuvem-desligada" ? "neutro" : "alerta"}
          label={CLOUD_LABELS[props.cloudConnection].label}
        />
        <span className="text-sm text-texto-suave" title={CLOUD_LABELS[props.cloudConnection].description}>
          {props.cloudConnection === "desktop-local" ? "Nuvem opcional" : props.cloudConnection === "online" ? `Sync: ${props.syncStatus}` : "Dados locais"}
        </span>
        <span className="operator-mode-tip text-xs text-texto-suave" title={modeTip}>
          {previewMode ? "Prévia: envie ao vivo para projetar" : "Direto: seleção vai ao telão"}
        </span>
        <span className="operator-mode-switch flex flex-wrap items-center gap-2" title={modeTip}>
          <span className="text-sm font-semibold text-texto-suave">Modo:</span>
          <Button
            size="sm"
            variant={!previewMode ? "primary" : "secondary"}
            aria-pressed={!previewMode}
            onClick={() =>
              setSettings((s) => ({ ...s, operatorMode: "direct" }))
            }
          >
            Direto
          </Button>
          <Button
            size="sm"
            variant={previewMode ? "primary" : "secondary"}
            aria-pressed={previewMode}
            onClick={() =>
              setSettings((s) => ({ ...s, operatorMode: "preview" }))
            }
          >
            Prévia
          </Button>
          <Button
            size="sm"
            onClick={() =>
              setSettings((s) => ({ ...s, simpleMode: true }))
            }
          >
            Modo simplificado
          </Button>
        </span>
      </Card>
      <Tabs<OperatorWorkspaceTab>
        idPrefix="operacao"
        label="Painéis da operação"
        className="operator-tool-nav"
        value={workspaceTab}
        onChange={props.onWorkspaceTab}
        items={[
          { value: "conteudo", label: "Conteúdo" },
          { value: "biblia", label: "Bíblia" },
          { value: "palco", label: "Retorno do palco" },
          { value: "saidas", label: "Saídas de projeção" },
          { value: "remoto", label: pendingRemoteCount ? `Remoto (${pendingRemoteCount})` : "Remoto" },
          { value: "celular", label: "Celular" },
          { value: "transmissao", label: "Transmissão" },
          { value: "ajustes", label: "Ajustes" },
          { value: "historico", label: "Histórico" },
        ]}
      />

      <div className="operator-desk" data-testid="operator-desk">
        <div {...panelProps("conteudo")} className="operator-content-grid">
          <Card flush as="section" aria-label="Biblioteca e plano do culto" className="operator-pane operator-sources">
            <CardTitle className="mb-2">Repertório</CardTitle>
            <Input
              label="Buscar na biblioteca"
              labelHidden
              placeholder="Buscar música, trecho, autor…"
              wrapperClassName="mb-2"
              value={libraryQuery}
              onChange={(event) => {
                setLibraryQuery(event.target.value);
                setSourceTab("biblioteca");
                setLibraryVisible(LIST_PAGE_SIZE);
              }}
            />

            <Tabs<"biblioteca" | "plano">
              idPrefix="fontes"
              label="Fontes de conteúdo"
              className="operator-source-nav"
              value={sourceTab}
              onChange={setSourceTab}
              items={[
                { value: "biblioteca", label: "Biblioteca" },
                { value: "plano", label: "Plano do culto" },
              ]}
            />
            <section role="tabpanel" id="painel-fontes-biblioteca" aria-labelledby="aba-fontes-biblioteca" hidden={sourceTab !== "biblioteca"} className="operator-source-panel">
              <div className="operator-library-filters grid grid-cols-3 gap-1.5">
                {([ ["todas", "Todas"], ["favoritas", "★ Favoritas"], ["recentes", "Recentes"] ] as const).map(([value, label]) => (
                  <Button key={value} size="sm" variant={libraryView === value ? "primary" : "secondary"}
                    aria-pressed={libraryView === value} onClick={() => { setLibraryView(value); setLibraryVisible(LIST_PAGE_SIZE); }}>
                    {label}
                  </Button>
                ))}
              </div>
            <p className="mt-2 text-sm text-texto-suave" aria-live="polite">
              {librarySongs.length === 0
                ? "Nenhuma música encontrada."
                : `${librarySongs.length} música(s)${libraryPage.remaining > 0 ? ` — mostrando ${libraryPage.visible.length}` : ""}.`}
            </p>
            <ul className="operator-list mt-2 space-y-1.5 overflow-y-auto pr-1">
              {libraryPage.visible.map((song) => (
                <li key={song.id}>
                  <button
                    type="button"
                    onClick={() => onGoTo(song.id, 0)}
                    aria-current={song.id === currentSong?.id || undefined}
                    className={`min-h-11 w-full rounded-campo px-3 py-1.5 text-left transition duration-200 ease-suave ${
                      song.id === currentSong?.id
                        ? "bg-dourado font-bold text-sobre-dourado"
                        : "bg-superficie-fundo text-texto-secundario hover:bg-superficie-alta hover:text-texto"
                    }`}
                  >
                    <span className="block truncate">{song.title}</span>
                    <span className="text-xs opacity-75">
                      {song.favorite ? "★ " : ""}
                      {song.phrases.length} frases
                      {song.musicalKey ? ` · Tom ${song.musicalKey}` : ""}
                      {song.artist ? ` · ${song.artist}` : ""}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            {libraryPage.remaining > 0 && (
              <Button
                size="sm"
                className="mt-2"
                onClick={() =>
                  setLibraryVisible((current) => current + LIST_PAGE_SIZE)
                }
              >
                Mostrar mais ({libraryPage.remaining} restantes)
              </Button>
            )}
            <Button size="sm" className="mt-2" onClick={props.onOpenLibrary}>
              Gerenciar biblioteca
            </Button>
            </section>
            <section role="tabpanel" id="painel-fontes-plano" aria-labelledby="aba-fontes-plano" hidden={sourceTab !== "plano"} className="operator-source-panel">
            <p className="mb-3 text-sm text-texto-suave">
              {props.planService && props.planService.items.length > 0
                ? `${props.planService.name}${props.planService.date ? ` · ${props.planService.date.split("-").reverse().join("/")}` : ""}${props.planService.time ? ` · ${props.planService.time}` : ""} · ${formatPlanDuration(totalDurationSec(props.planService, songs))}. Clique para preparar na prévia.`
                : hasSetlist
                  ? "Ordem do setlist. Clique para preparar na prévia."
                  : "Sem plano montado: o operador usa a biblioteca inteira."}
            </p>
            {props.planService && props.planService.items.length > 0 ? (
              <div className="operator-list space-y-3 overflow-y-auto pr-1">
                {groupPlanItems(props.planService.items).map(
                  ({ group, entries }) => (
                    <div key={`${group}-${entries[0].index}`}>
                      {props.planService!.items.some((item) =>
                        item.group?.trim(),
                      ) && (
                        <p className="mb-1.5 text-xs font-black tracking-[0.24em] text-dourado uppercase">
                          {group}
                        </p>
                      )}
                      <ol className="space-y-1.5">
                        {entries.map(({ item, index }) => {
                          const available = isPlanItemAvailable(item, songs);
                          const isPreview =
                            item.id === props.currentPlanItem?.id;
                          const isNext = item.id === props.nextPlanItem?.id;
                          const isLive =
                            liveState.planItemId === item.id &&
                            !liveState.emergency &&
                            (liveState.displayMode ?? "content") ===
                              "content";
                          const duration = planItemDurationSec(item, songs);
                          return (
                            <li key={item.id}>
                              <button
                                type="button"
                                disabled={!available}
                                onClick={() => props.onGoToPlanItem(item.id)}
                                aria-current={isPreview || undefined}
                                className={`flex w-full items-center gap-2 rounded-campo px-3 py-2 text-left transition duration-200 ease-suave disabled:cursor-not-allowed disabled:opacity-45 ${
                                  isPreview
                                    ? "bg-dourado font-bold text-sobre-dourado"
                                    : isNext
                                      ? "border border-dourado/60 bg-superficie-fundo text-texto hover:bg-superficie-alta"
                                      : "bg-superficie-fundo text-texto-secundario hover:bg-superficie-alta hover:text-texto"
                                }`}
                              >
                                <span className="w-6 shrink-0 text-center font-black">
                                  {index + 1}
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span className="block truncate">
                                    {planItemTitle(item, songs)}
                                  </span>
                                  <span className="block text-xs opacity-75">
                                    {PLAN_ITEM_TYPE_LABELS[item.type]}
                                    {duration > 0
                                      ? ` · ${formatPlanDuration(duration)}`
                                      : ""}
                                    {item.responsible
                                      ? ` · ${item.responsible}`
                                      : ""}
                                    {!available ? " · indisponível" : ""}
                                  </span>
                                </span>
                                {isLive && (
                                  <Badge tone={isPreview ? "neutro" : "sucesso"}>
                                    ao vivo
                                  </Badge>
                                )}
                                {isPreview && !isLive && (
                                  <Badge tone="neutro">prévia</Badge>
                                )}
                                {isNext && !isPreview && (
                                  <Badge tone="dourado">próximo</Badge>
                                )}
                              </button>
                            </li>
                          );
                        })}
                      </ol>
                    </div>
                  ),
                )}
              </div>
            ) : (
              <ol className="operator-list space-y-1.5 overflow-y-auto pr-1">
                {queue.map((song, index) => {
                  const isPreview =
                    song.id === currentSong?.id && !bible.projecting;
                  const isLive =
                    !liveState.bible && liveState.songTitle === song.title;
                  return (
                    <li key={song.id}>
                      <button
                        type="button"
                        onClick={() => onGoTo(song.id, 0)}
                        aria-current={isPreview || undefined}
                        className={`flex w-full items-center gap-2 rounded-campo px-3 py-2 text-left transition duration-200 ease-suave ${
                          isPreview
                            ? "bg-dourado font-bold text-sobre-dourado"
                            : "bg-superficie-fundo text-texto-secundario hover:bg-superficie-alta hover:text-texto"
                        }`}
                      >
                        <span className="w-6 shrink-0 text-center font-black">
                          {index + 1}
                        </span>
                        <span className="min-w-0 flex-1 truncate">
                          {song.title}
                        </span>
                        {isLive && (
                          <Badge tone={isPreview ? "neutro" : "sucesso"}>
                            ao vivo
                          </Badge>
                        )}
                        {isPreview && !isLive && (
                          <Badge tone="neutro">prévia</Badge>
                        )}
                      </button>
                    </li>
                  );
                })}
                {queue.length === 0 && (
                  <li className="text-sm text-texto-suave">
                    Cadastre uma música na biblioteca.
                  </li>
                )}
              </ol>
            )}
            <Button size="sm" className="mt-2" onClick={props.onOpenSetlist}>
              Editar plano do culto
            </Button>
            </section>
          </Card>
          <Card flush as="section" aria-label="Pré-visualização" className="operator-pane operator-content">
            <div className="mb-2 flex items-center justify-between gap-2">
              <CardTitle>Conteúdo preparado</CardTitle>
              {currentSong && executionPhrases.length > 0 && (
                <Badge tone="neutro">{safePhraseIndex + 1}/{executionPhrases.length}</Badge>
              )}
            </div>
          <p className="mb-2 text-sm text-texto-suave">
            {props.currentPlanItem
              ? `${planItemTitle(props.currentPlanItem, songs)} · ${PLAN_ITEM_TYPE_LABELS[props.currentPlanItem.type]} · tema ${previewState.theme?.name ?? "padrão"}`
              : currentSong
                ? `${bible.projecting && bible.projectedPassage ? bible.projectedPassage.label : currentSong.title} · tema ${previewState.theme?.name ?? "padrão"}`
                : "Nenhum item selecionado."}
            {props.nextPlanItem
              ? ` · Próximo: ${planItemTitle(props.nextPlanItem, songs)}`
              : ""}
          </p>
            <div className="operator-content-scroll" ref={phraseListRef}>
          {sections.length > 0 && currentSong && (
            <div className="operator-section-links mt-2">
              <p className="mb-1 text-xs font-semibold text-texto-suave">
                Ir direto para a seção
              </p>
              <div className="flex flex-wrap gap-1.5">
                {sections.map((jump) => (
                  <Button
                    key={`${jump.section}-${jump.firstIndex}`}
                    size="sm"
                    variant={
                      safePhraseIndex >= jump.firstIndex &&
                      safePhraseIndex < jump.firstIndex + jump.count
                        ? "primary"
                        : "secondary"
                    }
                    onClick={() => onGoTo(currentSong.id, jump.firstIndex)}
                  >
                    {jump.section}
                  </Button>
                ))}
              </div>
            </div>
          )}
          {props.currentPlanItem && !currentSong && (
            <div className="mt-2 rounded-campo bg-superficie-fundo px-3 py-2 text-sm">
              <p className="font-bold text-texto">
                {planItemTitle(props.currentPlanItem, songs)}
              </p>
              {props.currentPlanItem.body && (
                <p className="mt-1 text-texto-secundario">
                  {props.currentPlanItem.body}
                </p>
              )}
              {props.currentPlanItem.bibleReference && (
                <p className="mt-1 text-texto-secundario">
                  {props.currentPlanItem.bibleReference}
                </p>
              )}
              {props.currentPlanItem.mediaRef && (
                <p className="mt-1 break-all text-texto-suave">
                  Mídia: {props.currentPlanItem.mediaRef}
                </p>
              )}
              {props.currentPlanItem.notes && (
                <p className="mt-1 text-texto-suave">
                  Obs.: {props.currentPlanItem.notes}
                </p>
              )}
              {props.currentPlanItem.responsible && (
                <p className="mt-1 text-texto-suave">
                  Responsável: {props.currentPlanItem.responsible}
                </p>
              )}
            </div>
          )}
          <ol className="operator-list mt-2 space-y-1.5 overflow-y-auto pr-1">
            {currentSong &&
              executionPhrases.map((phrase, index) => {
                const isLivePhrase =
                  !liveState.bible &&
                  liveState.songTitle === currentSong.title &&
                  liveState.phrase === phrase.text &&
                  (liveState.displayMode ?? "content") === "content" &&
                  !liveState.emergency;
                return (
                  <li key={`${phrase.id}-${index}`}>
                    <button
                      type="button"
                      onClick={() => onGoTo(currentSong.id, index)}
                      aria-current={index === safePhraseIndex || undefined}
                      className={`w-full min-h-11 rounded-campo px-3 py-2 text-left transition duration-200 ease-suave ${
                        index === safePhraseIndex
                          ? "bg-dourado font-bold text-sobre-dourado shadow-brilho"
                          : "bg-superficie-fundo text-texto-secundario hover:bg-superficie-alta hover:text-texto"
                      }`}
                    >
                      <span className="mr-2 text-xs font-black opacity-60">{index + 1}.</span>
                      {phrase.section && (
                        <span className="mr-2 text-xs font-bold tracking-wider uppercase opacity-70">
                          {phrase.section}
                        </span>
                      )}
                      {phrase.text}
                      {isLivePhrase && (
                        <span className="ml-2">
                          <Badge tone={index === safePhraseIndex ? "neutro" : "sucesso"}>
                            ao vivo
                          </Badge>
                        </span>
                      )}
                    </button>
                  </li>
                  );
              })}
          </ol>
            </div>
          </Card>
        </div>
        <div {...panelProps("biblia")} className="operator-advanced">
          <DeferredMount label="Bíblia na tela" forceMount={workspaceTab === "biblia"}>
            <BiblePanel
              bible={biblePanelState}
              inputRef={bible.inputRef}
              onProject={props.onProjectBible}
              onBackToSong={props.onBackToSong}
              onAddToPlan={props.onAddBibleToPlan}
              operatorMode={settings.operatorMode}
              bibleLive={bibleLive}
            />
          </DeferredMount>
        </div>
        <div {...panelProps("palco")} className="operator-advanced">
      <DeferredMount label="Retorno do palco" forceMount={workspaceTab === "palco"}>
        <StageMonitorPanel
          settings={settings}
          setSettings={setSettings}
          liveState={liveState}
          stageMessage={props.stageMessage}
          onSendStageMessage={props.onSendStageMessage}
          onClearStageMessage={props.onClearStageMessage}
          serviceTimer={props.serviceTimer}
          onTimerCommand={props.onTimerCommand}
          stageConnection={props.outputConnections.stage}
          onOpenStage={() => props.onOpenOutput("stage")}
        />
      </DeferredMount>
        </div>
        <div {...panelProps("remoto")} className="operator-advanced">
      <DeferredMount
        label="Controle remoto"
        forceMount={workspaceTab === "remoto" || props.remote.devices.some(
          (device) => device.status === "pending",
        )}
      >
        <RemotePanel
          settings={settings}
          setSettings={setSettings}
          remote={props.remote}
        />
      </DeferredMount>
        </div>
        <div {...panelProps("celular")} className="operator-advanced">
      <DeferredMount label="Letra no celular" forceMount={workspaceTab === "celular"}>
        <FollowPanel
          settings={settings}
          setSettings={setSettings}
          follow={props.follow}
        />
      </DeferredMount>
        </div>
        <div {...panelProps("transmissao")} className="operator-advanced">
      <DeferredMount label="Transmissão e streaming" forceMount={workspaceTab === "transmissao"}>
        <StreamPanel
          settings={settings}
          setSettings={setSettings}
          liveState={liveState}
          churchLogo={props.churchLogo}
          streamConnection={props.outputConnections.stream}
          onOpenStream={() => props.onOpenOutput("stream")}
          countdownEndsAt={props.streamCountdownEndsAt}
          onCountdown={props.onStreamCountdown}
        />
      </DeferredMount>
        </div>
        <div {...panelProps("saidas")} className="operator-advanced">
      <DeferredMount label="Saídas de projeção" forceMount={workspaceTab === "saidas"}>
        <OutputsPanel
          settings={settings}
          setSettings={setSettings}
          outputConnections={props.outputConnections}
          onOpenOutput={props.onOpenOutput}
          onCloseOutput={props.onCloseOutput}
          onProjectInPage={props.onProjectInPage}
          onForgetGeometry={props.onForgetGeometry}
        />
      </DeferredMount>
        </div>
        <div {...panelProps("ajustes")} className="operator-advanced">
          <Card>
            <CardTitle className="mb-2">Projeção e desempenho</CardTitle>
        <span className="inline-flex flex-wrap items-center gap-2">
          <Select
            label="Desempenho do telão neste computador"
            labelHidden
            value={props.performanceMode}
            onChange={(event) =>
              props.onPerformanceMode(event.target.value as PerformanceMode)
            }
          >
            {PERFORMANCE_MODES.map((mode) => (
              <option key={mode} value={mode}>
                Desempenho: {PERFORMANCE_MODE_LABELS[mode]}
              </option>
            ))}
          </Select>
          <span className="text-sm text-texto-suave">
            agora: {PERFORMANCE_TIER_LABELS[props.performanceResolved.tier]} (
            {props.performanceResolved.reason})
          </span>
        </span>
          <div className="mt-4 flex flex-wrap items-end gap-3">
            <Select
              label="Transição"
              value={settings.transitionType}
              onChange={(event) =>
                setSettings((s) => ({
                  ...s,
                  transitionType: event.target.value as TransitionType,
                }))
              }
            >
              <option value="none">Sem transição</option>
              <option value="fade">Fade</option>
              <option value="slide">Subir (slide)</option>
              <option value="zoom">Zoom suave</option>
            </Select>
            <label
              htmlFor="duracao-transicao"
              className="flex items-center gap-3 font-semibold"
            >
              Duração
              <input
                id="duracao-transicao"
                type="range"
                min={0}
                max={2000}
                step={50}
                value={settings.transitionMs}
                onChange={(event) =>
                  setSettings((s) => ({
                    ...s,
                    transitionMs: Number(event.target.value),
                  }))
                }
                className="w-36 accent-dourado"
              />
              <span className="text-texto-suave">{settings.transitionMs} ms</span>
            </label>
          </div>

          </Card>
      <DeferredMount label="Ajustes do operador" forceMount={workspaceTab === "ajustes"}>
        <OperatorSettings
          settings={settings}
          setSettings={setSettings}
          beatFlash={props.beatFlash}
          emergency={commands.emergency}
          beat={props.beat}
          referenceBpm={props.referenceBpm}
          bpmFromSong={props.bpmFromSong}
          songTitle={currentSong?.title ?? null}
          effectiveBeatsPerBar={props.effectiveBeatsPerBar}
          beatsFromSong={props.beatsFromSong}
          autoAdvanceProgress={props.autoAdvanceProgress}
          autoAdvanceEnabled={props.autoAdvanceEnabled}
          onAutoAdvanceChange={props.onAutoAdvanceChange}
          churchLogo={props.churchLogo}
          onLogoChange={props.onLogoChange}
          themeMedia={props.themeMedia}
          onThemeMediaChange={props.onThemeMediaChange}
        />
      </DeferredMount>
        </div>
        <div {...panelProps("historico")} className="operator-advanced">
          <Card>
            <CardTitle className="mb-2">Histórico da projeção</CardTitle>
          <div className="mt-5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-bold text-texto">Histórico exibido</h3>
              {history.length > 0 && (
                <Button size="sm" variant="ghost" onClick={props.onClearHistory}>
                  Limpar
                </Button>
              )}
            </div>
            {history.length === 0 ? (
              <p className="mt-2 text-sm text-texto-suave">
                Nada exibido ainda nesta sessão.
              </p>
            ) : (
              <ol className="mt-2 space-y-1.5">
                {history.map((entry) => (
                  <li
                    key={entry.id}
                    className="rounded-campo bg-superficie-fundo px-3 py-2 text-sm"
                  >
                    <span className="font-bold text-texto">{entry.label}</span>
                    {entry.detail && (
                      <span className="block truncate text-texto-suave">
                        {entry.detail}
                      </span>
                    )}
                    <span className="text-xs text-texto-suave">
                      {new Date(entry.at).toLocaleTimeString("pt-BR", {
                        hour: "2-digit",
                        minute: "2-digit",
                        second: "2-digit",
                      })}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </div>
          </Card>
        </div>
        <Card flush as="section" aria-label="Projeção ao vivo" className="operator-pane operator-live">
          <div className="operator-projection-heading flex flex-wrap items-center justify-between gap-1.5 mb-2">
            <CardTitle>Projeção</CardTitle>
            <p className="operator-output-hint text-xs text-texto-suave" title="Arraste a janela para o projetor/TV e clique nela para tela cheia. A posição fica lembrada. Gerencie retorno do palco, transmissão e celular em Saídas de projeção.">
              {CONNECTION_LABELS[connection]} · <button type="button" className="font-semibold text-dourado-luminoso underline" onClick={() => props.onWorkspaceTab("saidas")}>Gerenciar saídas</button>
            </p>
          </div>
          <div className="operator-screens">
            <section aria-label="Tela de prévia" className="operator-screen operator-screen-preview">
              <div className="operator-screen-caption">
                <span>Pré-visualização</span>
                <span className="operator-screen-status">
                  <Badge tone="dourado">Prévia</Badge>
                  {pendingPreview && <Badge tone="alerta">Diferente do telão</Badge>}
                  {commands.frozen && <Badge tone="info">Congelado</Badge>}
                </span>
              </div>
              <div className="operator-screen-frame">
                <ScreenThumbnail>
                  <Stage
                    state={{ ...previewState, animationsPaused: commands.animationsPaused }}
                    pulse={stagePulse}
                    compact
                    role="main"
                    output={settings.outputs.main}
                  />
                </ScreenThumbnail>
              </div>
            </section>
            <section aria-label="Tela ao vivo" className="operator-screen operator-screen-live">
              <div className="operator-screen-caption">
                <span>Saída do telão</span>
                <span className="operator-screen-status">
                  <Badge tone="sucesso">Ao vivo</Badge>
                  {commands.emergency ? (
                    <Badge tone="perigo">Emergência</Badge>
                  ) : (
                    <Badge tone="neutro">{DISPLAY_LABELS[commands.displayMode]}</Badge>
                  )}
                  {commands.frozen && <Badge tone="info">Congelado</Badge>}
                  {commands.animationsPaused && (
                    <Badge tone="neutro">Animações pausadas</Badge>
                  )}
                </span>
              </div>
              <div className="operator-screen-frame">
                <ScreenThumbnail>
                  <Stage state={liveState} pulse={stagePulse} compact role="main" output={settings.outputs.main} />
                </ScreenThumbnail>
              </div>
            </section>
          </div>
        </Card>
      </div>
      <Card flush as="section" aria-label="Comandos ao vivo" className="operator-live-actions" data-testid="operator-live-actions">
          <div className="operator-navigation flex flex-wrap items-center gap-2">
            <Button size="sm" onClick={props.onPrev} aria-keyshortcuts={ariaKeyShortcut(settings.shortcuts.prev)}>
              ← Anterior {kbd(settings.shortcuts.prev)}
            </Button>
            <Button variant="primary" size="sm" onClick={props.onNext} aria-keyshortcuts={ariaKeyShortcut(settings.shortcuts.next)}>
              {currentSong && !bible.projecting
                ? "Próxima frase"
                : "Próximo item"}{" "}
              → {kbd(settings.shortcuts.next)}
            </Button>
            {props.currentPlanItem?.type === "countdown" && (
              <Button size="sm" onClick={props.onRestartCountdown}>
                Reiniciar contagem
              </Button>
            )}
            {previewMode && (
              <Button
                variant="primary"
                size="sm"
                disabled={commands.frozen}
                aria-keyshortcuts={ariaKeyShortcut(settings.shortcuts.sendLive)}
                onClick={props.onSendLive}
              >
                Enviar ao vivo {kbd(settings.shortcuts.sendLive)}
              </Button>
            )}
          </div>
          <div className="operator-open-actions grid grid-cols-2 gap-1.5">
            <Button size="sm" onClick={props.onOpenProjection}>Abrir projeção</Button>
            <Button size="sm" onClick={props.onProjectInPage}>
              Projetar nesta tela
            </Button>
          </div>
          <div className="operator-live-commands grid grid-cols-2 gap-1.5 sm:grid-cols-3">
            <Button
              size="sm"
              variant="danger"
              aria-pressed={commands.emergency}
              aria-keyshortcuts={ariaKeyShortcut(settings.shortcuts.emergency)}
              onClick={() => props.onCommand("toggleEmergency")}
            >
              Emergência {kbd(settings.shortcuts.emergency)}
            </Button>
            <Button
              size="sm"
              variant={commands.displayMode === "black" ? "primary" : "secondary"}
              aria-pressed={commands.displayMode === "black"}
              aria-keyshortcuts={ariaKeyShortcut(settings.shortcuts.black)}
              onClick={() => props.onCommand("toggleBlack")}
            >
              Tela preta {kbd(settings.shortcuts.black)}
            </Button>
            <Button
              size="sm"
              variant={commands.displayMode === "logo" ? "primary" : "secondary"}
              aria-pressed={commands.displayMode === "logo"}
              aria-keyshortcuts={ariaKeyShortcut(settings.shortcuts.logo)}
              onClick={() => props.onCommand("toggleLogo")}
            >
              Logo {kbd(settings.shortcuts.logo)}
            </Button>
            <Button
              size="sm"
              variant={commands.displayMode === "hidden" ? "primary" : "secondary"}
              aria-pressed={commands.displayMode === "hidden"}
              aria-keyshortcuts={ariaKeyShortcut(settings.shortcuts.hidden)}
              onClick={() => props.onCommand("toggleHidden")}
            >
              Ocultar letras {kbd(settings.shortcuts.hidden)}
            </Button>
            <Button
              size="sm"
              variant={commands.frozen ? "primary" : "secondary"}
              aria-pressed={commands.frozen}
              aria-keyshortcuts={ariaKeyShortcut(settings.shortcuts.freeze)}
              onClick={() => props.onCommand("toggleFreeze")}
            >
              Congelar {kbd(settings.shortcuts.freeze)}
            </Button>
            <Button
              size="sm"
              variant={commands.animationsPaused ? "primary" : "secondary"}
              aria-pressed={commands.animationsPaused}
              aria-keyshortcuts={ariaKeyShortcut(settings.shortcuts.pauseAnimations)}
              onClick={() => props.onCommand("togglePauseAnimations")}
            >
              Pausar animações {kbd(settings.shortcuts.pauseAnimations)}
            </Button>
          </div>

          {previewMode && commands.frozen && (
            <p className="operator-frozen-tip text-xs font-semibold text-info-texto">
              Projeção congelada: descongele para enviar a prévia ao vivo.
            </p>
          )}

      </Card>
    </div>
  );
}
