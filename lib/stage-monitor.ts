import { newId } from "./lyrics";
import type {
  OutputRole,
  ProjectionState,
  ServiceTimerState,
  StageLayout,
  StageMessage,
  StageMonitorSettings,
  StageProjection,
} from "./types";

/**
 * Monitor de retorno do palco profissional (Fase 11 da evolução,
 * decisão D20) — lógica pura.
 *
 * O retorno (/projecao/palco) é para a banda ler de longe, no escuro,
 * sem distrair a congregação: frase atual grande, próxima em destaque,
 * seção atual/próxima, próximo item do plano, tom/BPM, referência
 * bíblica atual/próxima, relógio, cronômetro do culto e do item (com
 * estimativas do plano), contagem regressiva e avisos exclusivos do
 * operador.
 *
 * Regras que moram aqui e são testadas (tests/stage-monitor.test.ts):
 * - mensagem do palco só é entregue à saída palco
 *   (`stageMessageForRole`) — telão/transmissão/celular nunca veem;
 * - mensagem expira sozinha pelo timestamp (`expiresAt`), sem travar;
 * - cronômetro é por timestamp (acumulado + trecho atual), então
 *   operador e retorno contam igual mesmo abrindo a janela depois;
 * - configuração/mensagens prontas com clamp e migração tolerante:
 *   dado antigo/corrompido ganha padrão campo a campo, sem apagar o
 *   restante das preferências.
 *
 * Nada aqui conhece React/DOM/relógio sem receber o instante.
 */

// ------------------------------------------------------------------ layouts

export const STAGE_LAYOUTS: readonly StageLayout[] = [
  "letra",
  "letra-relogio",
  "relogio",
  "grade",
];

export const STAGE_LAYOUT_LABELS: Record<StageLayout, string> = {
  letra: "Letra grande",
  "letra-relogio": "Letra + relógio",
  relogio: "Só relógio e cronômetro",
  grade: "Grade de informações",
};

export const STAGE_LAYOUT_DESCRIPTIONS: Record<StageLayout, string> = {
  letra:
    "Frase atual enorme e próxima frase em destaque, com seção, tom/BPM e próximo item no rodapé.",
  "letra-relogio":
    "Letra atual e próxima, com relógio e cronômetro do culto sempre visíveis.",
  relogio:
    "Relógio gigante e cronômetro do culto/item — para pregação, ceia e momentos sem letra.",
  grade:
    "Tudo numa grade: frase, próxima, seção, tom/BPM, relógio, cronômetro, próximo item e referência bíblica.",
};

export function isStageLayout(value: unknown): value is StageLayout {
  return (
    value === "letra" ||
    value === "letra-relogio" ||
    value === "relogio" ||
    value === "grade"
  );
}

// ------------------------------------------------------- configuração salva

export const STAGE_MONITOR_LIMITS = {
  messageDurationSec: { min: 5, max: 300 },
  quickMessages: { maxItems: 24, maxLength: 120 },
  messageText: { maxLength: 240 },
} as const;

/**
 * Mensagens prontas de fábrica: as que o operador mais precisa mandar
 * para a banda sem digitar no meio do louvor. Editáveis e salvas.
 */
export const DEFAULT_QUICK_MESSAGES: readonly string[] = [
  "Repete o refrão",
  "Última vez",
  "Prepara a ceia",
  "Sobe o tom",
  "Encerra suave",
  "Só a banda",
  "Congregação canta",
  "Aguarda o ministro",
];

export function defaultStageMonitorSettings(): StageMonitorSettings {
  return {
    layout: "letra",
    messageDurationSec: 30,
    quickMessages: [...DEFAULT_QUICK_MESSAGES],
    showClock: true,
    showTimer: true,
    showNextItem: true,
    showKeyBpm: true,
    showSection: true,
    overtimeAlert: true,
    // D34: cifra no retorno ligada; transposição zerada.
    showChords: true,
    chordTranspose: 0,
  };
}

