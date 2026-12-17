import type {
  BibleProjection,
  DisplayMode,
  OutputAlign,
  OutputBackground,
  PlanProjection,
  ProjectionState,
  StreamAnchor,
  StreamAnimation,
  StreamBarBackground,
  StreamCredits,
  StreamMode,
  StreamNoticeStyle,
  StreamPreviewScene,
  StreamProjection,
  StreamSafePreset,
  StreamSettings,
  ThemeFontFamily,
  VerseOfDayProjection,
} from "./types";

/**
 * Transmissão e streaming profissional (Fase 13 da evolução, decisão
 * D22) — lógica pura.
 *
 * Modos da live (lower-third, tela cheia com tema, versículo em
 * destaque, aviso/contagem, tela de espera), lower-third configurável
 * (posição/largura/altura/fundo/opacidade/borda/sombra/fonte),
 * créditos da música e referência bíblica, áreas seguras por
 * plataforma (YouTube/Shorts/Instagram/TikTok) e o modelo de
 * visualização isolado da transmissão.
 *
 * Nada aqui conhece React/DOM: quem desenha é
 * components/projection/StreamStage e quem configura é o painel do
 * operador. A integração com OBS Studio/vMix é por captura de
 * janela/navegador (guia no USER_GUIDE) — sem plugin proprietário,
 * sem serviço pago, sem credencial.
 *
 * Isolamento por construção: `streamViewModel` monta, a partir do
 * estado ao vivo, SOMENTE o que a live pode ver. Mensagem do palco,
 * histórico, resumo do remoto, erro técnico e controles nem entram
 * no objeto — não há campo para eles vazarem (testado).
 */

// ------------------------------------------------------------------ modos

export const STREAM_MODES: readonly StreamMode[] = [
  "lower-third",
  "fullscreen",
  "verse",
  "notice",
  "waiting",
];

export const STREAM_MODE_LABELS: Record<StreamMode, string> = {
  "lower-third": "Só letra (lower-third)",
  fullscreen: "Letra + fundo do tema (tela cheia)",
  verse: "Versículo em destaque",
  notice: "Aviso / contagem da live",
  waiting: "Tela de espera (logo e relógio)",
};

export const STREAM_MODE_DESCRIPTIONS: Record<StreamMode, string> = {
  "lower-third":
    "Faixa de letra sobre o vídeo da câmera — o modo clássico da live com banda aparecendo.",
  fullscreen:
    "Letra em tela cheia com o fundo do tema, para live sem câmera ou momento só de letra.",
  verse:
    "Versículo grande em tela cheia com o tema; sem versículo ao vivo, mostra a letra em tela cheia.",
  notice:
    "Aviso para quem assiste (intervalo, retorno, recado) com contagem opcional.",
  waiting:
    "Antes de começar: logo da igreja, título, relógio e contagem para o início da live.",
};

export function isStreamMode(value: unknown): value is StreamMode {
  return (
    value === "lower-third" ||
    value === "fullscreen" ||
    value === "verse" ||
    value === "notice" ||
    value === "waiting"
  );
}

// ------------------------------------------------------- configuração padrão

export const STREAM_LIMITS = {
  widthPercent: { min: 40, max: 100 },
  heightPercent: { min: 8, max: 45 },
  marginPercent: { min: 0, max: 20 },
  barOpacity: { min: 0, max: 1 },
  borderWidthPx: { min: 0, max: 6 },
  shadowStrength: { min: 0, max: 1 },
  cornerRadiusPx: { min: 0, max: 48 },
  fontScale: { min: 0.5, max: 2 },
  fontWeight: { min: 400, max: 900 },
  animationMs: { min: 0, max: 1200 },
  countdownMinutes: { min: 1, max: 120 },
} as const;

/**
 * Padrão da transmissão: o lower-third que já existia desde a Fase 7
 * (faixa escura translúcida na base, letra branca em caixa alta,
 * título da música visível), agora configurável — quem já capturava
 * a janela não percebe mudança até mexer nas opções.
 */
