import { normalizeOutputSettings } from "./outputs";
import { normalizeProjectionAudio } from "./beat-detector";
import {
  mergeStageProjection,
  type StageImmediate,
} from "./stage-monitor";
import { normalizeRemoteProjection } from "./remote";
import { mergeStreamProjection, type StreamImmediate } from "./stream";
import { normalizePerformanceTier } from "./performance";
import { normalizeFollowProjection } from "./follow-along";
import type {
  DisplayMode,
  OperatorMode,
  Phrase,
  OutputSettings,
  ProjectionAudio,
  PerformanceTier,
  FollowProjection,
  ProjectionState,
  RemoteProjection,
  PulseMode,
  ShortcutAction,
  ShortcutMap,
  TransitionSettings,
} from "./types";

/**
 * Lógica pura do painel profissional do operador (Fase 4 da evolução).
 *
 * Nada aqui conhece React, DOM ou armazenamento: prévia × ao vivo,
 * comandos imediatos do telão, histórico do que foi exibido, atalhos
 * personalizáveis (padrões, conflitos, resolução), validação do logo da
 * igreja e os rótulos/status dos indicadores. Tudo testável em
 * tests/operator.test.ts.
 */

// ---------------------------------------------------------------- atalhos

export const SHORTCUT_ACTIONS: readonly ShortcutAction[] = [
  "next",
  "prev",
  "sendLive",
  "emergency",
  "black",
  "logo",
  "hidden",
  "freeze",
  "pauseAnimations",
  "theme",
  "bibleSearch",
];

export const SHORTCUT_LABELS: Record<ShortcutAction, string> = {
  next: "Avançar frase",
  prev: "Voltar frase",
  sendLive: "Enviar prévia ao vivo",
  emergency: "Tela de emergência",
  black: "Tela preta",
  logo: "Logo da igreja",
  hidden: "Ocultar letras",
  freeze: "Congelar projeção",
  pauseAnimations: "Pausar animações",
  theme: "Trocar tema",
  bibleSearch: "Buscar na Bíblia",
};

/**
 * Padrões: os das Fases 0–3 continuam (espaço avança — e → também, como
 * apelido fixo enquanto "avançar" for espaço; ← volta; T tema; E
 * emergência; B Bíblia, além do Ctrl+K fixo) e os comandos novos ganham
 * teclas mnemônicas em português: Enter envia ao vivo, P tela Preta,
 * L Logo, O Ocultar, F congelar (freeze), A Animações.
 */
export const DEFAULT_SHORTCUTS: ShortcutMap = {
  next: "Space",
  prev: "ArrowLeft",
  sendLive: "Enter",
  emergency: "KeyE",
  black: "KeyP",
  logo: "KeyL",
  hidden: "KeyO",
  freeze: "KeyF",
  pauseAnimations: "KeyA",
  theme: "KeyT",
  bibleSearch: "KeyB",
};

/**
 * Teclas que nunca viram atalho: navegação do navegador/formulário,
 * modificadores sozinhos e teclas de sistema. Ctrl+K (busca na Bíblia)
 * também é fixo e não entra no mapa — atalhos personalizados valem sem
 * Ctrl/Alt/Meta, como sempre foi.
 */
const RESERVED_CODES = new Set([
  "Tab",
  "Escape",
  "CapsLock",
  "ShiftLeft",
  "ShiftRight",
  "ControlLeft",
  "ControlRight",
  "AltLeft",
  "AltRight",
  "MetaLeft",
  "MetaRight",
  "ContextMenu",
  "NumLock",
  "ScrollLock",
  "Pause",
  "PrintScreen",
  "Insert",
]);

const CODE_PATTERN =
  /^(Space|Enter|Backspace|Delete|Home|End|PageUp|PageDown|ArrowUp|ArrowDown|ArrowLeft|ArrowRight|Key[A-Z]|Digit[0-9]|Numpad[0-9]|F([1-9]|1[0-2])|Minus|Equal|BracketLeft|BracketRight|Backslash|Semicolon|Quote|Comma|Period|Slash|Backquote)$/;