function clampNumber(
  value: unknown,
  fallback: number,
  min: number,
  max: number,
  integer = false,
): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  const clamped = Math.min(max, Math.max(min, value));
  return integer ? Math.round(clamped) : clamped;
}

function boolOr(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

/**
 * Mensagens prontas saneadas: texto aparado, sem vazias nem repetidas
 * (ignorando caixa), com teto de itens/tamanho. Lista vazia informada
 * de propósito é respeitada (o operador pode apagar todas); lista
 * ausente/quebrada ganha as de fábrica na migração.
 */
export function normalizeQuickMessages(value: unknown): string[] {
  if (!Array.isArray(value)) return [...DEFAULT_QUICK_MESSAGES];
  const seen = new Set<string>();
  const list: string[] = [];
  for (const item of value) {
    if (typeof item !== "string") continue;
    const cleaned = item.trim().slice(0, STAGE_MONITOR_LIMITS.quickMessages.maxLength);
    if (!cleaned || seen.has(cleaned.toLowerCase())) continue;
    seen.add(cleaned.toLowerCase());
    list.push(cleaned);
    if (list.length >= STAGE_MONITOR_LIMITS.quickMessages.maxItems) break;
  }
  return list;
}

/**
 * Configuração do retorno vinda de fora (local, backup, nuvem, aba
 * antiga) vira configuração segura campo a campo — migração sem perda
 * do restante das preferências.
 */
export function normalizeStageMonitorSettings(
  value: unknown,
  defaults: StageMonitorSettings = defaultStageMonitorSettings(),
): StageMonitorSettings {
  const raw =
    value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  return {
    layout: isStageLayout(raw.layout) ? raw.layout : defaults.layout,
    messageDurationSec: clampNumber(
      raw.messageDurationSec,
      defaults.messageDurationSec,
      STAGE_MONITOR_LIMITS.messageDurationSec.min,
      STAGE_MONITOR_LIMITS.messageDurationSec.max,
      true,
    ),
    quickMessages:
      raw.quickMessages === undefined
        ? [...defaults.quickMessages]
        : normalizeQuickMessages(raw.quickMessages),
    showClock: boolOr(raw.showClock, defaults.showClock),
    showTimer: boolOr(raw.showTimer, defaults.showTimer),
    showNextItem: boolOr(raw.showNextItem, defaults.showNextItem),
    showKeyBpm: boolOr(raw.showKeyBpm, defaults.showKeyBpm),
    showSection: boolOr(raw.showSection, defaults.showSection),
    overtimeAlert: boolOr(raw.overtimeAlert, defaults.overtimeAlert),
    showChords: boolOr(raw.showChords, defaults.showChords ?? true),
    chordTranspose: clampNumber(
      raw.chordTranspose,
      defaults.chordTranspose ?? 0,
      -11,
      11,
      true,
    ),
  };
}

/** Troca parte da configuração do retorno, já saneada (uso da interface). */
export function withStageMonitorSettings(
  settings: StageMonitorSettings,
  patch: Partial<StageMonitorSettings>,
): StageMonitorSettings {
  return normalizeStageMonitorSettings({ ...settings, ...patch }, settings);
}

// ------------------------------------------------- mensagem exclusiva do palco

/**
 * Cria o aviso do operador para o palco. Texto vazio não vira aviso;
 * a duração é clampada para a faixa configurável e a expiração é um
 * timestamp absoluto — a janela do palco esconde sozinha ao vencer,
 * mesmo se o operador fechar a aba.
 */
export function createStageMessage(
  text: string,
  now: number,
  durationSec: number,
): StageMessage | null {
  const cleaned = text.trim().slice(0, STAGE_MONITOR_LIMITS.messageText.maxLength);
  if (!cleaned) return null;
  const duration = clampNumber(
    durationSec,
    30,
    STAGE_MONITOR_LIMITS.messageDurationSec.min,
    STAGE_MONITOR_LIMITS.messageDurationSec.max,
    true,
  );
  const sentAt = Number.isFinite(now) && now > 0 ? now : Date.now();
  return {
    id: newId("palco"),
    text: cleaned,
    sentAt,
    expiresAt: sentAt + duration * 1000,
  };
}

/** Mensagem vinda de fora saneada; inválida/expirada demais = ausente. */
export function normalizeStageMessage(value: unknown): StageMessage | undefined {
  if (!value || typeof value !== "object") return undefined;
  const raw = value as Record<string, unknown>;
  if (
    typeof raw.text !== "string" ||
    !raw.text.trim() ||
    typeof raw.sentAt !== "number" ||
    !Number.isFinite(raw.sentAt) ||
    raw.sentAt < 0 ||
    typeof raw.expiresAt !== "number" ||
    !Number.isFinite(raw.expiresAt) ||
    raw.expiresAt <= raw.sentAt
  ) {
    return undefined;
  }
  // Teto de segurança: nenhum aviso fica mais de 5 min em destaque,
  // mesmo vindo de um estado adulterado.
  const maxExpiresAt =
    raw.sentAt + STAGE_MONITOR_LIMITS.messageDurationSec.max * 1000;
  return {
    id:
      typeof raw.id === "string" && raw.id.length > 0
        ? raw.id.slice(0, 120)
        : "palco",
    text: raw.text.trim().slice(0, STAGE_MONITOR_LIMITS.messageText.maxLength),
    sentAt: raw.sentAt,
    expiresAt: Math.min(raw.expiresAt, maxExpiresAt),
  };
}

/** Aviso ainda em destaque neste instante? Expirou, some sem travar. */
export function activeStageMessage(
  message: StageMessage | undefined | null,
  now: number,
): StageMessage | null {
  if (!message) return null;
  return now < message.expiresAt ? message : null;
}

/** Segundos restantes do aviso (0 quando expirado), para o operador. */
export function stageMessageRemainingSec(
  message: StageMessage | undefined | null,
  now: number,
): number {
  if (!message) return 0;
  return Math.max(0, Math.ceil((message.expiresAt - now) / 1000));
}

/**
 * ISOLAMENTO (regra da Fase 11): a mensagem do palco só é entregue à
 * saída palco. Telão principal, transmissão e celular recebem sempre
 * `null`, mesmo que o estado carregue a mensagem — é a única porta de
 * leitura da apresentação, e o teste trava essa regra.
 */
export function stageMessageForRole(
  state: Pick<ProjectionState, "stage">,
  role: OutputRole,
  now: number,
): StageMessage | null {
  if (role !== "stage") return null;
  return activeStageMessage(state.stage?.message, now);
}

/**
 * D34: porta única da cifra — só a saída palco recebe a linha de
 * cifra (atual/próxima). Telão, transmissão e celular retornam null
 * sempre, como a mensagem exclusiva do palco (D20).
 */
export function chordLineForRole(
  state: Pick<ProjectionState, "stage">,
  role: OutputRole,
): { current?: string; next?: string } | null {
  if (role !== "stage") return null;
  const stage = normalizeStageProjection(state.stage);
  if (!stage.chordLine && !stage.nextChordLine) return null;
  return { current: stage.chordLine, next: stage.nextChordLine };
}

// -------------------------------------------------------- cronômetro do culto

export const IDLE_SERVICE_TIMER: ServiceTimerState = {
  status: "idle",
  accumulatedMs: 0,
  itemAccumulatedMs: 0,
};

function safeMs(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? Math.min(value, 24 * 60 * 60 * 1000)
    : 0;
}

function safeEpoch(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? value
    : undefined;
}

/** Cronômetro vindo de fora saneado; quebrado vira parado/zerado. */
export function normalizeServiceTimer(
  value: unknown,
): ServiceTimerState | undefined {
  if (!value || typeof value !== "object") return undefined;
  const raw = value as Record<string, unknown>;
  const status =
    raw.status === "running" || raw.status === "paused" ? raw.status : "idle";
  const runningSince = status === "running" ? safeEpoch(raw.runningSince) : undefined;
  const itemRunningSince =
    status === "running" ? safeEpoch(raw.itemRunningSince) : undefined;
  return {
    // Rodando sem timestamp de início não conta: vira pausado seguro.
    status: status === "running" && !runningSince ? "paused" : status,
    accumulatedMs: safeMs(raw.accumulatedMs),
    runningSince,
    itemId:
      typeof raw.itemId === "string" && raw.itemId.length > 0
        ? raw.itemId.slice(0, 120)
        : undefined,
    itemAccumulatedMs: safeMs(raw.itemAccumulatedMs),
    itemRunningSince,
  };
}

/** Inicia (ou retoma) o cronômetro do culto e do item atual. */
export function startServiceTimer(
  timer: ServiceTimerState,
  now: number,
  itemId?: string,
): ServiceTimerState {
  if (timer.status === "running") return syncTimerItem(timer, itemId, now);
  return {
    status: "running",
    accumulatedMs: timer.accumulatedMs,
    runningSince: now,
    itemId: itemId ?? timer.itemId,
    itemAccumulatedMs:
      itemId !== undefined && itemId !== timer.itemId
        ? 0
        : timer.itemAccumulatedMs,
    itemRunningSince: now,
  };
}

/** Pausa congelando o decorrido dos dois cronômetros neste instante. */
export function pauseServiceTimer(
  timer: ServiceTimerState,
  now: number,
): ServiceTimerState {
  if (timer.status !== "running") return timer;
  return {
    status: "paused",
    accumulatedMs: serviceElapsedMs(timer, now),
    itemId: timer.itemId,
    itemAccumulatedMs: itemElapsedMs(timer, now),
  };
}

/** Zera culto e item (volta ao parado). */
export function resetServiceTimer(itemId?: string): ServiceTimerState {
  return { ...IDLE_SERVICE_TIMER, itemId };
}

/**
 * O item ao vivo mudou: o cronômetro do item recomeça do zero (o do
 * culto continua). Pausado, só troca o item e zera o acumulado dele;
 * parado, apenas registra qual item está na tela.
 */
export function syncTimerItem(
  timer: ServiceTimerState,
  itemId: string | undefined,
  now: number,
): ServiceTimerState {
  if (timer.itemId === itemId) return timer;
  if (timer.status === "running") {
    return {
      ...timer,
      itemId,
      itemAccumulatedMs: 0,
      itemRunningSince: now,
    };
  }
  return { ...timer, itemId, itemAccumulatedMs: 0, itemRunningSince: undefined };
}

/** Tempo decorrido do culto em ms, derivado do timestamp. */
export function serviceElapsedMs(timer: ServiceTimerState, now: number): number {
  const running =
    timer.status === "running" && timer.runningSince
      ? Math.max(0, now - timer.runningSince)
      : 0;
  return timer.accumulatedMs + running;
}

/** Tempo decorrido do item atual em ms, derivado do timestamp. */
export function itemElapsedMs(timer: ServiceTimerState, now: number): number {
  const running =
    timer.status === "running" && timer.itemRunningSince
      ? Math.max(0, now - timer.itemRunningSince)
      : 0;
  return timer.itemAccumulatedMs + running;
}

/**
 * Estouro de tempo: decorrido passou da estimativa do plano.
 * Sem estimativa (0/ausente) nunca estoura — nada é inventado.
 */
export function isOvertime(elapsedMs: number, estimatedSec?: number): boolean {
  if (!estimatedSec || estimatedSec <= 0) return false;
  return elapsedMs > estimatedSec * 1000;
}

/** "04:59" abaixo de 1h; "1:04:59" acima. Nunca negativo. */
export function formatElapsed(totalMs: number): string {
  const safe = Math.max(0, Math.floor(totalMs / 1000));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  const mm = String(minutes).padStart(2, "0");
  const ss = String(seconds).padStart(2, "0");
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** Estimativa legível curta: "de 45:00" / "de 1:20:00"; sem estimativa, "". */
export function formatEstimate(estimatedSec?: number): string {
  if (!estimatedSec || estimatedSec <= 0) return "";
  return `de ${formatElapsed(estimatedSec * 1000)}`;
}

// ------------------------------------------- estado do palco na projeção (v8)

function optionalText(value: unknown, max: number): string | undefined {
  if (typeof value !== "string") return undefined;
  const cleaned = value.trim().slice(0, max);
  return cleaned ? cleaned : undefined;
}

function optionalPositiveInt(
  value: unknown,
  min: number,
  max: number,
): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
  const rounded = Math.round(value);
  return rounded >= min && rounded <= max ? rounded : undefined;
}

/**
 * Bloco `stage` do estado da projeção vindo de fora, saneado campo a
 * campo. Ausente (estado v1–v7) ganha o padrão seguro — letra grande,
 * sem mensagem e cronômetro parado — para o retorno abrir igual.
 */
export function normalizeStageProjection(value: unknown): StageProjection {
  const defaults = defaultStageMonitorSettings();
  const raw =
    value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  return {
    layout: isStageLayout(raw.layout) ? raw.layout : defaults.layout,
    showClock: boolOr(raw.showClock, defaults.showClock),
    showTimer: boolOr(raw.showTimer, defaults.showTimer),
    showNextItem: boolOr(raw.showNextItem, defaults.showNextItem),
    showKeyBpm: boolOr(raw.showKeyBpm, defaults.showKeyBpm),
    showSection: boolOr(raw.showSection, defaults.showSection),
    overtimeAlert: boolOr(raw.overtimeAlert, defaults.overtimeAlert),
    message: normalizeStageMessage(raw.message),
    timer: normalizeServiceTimer(raw.timer),
    nextSection: optionalText(raw.nextSection, 200),
    currentItemTitle: optionalText(raw.currentItemTitle, 500),
    nextItemTitle: optionalText(raw.nextItemTitle, 500),
    nextItemKind: optionalText(raw.nextItemKind, 120),
    musicalKey: optionalText(raw.musicalKey, 20),
    bpm: optionalPositiveInt(raw.bpm, 20, 300),
    bibleReference: optionalText(raw.bibleReference, 200),
    bibleNextReference: optionalText(raw.bibleNextReference, 200),
    countdownEndsAt: safeEpoch(raw.countdownEndsAt),
    estimatedItemSec: optionalPositiveInt(raw.estimatedItemSec, 0, 86400),
    estimatedTotalSec: optionalPositiveInt(raw.estimatedTotalSec, 0, 86400),
    // D34: cifra só no retorno; saneada como texto comum.
    chordLine: optionalText(raw.chordLine, 2000),
    nextChordLine: optionalText(raw.nextChordLine, 2000),
    displayKey: optionalText(raw.displayKey, 20),
  };
}

/**
 * Parte imediata do bloco do palco (layout/toggles da configuração,
 * mensagem e cronômetro do operador): vale na hora nos dois modos e
 * mesmo congelado, como as saídas/áudio — não é conteúdo do telão.
 * O contexto do plano continua vindo do conteúdo ao vivo.
 */
export interface StageImmediate {
  settings: StageMonitorSettings;
  message?: StageMessage;
  timer?: ServiceTimerState;
}

export function mergeStageProjection(
  content: StageProjection | undefined,
  immediate: StageImmediate | undefined,
): StageProjection {
  const base = normalizeStageProjection(content);
  if (!immediate) return base;
  const settings = normalizeStageMonitorSettings(immediate.settings);
  return {
    ...base,
    layout: settings.layout,
    showClock: settings.showClock,
    showTimer: settings.showTimer,
    showNextItem: settings.showNextItem,
    showKeyBpm: settings.showKeyBpm,
    showSection: settings.showSection,
    overtimeAlert: settings.overtimeAlert,
    message: normalizeStageMessage(immediate.message),
    timer: normalizeServiceTimer(immediate.timer),
  };
}