export function defaultStreamSettings(): StreamSettings {
  return {
    mode: "lower-third",
    anchor: "bottom-center",
    widthPercent: 92,
    heightPercent: 18,
    marginXPercent: 4,
    marginYPercent: 4,
    barBackground: "solid",
    barColor: "#0b1020",
    barOpacity: 0.55,
    textColor: "#ffffff",
    accentColor: "#fde68a",
    borderEnabled: false,
    borderColor: "#fde68a",
    borderWidthPx: 1,
    shadowStrength: 0.8,
    cornerRadiusPx: 16,
    fontFamily: "archivo",
    fontScale: 1,
    fontWeight: 800,
    uppercase: true,
    align: "center",
    showSongTitle: true,
    showComposers: true,
    showBibleReference: true,
    animation: "fade",
    animationMs: 350,
    noticeStyle: "overlay",
    noticeTitle: "Aviso",
    noticeMessage: "Voltamos já.",
    waitingTitle: "Culto ao vivo",
    waitingMessage: "Começamos em breve.",
    showWaitingClock: true,
    countdownMinutes: 5,
    safePreset: "youtube",
    showSafeGuides: false,
    previewScene: "palco",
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

function pick<T extends string>(
  value: unknown,
  allowed: readonly T[],
  fallback: T,
): T {
  return typeof value === "string" && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

function boolOr(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

/** Cor hex #rgb/#rrggbb saneada (minúsculas); inválida volta ao padrão. */
export function normalizeStreamColor(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;
  const cleaned = value.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(cleaned)) return cleaned;
  if (/^#[0-9a-f]{3}$/.test(cleaned)) {
    return `#${cleaned[1]}${cleaned[1]}${cleaned[2]}${cleaned[2]}${cleaned[3]}${cleaned[3]}`;
  }
  return fallback;
}

function cleanText(value: unknown, fallback: string, max: number): string {
  // Ausente/tipo errado = padrão; texto vazio informado é respeitado
  // (o operador pode apagar o aviso/título se quiser).
  if (typeof value !== "string") return fallback;
  return value.trim().slice(0, max);
}

const ANCHORS: readonly StreamAnchor[] = [
  "bottom-left",
  "bottom-center",
  "bottom-right",
  "top-left",
  "top-center",
  "top-right",
];
const BAR_BACKGROUNDS: readonly StreamBarBackground[] = [
  "solid",
  "transparent",
  "chroma-green",
  "chroma-magenta",
  "chroma-blue",
];
const ANIMATIONS: readonly StreamAnimation[] = [
  "none",
  "fade",
  "slide-up",
  "slide-down",
];
const NOTICE_STYLES: readonly StreamNoticeStyle[] = ["overlay", "fullscreen"];
const SAFE_PRESETS: readonly StreamSafePreset[] = [
  "none",
  "youtube",
  "youtube-shorts",
  "instagram",
  "tiktok",
];
const PREVIEW_SCENES: readonly StreamPreviewScene[] = [
  "palco",
  "claro",
  "escuro",
  "grade",
];
const FONT_FAMILIES: readonly ThemeFontFamily[] = [
  "archivo",
  "sistema",
  "serifada",
  "mono",
];
const ALIGNS: readonly OutputAlign[] = ["left", "center", "right"];

/**
 * Configuração da transmissão vinda de fora (local, backup, nuvem,
 * estado da projeção) vira configuração segura campo a campo: valor
 * inválido volta ao padrão daquele campo, sem perder os demais.
 * Preferência antiga (sem `stream`) ganha os padrões — migração sem
 * perda do restante.
 */
export function normalizeStreamSettings(
  value: unknown,
  defaults: StreamSettings = defaultStreamSettings(),
): StreamSettings {
  const raw =
    value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  return {
    mode: pick(raw.mode, STREAM_MODES, defaults.mode),
    anchor: pick(raw.anchor, ANCHORS, defaults.anchor),
    widthPercent: clampNumber(
      raw.widthPercent,
      defaults.widthPercent,
      STREAM_LIMITS.widthPercent.min,
      STREAM_LIMITS.widthPercent.max,
    ),
    heightPercent: clampNumber(
      raw.heightPercent,
      defaults.heightPercent,
      STREAM_LIMITS.heightPercent.min,
      STREAM_LIMITS.heightPercent.max,
    ),
    marginXPercent: clampNumber(
      raw.marginXPercent,
      defaults.marginXPercent,
      STREAM_LIMITS.marginPercent.min,
      STREAM_LIMITS.marginPercent.max,
    ),
    marginYPercent: clampNumber(
      raw.marginYPercent,
      defaults.marginYPercent,
      STREAM_LIMITS.marginPercent.min,
      STREAM_LIMITS.marginPercent.max,
    ),
    barBackground: pick(raw.barBackground, BAR_BACKGROUNDS, defaults.barBackground),
    barColor: normalizeStreamColor(raw.barColor, defaults.barColor),
    barOpacity: clampNumber(
      raw.barOpacity,
      defaults.barOpacity,
      STREAM_LIMITS.barOpacity.min,
      STREAM_LIMITS.barOpacity.max,
    ),
    textColor: normalizeStreamColor(raw.textColor, defaults.textColor),
    accentColor: normalizeStreamColor(raw.accentColor, defaults.accentColor),
    borderEnabled: boolOr(raw.borderEnabled, defaults.borderEnabled),
    borderColor: normalizeStreamColor(raw.borderColor, defaults.borderColor),
    borderWidthPx: clampNumber(
      raw.borderWidthPx,
      defaults.borderWidthPx,
      STREAM_LIMITS.borderWidthPx.min,
      STREAM_LIMITS.borderWidthPx.max,
    ),
    shadowStrength: clampNumber(
      raw.shadowStrength,
      defaults.shadowStrength,
      STREAM_LIMITS.shadowStrength.min,
      STREAM_LIMITS.shadowStrength.max,
    ),
    cornerRadiusPx: clampNumber(
      raw.cornerRadiusPx,
      defaults.cornerRadiusPx,
      STREAM_LIMITS.cornerRadiusPx.min,
      STREAM_LIMITS.cornerRadiusPx.max,
      true,
    ),
    fontFamily: pick(raw.fontFamily, FONT_FAMILIES, defaults.fontFamily),
    fontScale: clampNumber(
      raw.fontScale,
      defaults.fontScale,
      STREAM_LIMITS.fontScale.min,
      STREAM_LIMITS.fontScale.max,
    ),
    fontWeight: clampNumber(
      raw.fontWeight,
      defaults.fontWeight,
      STREAM_LIMITS.fontWeight.min,
      STREAM_LIMITS.fontWeight.max,
      true,
    ),
    uppercase: boolOr(raw.uppercase, defaults.uppercase),
    align: pick(raw.align, ALIGNS, defaults.align),
    showSongTitle: boolOr(raw.showSongTitle, defaults.showSongTitle),
    showComposers: boolOr(raw.showComposers, defaults.showComposers),
    showBibleReference: boolOr(
      raw.showBibleReference,
      defaults.showBibleReference,
    ),
    animation: pick(raw.animation, ANIMATIONS, defaults.animation),
    animationMs: clampNumber(
      raw.animationMs,
      defaults.animationMs,
      STREAM_LIMITS.animationMs.min,
      STREAM_LIMITS.animationMs.max,
      true,
    ),
    noticeStyle: pick(raw.noticeStyle, NOTICE_STYLES, defaults.noticeStyle),
    noticeTitle: cleanText(raw.noticeTitle, defaults.noticeTitle, 120),
    noticeMessage: cleanText(raw.noticeMessage, defaults.noticeMessage, 500),
    waitingTitle: cleanText(raw.waitingTitle, defaults.waitingTitle, 120),
    waitingMessage: cleanText(
      raw.waitingMessage,
      defaults.waitingMessage,
      500,
    ),
    showWaitingClock: boolOr(raw.showWaitingClock, defaults.showWaitingClock),
    countdownMinutes: clampNumber(
      raw.countdownMinutes,
      defaults.countdownMinutes,
      STREAM_LIMITS.countdownMinutes.min,
      STREAM_LIMITS.countdownMinutes.max,
      true,
    ),
    safePreset: pick(raw.safePreset, SAFE_PRESETS, defaults.safePreset),
    showSafeGuides: boolOr(raw.showSafeGuides, defaults.showSafeGuides),
    previewScene: pick(raw.previewScene, PREVIEW_SCENES, defaults.previewScene),
  };
}

/** Troca campos da transmissão, já saneados (uso da interface). */
export function withStreamSettings(
  settings: StreamSettings,
  patch: Partial<StreamSettings>,
): StreamSettings {
  return normalizeStreamSettings({ ...settings, ...patch }, settings);
}

// ------------------------------------------------------------- fundo/chroma

/** Cor sólida de cada chroma (a mesma da saída, lib/outputs.ts). */
export const STREAM_CHROMA_COLORS: Record<
  "chroma-green" | "chroma-magenta" | "chroma-blue",
  string
> = {
  "chroma-green": "#00b140",
  "chroma-magenta": "#ff00ff",
  "chroma-blue": "#0000ff",
};

/** Hex + opacidade → rgba() para o fundo sólido da faixa. */
export function streamBarCss(settings: StreamSettings): string {
  switch (settings.barBackground) {
    case "transparent":
      return "transparent";
    case "chroma-green":
    case "chroma-magenta":
    case "chroma-blue":
      return STREAM_CHROMA_COLORS[settings.barBackground];
    case "solid": {
      const hex = settings.barColor;
      const r = parseInt(hex.slice(1, 3), 16);
      const g = parseInt(hex.slice(3, 5), 16);
      const b = parseInt(hex.slice(5, 7), 16);
      return `rgba(${r}, ${g}, ${b}, ${settings.barOpacity})`;
    }
  }
}

/**
 * Fundo da PÁGINA da transmissão conforme o modo: lower-third/aviso
 * sobre o vídeo seguem o fundo configurado da saída (transparente/
 * chroma/tema); tela cheia, versículo e espera sempre mostram o tema
 * (é o ponto desses modos — live sem câmera não fica transparente).
 */
export function streamPageBackground(input: {
  mode: StreamMode;
  noticeStyle: StreamNoticeStyle;
  outputBackground: OutputBackground;
}): "theme" | "transparent" | "chroma-green" | "chroma-magenta" | "chroma-blue" {
  const overlay =
    input.mode === "lower-third" ||
    (input.mode === "notice" && input.noticeStyle === "overlay");
  if (!overlay) return "theme";
  return input.outputBackground;
}

// ------------------------------------------------------- geometria da faixa

export interface StreamBarBox {
  /** Distâncias às bordas da caixa, em % (para posicionar via CSS). */
  leftPercent: number;
  topPercent: number;
  widthPercent: number;
  minHeightPercent: number;
}

/**
 * Caixa da faixa do lower-third dentro da caixa da transmissão:
 * largura/altura/margens configuradas, ancorada no canto escolhido e
 * sempre cabendo dentro da caixa (margem + largura nunca estouram).
 */
export function lowerThirdBox(settings: StreamSettings): StreamBarBox {
  const width = Math.min(
    settings.widthPercent,
    100 - settings.marginXPercent * 2,
  );
  const safeWidth = Math.max(10, width);
  const horizontal = settings.anchor.endsWith("left")
    ? settings.marginXPercent
    : settings.anchor.endsWith("right")
      ? 100 - settings.marginXPercent - safeWidth
      : (100 - safeWidth) / 2;
  const vertical = settings.anchor.startsWith("top")
    ? settings.marginYPercent
    : 100 - settings.marginYPercent - settings.heightPercent;
  return {
    leftPercent: Math.max(0, Math.min(100 - safeWidth, horizontal)),
    topPercent: Math.max(
      0,
      Math.min(100 - settings.heightPercent, vertical),
    ),
    widthPercent: safeWidth,
    minHeightPercent: settings.heightPercent,
  };
}

// ------------------------------------------------------------ áreas seguras

export interface SafeInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface StreamSafePresetInfo {
  id: StreamSafePreset;
  label: string;
  /** Proporção sugerida da saída para esta plataforma. */
  aspect: "16:9" | "9:16" | null;
  /** Recuos em % onde a interface da plataforma cobre o vídeo. */
  insets: SafeInsets;
  note: string;
}

/**
 * Onde cada plataforma desenha a própria interface por cima do vídeo
 * (valores conservadores de margem, em % da caixa). As guias aparecem
 * só na prévia do operador: a faixa/letra deve ficar fora dessas
 * zonas para ninguém perder texto atrás de botão/legenda da live.
 */
export const STREAM_SAFE_PRESETS: readonly StreamSafePresetInfo[] = [
  {
    id: "none",
    label: "Sem guias de plataforma",
    aspect: null,
    insets: { top: 0, right: 0, bottom: 0, left: 0 },
    note: "Só a área segura configurada na saída.",
  },
  {
    id: "youtube",
    label: "YouTube (horizontal 16:9)",
    aspect: "16:9",
    insets: { top: 5, right: 5, bottom: 12, left: 5 },
    note: "A barra de progresso e os controles cobrem a base; título/avatar ficam no topo.",
  },
  {
    id: "youtube-shorts",
    label: "YouTube Shorts (vertical 9:16)",
    aspect: "9:16",
    insets: { top: 10, right: 14, bottom: 22, left: 4 },
    note: "Botões à direita e título/canal na base cobrem boa parte do rodapé.",
  },
  {
    id: "instagram",
    label: "Instagram Reels/Live (vertical 9:16)",
    aspect: "9:16",
    insets: { top: 12, right: 14, bottom: 24, left: 4 },
    note: "Cabeçalho no topo, ações à direita e legenda/comentários na base.",
  },
  {
    id: "tiktok",
    label: "TikTok (vertical 9:16)",
    aspect: "9:16",
    insets: { top: 10, right: 15, bottom: 24, left: 4 },
    note: "Ações à direita e descrição/música na base; evite texto no rodapé.",
  },
];

export function streamSafePreset(id: StreamSafePreset): StreamSafePresetInfo {
  return (
    STREAM_SAFE_PRESETS.find((preset) => preset.id === id) ??
    STREAM_SAFE_PRESETS[0]
  );
}

/**
 * Recuos efetivos da prévia: o maior entre a guia da plataforma e a
 * área segura configurada na saída (margens X/Y da Fase 7).
 */
export function effectiveSafeInsets(input: {
  preset: StreamSafePreset;
  safeMarginXPercent: number;
  safeMarginYPercent: number;
}): SafeInsets {
  const guide = streamSafePreset(input.preset).insets;
  return {
    top: Math.max(guide.top, input.safeMarginYPercent),
    bottom: Math.max(guide.bottom, input.safeMarginYPercent),
    left: Math.max(guide.left, input.safeMarginXPercent),
    right: Math.max(guide.right, input.safeMarginXPercent),
  };
}

/** A faixa do lower-third invade alguma zona coberta pela plataforma? */
export function lowerThirdInvadesSafeArea(
  settings: StreamSettings,
  insets: SafeInsets,
): boolean {
  const box = lowerThirdBox(settings);
  return (
    box.leftPercent < insets.left ||
    box.topPercent < insets.top ||
    box.leftPercent + box.widthPercent > 100 - insets.right ||
    box.topPercent + box.minHeightPercent > 100 - insets.bottom
  );
}

// ----------------------------------------------------------------- créditos

function cleanCreditList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const list: string[] = [];
  for (const item of value) {
    if (typeof item !== "string") continue;
    const cleaned = item.trim().slice(0, 200);
    if (!cleaned || seen.has(cleaned.toLowerCase())) continue;
    seen.add(cleaned.toLowerCase());
    list.push(cleaned);
    if (list.length >= 12) break;
  }
  return list;
}

function optionalCreditText(value: unknown, max: number): string | undefined {
  if (typeof value !== "string") return undefined;
  const cleaned = value.trim().slice(0, max);
  return cleaned ? cleaned : undefined;
}

/** Créditos vindos de fora, saneados; sem título = sem créditos. */
export function normalizeStreamCredits(
  value: unknown,
): StreamCredits | undefined {
  if (!value || typeof value !== "object") return undefined;
  const raw = value as Record<string, unknown>;
  const title = optionalCreditText(raw.title, 500);
  if (!title) return undefined;
  return {
    title,
    artist: optionalCreditText(raw.artist, 500),
    composers: cleanCreditList(raw.composers),
    ccli: optionalCreditText(raw.ccli, 120),
    copyright: optionalCreditText(raw.copyright, 1000),
  };
}

/**
 * Linha de créditos da live a partir do cadastro da música — só o que
 * o operador informou (o produto nunca inventa autor/CCLI). Título e
 * compositores respeitam os interruptores; sem nada para mostrar,
 * devolve null.
 */
export function streamCreditsLine(
  credits: StreamCredits | undefined,
  settings: Pick<StreamSettings, "showSongTitle" | "showComposers">,
): string | null {
  if (!credits) return null;
  const parts: string[] = [];
  if (settings.showSongTitle && credits.title) parts.push(credits.title);
  if (settings.showComposers) {
    if (credits.composers.length > 0) {
      parts.push(credits.composers.join(", "));
    } else if (credits.artist) {
      parts.push(credits.artist);
    }
    if (credits.ccli) parts.push(`CCLI ${credits.ccli}`);
    if (credits.copyright) parts.push(credits.copyright);
  }
  const line = parts.join(" · ").trim();
  return line ? line.slice(0, 400) : null;
}

// ------------------------------------------------- estado v10 da transmissão

/** Parte imediata da transmissão (comando/preferência do operador). */
export interface StreamImmediate {
  settings: StreamSettings;
  /** Contagem da live ativa (instante final); ausente = sem contagem. */
  countdownEndsAt?: number;
}

/**
 * Transmissão vinda de fora (estado antigo sem o campo, ou campo
 * quebrado) vira transmissão segura: padrões do lower-third, sem
 * contagem e sem créditos inventados.
 */
export function normalizeStreamProjection(
  value: unknown,
): StreamProjection {
  const raw =
    value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const countdownEndsAt =
    typeof raw.countdownEndsAt === "number" &&
    Number.isFinite(raw.countdownEndsAt) &&
    raw.countdownEndsAt > 0
      ? raw.countdownEndsAt
      : undefined;
  return {
    settings: normalizeStreamSettings(raw.settings),
    countdownEndsAt,
    credits: normalizeStreamCredits(raw.credits),
  };
}

/**
 * Junta a transmissão do conteúdo ao vivo (créditos da música que está
 * no telão) com a parte imediata do operador (modo/configuração e
 * contagem valem na hora, mesmo em modo prévia/congelado — alternar a
 * live não afeta telão nem retorno).
 */
export function mergeStreamProjection(
  content: StreamProjection | undefined,
  immediate: StreamImmediate | undefined,
): StreamProjection {
  const base = normalizeStreamProjection(content);
  if (!immediate) return base;
  return {
    settings: normalizeStreamSettings(immediate.settings),
    countdownEndsAt:
      typeof immediate.countdownEndsAt === "number" &&
      Number.isFinite(immediate.countdownEndsAt) &&
      immediate.countdownEndsAt > 0
        ? immediate.countdownEndsAt
        : undefined,
    credits: base.credits,
  };
}

// ------------------------------------------------- cena e isolamento da live

export type StreamSceneKind =
  | "clean"
  | "lower-third"
  | "fullscreen"
  | "verse"
  | "notice"
  | "waiting"
  | "logo";

export interface StreamScene {
  kind: StreamSceneKind;
  /**
   * Fundo da página: tema, chaveado (transparente/chroma) ou preto
   * de verdade (tela preta com fundo de tema não vira gradiente).
   */
  pageBackground: ReturnType<typeof streamPageBackground> | "black";
}

/**
 * O que a transmissão mostra agora, a partir do modo e dos comandos
 * de segurança do telão:
 * - emergência, tela preta ou ocultar limpam a live em qualquer modo
 *   (nada na transmissão — nem retângulo preto sobre o vídeo);
 * - logo do telão vira a tela de espera/logo da live;
 * - versículo em destaque sem versículo ao vivo cai para a letra em
 *   tela cheia (nunca tela vazia por engano de modo);
 * - item do plano (aviso/contagem/mídia) aparece no lower-third/
 *   tela cheia como conteúdo, respeitando o modo escolhido.
 */
export function resolveStreamScene(input: {
  mode: StreamMode;
  noticeStyle: StreamNoticeStyle;
  emergency: boolean;
  displayMode: DisplayMode;
  hasBible: boolean;
  outputBackground: OutputBackground;
}): StreamScene {
  const pageBackground = streamPageBackground({
    mode: input.mode,
    noticeStyle: input.noticeStyle,
    outputBackground: input.outputBackground,
  });
  if (input.displayMode === "black" && !input.emergency) {
    // Tela preta: sobre o vídeo é "nada" (chaveado); em tela cheia é
    // preto de verdade, nunca o gradiente do tema.
    return {
      kind: "clean",
      pageBackground:
        input.outputBackground === "theme" ? "black" : pageBackground,
    };
  }
  if (input.emergency || input.displayMode === "hidden") {
    return { kind: "clean", pageBackground };
  }
  if (input.displayMode === "logo") {
    return { kind: "logo", pageBackground: "theme" };
  }
  switch (input.mode) {
    case "lower-third":
      return { kind: "lower-third", pageBackground };
    case "fullscreen":
      return { kind: "fullscreen", pageBackground: "theme" };
    case "verse":
      return input.hasBible
        ? { kind: "verse", pageBackground: "theme" }
        : { kind: "fullscreen", pageBackground: "theme" };
    case "notice":
      return { kind: "notice", pageBackground };
    case "waiting":
      return { kind: "waiting", pageBackground: "theme" };
  }
}

/**
 * Modelo de visualização da transmissão: SOMENTE o que a live pode
 * ver, extraído do estado ao vivo. Mensagem do palco (`stage`),
 * resumo do remoto, histórico e qualquer campo técnico ficam fora
 * por construção — o componente da transmissão nem recebe o estado
 * inteiro para renderizar.
 */
export interface StreamViewModel {
  scene: StreamScene;
  settings: StreamSettings;
  phrase: string;
  nextPhrase: string;
  songTitle: string;
  section?: string;
  phraseKey: string;
  bible?: BibleProjection;
  planItem?: PlanProjection;
  verseOfDay?: VerseOfDayProjection;
  churchLogoDataUrl?: string;
  countdownEndsAt?: number;
  credits?: StreamCredits;
  creditsLine: string | null;
  /** Referência bíblica visível (interruptor ligado e há versículo). */
  bibleReference: string | null;
  animationsPaused: boolean;
  /** Congelar (F): mídia em movimento pausa no quadro/poster. */
  frozen: boolean;
  /** Desempenho deste computador (leve pausa mídia pesada). */
  performance: "completo" | "equilibrado" | "leve";
}

export function streamViewModel(
  state: ProjectionState,
  outputBackground: OutputBackground,
): StreamViewModel {
  const stream = normalizeStreamProjection(state.stream);
  const settings = stream.settings;
  const displayMode = state.displayMode ?? "content";
  const scene = resolveStreamScene({
    mode: settings.mode,
    noticeStyle: settings.noticeStyle,
    emergency: state.emergency,
    displayMode,
    hasBible: Boolean(state.bible),
    outputBackground,
  });
  const clean = scene.kind === "clean";
  return {
    scene,
    settings,
    // Limpa de verdade: nem a frase viaja para a renderização.
    phrase: clean ? "" : state.phrase,
    nextPhrase: clean ? "" : state.nextPhrase,
    songTitle: clean ? "" : state.songTitle,
    section: clean ? undefined : state.section,
    phraseKey: state.phraseKey,
    bible: clean ? undefined : state.bible,
    planItem: clean ? undefined : state.planItem,
    verseOfDay: clean ? undefined : state.verseOfDay,
    churchLogoDataUrl: clean ? undefined : state.churchLogoDataUrl,
    countdownEndsAt: clean ? undefined : stream.countdownEndsAt,
    credits: clean ? undefined : stream.credits,
    creditsLine: clean ? null : streamCreditsLine(stream.credits, settings),
    bibleReference:
      !clean && settings.showBibleReference && state.bible
        ? state.bible.label
        : null,
    animationsPaused: state.animationsPaused === true,
    frozen: state.frozen === true,
    performance: state.performance ?? "completo",
  };
}