export function isValidShortcutCode(code: unknown): code is string {
  return (
    typeof code === "string" &&
    code.length > 0 &&
    code.length <= 24 &&
    CODE_PATTERN.test(code) &&
    !RESERVED_CODES.has(code)
  );
}

/**
 * Mapa vindo de fora (localStorage, nuvem, backup) vira um mapa seguro:
 * campo inválido volta ao padrão da ação; tecla repetida fica com a
 * primeira ação e a seguinte volta ao padrão dela (ou fica sem atalho,
 * se o padrão também já estiver em uso). String vazia é respeitada
 * (ação sem atalho de propósito).
 */
export function normalizeShortcuts(value: unknown): ShortcutMap {
  const raw =
    value && typeof value === "object"
      ? (value as Record<string, unknown>)
      : {};
  const result = { ...DEFAULT_SHORTCUTS };
  const used = new Set<string>();
  for (const action of SHORTCUT_ACTIONS) {
    const candidate = raw[action];
    if (candidate === "") {
      result[action] = "";
      continue;
    }
    if (isValidShortcutCode(candidate) && !used.has(candidate)) {
      result[action] = candidate;
      used.add(candidate);
      continue;
    }
    const fallback = DEFAULT_SHORTCUTS[action];
    if (!used.has(fallback)) {
      result[action] = fallback;
      used.add(fallback);
    } else {
      result[action] = "";
    }
  }
  return result;
}

export type ShortcutBindingResult =
  | { ok: true; shortcuts: ShortcutMap }
  | { ok: false; error: string; conflictWith?: ShortcutAction };

/** Valida trocar o atalho de uma ação, sem aplicar nada se houver conflito. */
export function validateShortcutBinding(
  current: ShortcutMap,
  action: ShortcutAction,
  code: string,
): ShortcutBindingResult {
  if (code !== "" && !isValidShortcutCode(code)) {
    return {
      ok: false,
      error:
        "Essa tecla não pode virar atalho (reservada do navegador/sistema). Escolha outra.",
    };
  }
  if (code !== "") {
    const conflict = SHORTCUT_ACTIONS.find(
      (other) => other !== action && current[other] === code,
    );
    if (conflict) {
      return {
        ok: false,
        error: `A tecla ${shortcutLabel(code)} já está em “${SHORTCUT_LABELS[conflict]}”.`,
        conflictWith: conflict,
      };
    }
  }
  return { ok: true, shortcuts: { ...current, [action]: code } };
}

/**
 * Qual ação uma tecla dispara. Apelido histórico: → também avança,
 * enquanto "avançar" estiver no padrão (espaço) e → não tiver sido
 * atribuído a outra ação.
 */
export function resolveShortcutAction(
  shortcuts: ShortcutMap,
  code: string,
): ShortcutAction | null {
  for (const action of SHORTCUT_ACTIONS) {
    if (shortcuts[action] !== "" && shortcuts[action] === code) return action;
  }
  if (
    code === "ArrowRight" &&
    shortcuts.next === DEFAULT_SHORTCUTS.next &&
    !SHORTCUT_ACTIONS.some((action) => shortcuts[action] === "ArrowRight")
  ) {
    return "next";
  }
  return null;
}

/** Nome amigável da tecla para mostrar na tela. */
export function shortcutLabel(code: string): string {
  if (code === "") return "—";
  const known: Record<string, string> = {
    Space: "espaço",
    Enter: "Enter",
    ArrowLeft: "←",
    ArrowRight: "→",
    ArrowUp: "↑",
    ArrowDown: "↓",
    Backspace: "Backspace",
    Delete: "Delete",
    Home: "Home",
    End: "End",
    PageUp: "PgUp",
    PageDown: "PgDn",
    Minus: "-",
    Equal: "=",
    BracketLeft: "[",
    BracketRight: "]",
    Backslash: "\\",
    Semicolon: ";",
    Quote: "'",
    Comma: ",",
    Period: ".",
    Slash: "/",
    Backquote: "`",
  };
  if (known[code]) return known[code];
  if (code.startsWith("Key")) return code.slice(3);
  if (code.startsWith("Digit")) return code.slice(5);
  if (code.startsWith("Numpad")) return `Num ${code.slice(6)}`;
  return code;
}

// ------------------------------------------------------------------- logo

/** Limite do logo da igreja: 1,5 MB (cabe no navegador sem apertar o resto). */
export const MAX_LOGO_BYTES = 1.5 * 1024 * 1024;

export const LOGO_MIME_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/svg+xml",
] as const;

export type LogoValidation =
  | { ok: true }
  | { ok: false; error: string };

/** Validação pura do arquivo de logo (tipo + tamanho), antes de ler. */
export function validateChurchLogoFile(file: {
  type: string;
  size: number;
}): LogoValidation {
  if (!(LOGO_MIME_TYPES as readonly string[]).includes(file.type)) {
    return {
      ok: false,
      error: "Formato não aceito. Envie o logo em PNG, JPG, WebP ou SVG.",
    };
  }
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return { ok: false, error: "O arquivo do logo está vazio." };
  }
  if (file.size > MAX_LOGO_BYTES) {
    return {
      ok: false,
      error: `O logo tem ${(file.size / (1024 * 1024)).toFixed(1).replace(".", ",")} MB — o limite é 1,5 MB. Reduza a imagem e tente de novo.`,
    };
  }
  return { ok: true };
}

const LOGO_DATA_URL_PATTERN =
  /^data:image\/(png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/;

/** Data URL de logo aceitável (mesmos tipos; tamanho compatível com o limite). */
export function isValidLogoDataUrl(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length <= Math.ceil(MAX_LOGO_BYTES * 1.4) + 64 &&
    LOGO_DATA_URL_PATTERN.test(value)
  );
}

// ------------------------------------------------------- comandos do telão

/** Estado dos comandos imediatos (valem na hora, nos dois modos). */
export interface LiveCommands {
  emergency: boolean;
  displayMode: DisplayMode;
  frozen: boolean;
  animationsPaused: boolean;
}

export const DEFAULT_LIVE_COMMANDS: LiveCommands = {
  emergency: false,
  displayMode: "content",
  frozen: false,
  animationsPaused: false,
};

export type LiveCommand =
  | "toggleEmergency"
  | "toggleBlack"
  | "toggleLogo"
  | "toggleHidden"
  | "toggleFreeze"
  | "togglePauseAnimations"
  | "showContent";

/**
 * Aplica um comando imediato. Emergência fica por cima de tudo sem apagar
 * o displayMode de baixo (sair da emergência volta ao que estava);
 * preta/logo/ocultar são mutuamente exclusivos e apertar de novo volta
 * ao conteúdo; "showContent" (Enviar ao vivo) limpa emergência e o modo
 * de exibição, mas não descongela — congelado só sai no comando dele.
 */
export function applyLiveCommand(
  commands: LiveCommands,
  command: LiveCommand,
): LiveCommands {
  switch (command) {
    case "toggleEmergency":
      return { ...commands, emergency: !commands.emergency };
    case "toggleBlack":
      return {
        ...commands,
        emergency: false,
        displayMode: commands.displayMode === "black" ? "content" : "black",
      };
    case "toggleLogo":
      return {
        ...commands,
        emergency: false,
        displayMode: commands.displayMode === "logo" ? "content" : "logo",
      };
    case "toggleHidden":
      return {
        ...commands,
        emergency: false,
        displayMode:
          commands.displayMode === "hidden" ? "content" : "hidden",
      };
    case "toggleFreeze":
      return { ...commands, frozen: !commands.frozen };
    case "togglePauseAnimations":
      return { ...commands, animationsPaused: !commands.animationsPaused };
    case "showContent":
      return { ...commands, emergency: false, displayMode: "content" };
  }
}

// -------------------------------------------------------- prévia × ao vivo

export interface ResolveLiveInput {
  /** O que o operador está preparando (seleção, tema, transição atuais). */
  preview: ProjectionState;
  /** O que o telão mostra agora (snapshot ao vivo). */
  live: ProjectionState;
  mode: OperatorMode;
  commands: LiveCommands;
  /** Comando explícito "Enviar ao vivo" nesta resolução. */
  sendNow?: boolean;
  /** Logo guardado do operador (só entra no estado no modo logo). */
  churchLogoDataUrl?: string;
  /**
   * Configuração das saídas (Fase 7): preferência de exibição, vale na
   * hora nos dois modos e mesmo congelado — não é conteúdo.
   */
  outputs?: OutputSettings;
  /**
   * Reação ao áudio (Fase 9): preferência de exibição, vale na hora
   * nos dois modos e mesmo congelado — não é conteúdo.
   */
  audio?: ProjectionAudio;
  /**
   * Retorno do palco (Fase 11): layout/mensagem/cronômetro são comando
   * e preferência do operador — valem na hora nos dois modos e mesmo
   * congelado. O contexto do plano (próximo item, tom/BPM, estimativas)
   * continua vindo do conteúdo ao vivo.
   */
  stage?: StageImmediate;
  /**
   * Controle remoto (Fase 12): resumo de dispositivos/último comando
   * é status do operador — vale na hora nos dois modos e mesmo
   * congelado, como saídas/áudio/palco. Nunca renderizado no telão.
   */
  remote?: RemoteProjection;
  /**
   * Transmissão (Fase 13): modo/configuração e contagem da live são
   * comando do operador — valem na hora nos dois modos e mesmo
   * congelado, sem afetar telão/retorno. Os créditos seguem o
   * conteúdo ao vivo.
   */
  stream?: StreamImmediate;
  /**
   * Desempenho (Fase 18): nível resolvido neste computador — vale na
   * hora nos dois modos e mesmo congelado, como saídas/áudio.
   */
  performance?: PerformanceTier;
  /**
   * Letra no celular (D31): endereço/código do QR entre músicas —
   * status do operador, vale na hora nos dois modos e mesmo
   * congelado. Ausente = sem QR no telão (desligado ou oculto).
   */
  followAlong?: FollowProjection;
}

/** Modo da transmissão que vai valer neste estado (imediato > conteúdo). */
function nextStreamMode(
  input: ResolveLiveInput,
  content: ProjectionState,
): string {
  return input.stream?.settings.mode ?? content.stream?.settings.mode ?? "lower-third";
}

/**
 * Decide o próximo estado ao vivo a partir da prévia.
 *
 * - Congelado: o conteúdo ao vivo não muda de jeito nenhum (nem no modo
 *   direto, nem com Enviar) — só os comandos imediatos (emergência,
 *   preta/logo/ocultar, pausar) continuam valendo, porque são segurança.
 * - Modo direto ou Enviar ao vivo: o conteúdo da prévia vira o ao vivo.
 * - Modo prévia sem enviar: o conteúdo ao vivo fica como está; mexer na
 *   seleção/tema/transição da prévia não vaza para o telão.
 *
 * O logo só viaja no estado quando o telão está no modo logo.
 */
export function resolveLiveState(input: ResolveLiveInput): ProjectionState {
  const { preview, live, mode, commands } = input;
  const takePreview =
    !commands.frozen && (mode === "direct" || input.sendNow === true);
  const content = takePreview ? preview : live;
  // Fase 6: item tela-preta/logotipo do plano pede displayMode no
  // conteúdo; comando imediato do operador (preta/logo/ocultar) manda
  // por cima. Sem comando, vale o que o item pede.
  const displayMode =
    commands.displayMode !== "content"
      ? commands.displayMode
      : (content.displayMode ?? "content");
  const next: ProjectionState = {
    ...content,
    // Fase 8: tema resolvido viaja no conteúdo (v5); trocar de tema
    // na prévia só vai ao telão no direto/Enviar, como o conteúdo.
    // Fase 9: reação ao áudio é preferência de exibição (v6).
    // Fase 10: Bíblia profissional/versículo do dia no conteúdo (v7).
    // Fase 11: retorno do palco (v8) — mensagem/cronômetro imediatos,
    // contexto do conteúdo ao vivo.
    // Fase 12: resumo do controle remoto (v9) — status imediato.
    // Fase 13: transmissão (v10) — modo/contagem imediatos, créditos
    // do conteúdo ao vivo.
    // Fase 18: desempenho (v11) — nível deste computador, imediato.
    // D31: letra no celular (v12) — QR entre músicas, imediato.
    version: 12,
    // Chave presente manda (inclusive undefined = desligado, QR
    // some na hora); ausente preserva o conteúdo (chamador antigo).
    followAlong: normalizeFollowProjection(
      "followAlong" in input ? input.followAlong : content.followAlong,
    ),
    performance: normalizePerformanceTier(
      input.performance ?? content.performance,
    ),
    remote: normalizeRemoteProjection(input.remote ?? content.remote),
    stream: mergeStreamProjection(content.stream, input.stream),
    outputs: normalizeOutputSettings(input.outputs ?? content.outputs),
    audio: normalizeProjectionAudio(input.audio ?? content.audio),
    stage: mergeStageProjection(content.stage, input.stage),
    emergency: commands.emergency,
    displayMode,
    frozen: commands.frozen,
    animationsPaused: commands.animationsPaused,
    // A fonte da verdade é o logo guardado do operador: remover o logo
    // com ele no telão volta para a identidade LouvorPro na hora.
    // Fase 13: o logo também viaja para a tela de espera/aviso da
    // transmissão, sem precisar pôr o telão no modo logo.
    churchLogoDataUrl:
      displayMode === "logo" ||
      nextStreamMode(input, content) === "waiting"
        ? input.churchLogoDataUrl
        : undefined,
  };
  return next;
}

/** A prévia está diferente do conteúdo que está no telão? */
export function hasPendingPreview(
  preview: ProjectionState,
  live: ProjectionState,
): boolean {
  return (
    preview.phrase !== live.phrase ||
    preview.nextPhrase !== live.nextPhrase ||
    preview.songTitle !== live.songTitle ||
    (preview.section ?? "") !== (live.section ?? "") ||
    preview.phraseKey !== live.phraseKey ||
    preview.themeIndex !== live.themeIndex ||
    (preview.themeId ?? "") !== (live.themeId ?? "") ||
    JSON.stringify(preview.theme ?? null) !==
      JSON.stringify(live.theme ?? null) ||
    preview.wordMs !== live.wordMs ||
    JSON.stringify(preview.bible ?? null) !==
      JSON.stringify(live.bible ?? null) ||
    JSON.stringify(preview.transition ?? null) !==
      JSON.stringify(live.transition ?? null) ||
    (preview.planItemId ?? "") !== (live.planItemId ?? "") ||
    JSON.stringify(preview.planItem ?? null) !==
      JSON.stringify(live.planItem ?? null) ||
    (preview.displayMode ?? "content") !== (live.displayMode ?? "content")
  );
}

export const DEFAULT_TRANSITION: TransitionSettings = {
  type: "slide",
  durationMs: 500,
};

export function normalizeTransition(
  value: Partial<TransitionSettings> | null | undefined,
): TransitionSettings {
  const type =
    value?.type === "none" ||
    value?.type === "fade" ||
    value?.type === "slide" ||
    value?.type === "zoom"
      ? value.type
      : DEFAULT_TRANSITION.type;
  const raw = value?.durationMs;
  const durationMs =
    typeof raw === "number" && Number.isFinite(raw)
      ? Math.min(2000, Math.max(0, Math.round(raw)))
      : DEFAULT_TRANSITION.durationMs;
  return { type, durationMs };
}

// --------------------------------------------------------------- histórico

export interface LiveHistoryEntry {
  id: string;
  kind: "musica" | "biblia" | "comando" | "plano";
  label: string;
  detail?: string;
  at: number;
}

export const HISTORY_LIMIT = 30;

/**
 * Histórico do que foi exibido no telão (mais recente primeiro).
 * Repetir o mesmo item em seguida só atualiza o horário — avançar e
 * voltar na mesma frase não inunda a lista.
 */
export function pushHistory(
  history: readonly LiveHistoryEntry[],
  entry: LiveHistoryEntry,
  limit: number = HISTORY_LIMIT,
): LiveHistoryEntry[] {
  const [first, ...rest] = history;
  if (first && first.kind === entry.kind && first.label === entry.label) {
    return [{ ...first, detail: entry.detail, at: entry.at }, ...rest].slice(
      0,
      limit,
    );
  }
  return [entry, ...history].slice(0, limit);
}

/** Rótulo de histórico para um estado que acabou de ir ao vivo. */
export function historyEntryForState(
  state: ProjectionState,
  at: number,
): LiveHistoryEntry | null {
  if (state.emergency) {
    return { id: `cmd-emergencia-${at}`, kind: "comando", label: "Emergência", at };
  }
  if (state.displayMode === "black") {
    return { id: `cmd-preta-${at}`, kind: "comando", label: "Tela preta", at };
  }
  if (state.displayMode === "logo") {
    return { id: `cmd-logo-${at}`, kind: "comando", label: "Logo da igreja", at };
  }
  if (state.displayMode === "hidden") {
    return { id: `cmd-ocultar-${at}`, kind: "comando", label: "Letras ocultas", at };
  }
  if (state.bible) {
    return {
      id: `biblia-${state.bible.label}-${state.bible.pageIndex}-${at}`,
      kind: "biblia",
      label: state.bible.label,
      detail:
        state.bible.pages.length > 1
          ? `tela ${state.bible.pageIndex + 1} de ${state.bible.pages.length}`
          : undefined,
      at,
    };
  }
  if (state.planItem) {
    return {
      id: `plano-${state.planItem.itemId}-${at}`,
      kind: "plano",
      label: state.planItem.title,
      detail: state.planItem.body,
      at,
    };
  }
  if (!state.phrase && !state.songTitle) return null;
  return {
    id: `musica-${state.phraseKey}-${at}`,
    kind: "musica",
    label: state.songTitle || "Música",
    detail: state.section
      ? `${state.section} · ${state.phrase}`
      : state.phrase,
    at,
  };
}

// -------------------------------------------------------------- indicadores

export type ProjectionConnection = "conectada" | "aguardando" | "reconectando";

/** Sem ack/heartbeat há mais que isto, a projeção é dada como perdida. */
export const CONNECTION_STALE_MS = 6000;

/**
 * Status da janela de projeção a partir do último ack/heartbeat:
 * nunca ouviu nada = aguardando abrir; ouviu há pouco = conectada;
 * ouvia e parou = reconectando (fechou, travou ou perdeu o canal).
 */
export function projectionConnectionStatus(
  lastAckAt: number | null,
  now: number,
): ProjectionConnection {
  if (lastAckAt === null) return "aguardando";
  return now - lastAckAt <= CONNECTION_STALE_MS
    ? "conectada"
    : "reconectando";
}

export const CONNECTION_LABELS: Record<ProjectionConnection, string> = {
  conectada: "Projeção conectada",
  aguardando: "Aguardando projeção",
  reconectando: "Projeção reconectando…",
};

export function audioStatusLabel(input: {
  mode: PulseMode;
  micActive: boolean;
  micError: string | null;
  /** Fase 9: entrada de linha/mesa em vez de microfone. */
  inputKind?: "mic" | "line";
  /** Fase 9: BPM estimado/do metrônomo, quando houver. */
  bpm?: number | null;
}): string {
  const bpm = input.bpm ? ` · ${input.bpm} BPM` : "";
  if (input.mode === "off") return "Áudio desligado";
  if (input.mode === "demo") return bpm ? `Metrônomo${bpm}` : "Batida demo";
  const source = input.inputKind === "line" ? "Linha da mesa" : "Microfone";
  if (input.micError) return `${source} sem acesso`;
  return input.micActive
    ? `${source} ouvindo${bpm}`
    : `Aguardando ${source.toLowerCase()}`;
}

/** Seções da música (Verso, Refrão…) com a primeira frase de cada uma. */
export interface SectionJump {
  section: string;
  firstIndex: number;
  count: number;
}

export function sectionJumps(phrases: readonly Phrase[]): SectionJump[] {
  const jumps: SectionJump[] = [];
  phrases.forEach((phrase, index) => {
    const section = phrase.section?.trim();
    if (!section) return;
    const last = jumps[jumps.length - 1];
    if (last && last.section === section) {
      last.count += 1;
    } else {
      jumps.push({ section, firstIndex: index, count: 1 });
    }
  });
  return jumps;
}
