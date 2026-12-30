import { normalizeReactionSettings } from "./beat-detector";
import { newId } from "./lyrics";
import { normalizeTransition } from "./operator";
import { verifyFileChecksum, withFileChecksum } from "./recovery";
import { defaultOutputConfig } from "./outputs";
import {
  BUILTIN_THEMES,
  builtinTheme,
  builtinThemeAt,
  builtinThemeIdAt,
  builtinThemeIndex,
  isBuiltinThemeId,
} from "./themes";
import type {
  CustomTheme,
  OutputAlign,
  OutputConfig,
  OutputRole,
  OutputVerticalAlign,
  ResolvedTheme,
  ThemeBackground,
  ThemeBackgroundKind,
  ThemeFontFamily,
  ThemeWordAnimation,
  TransitionSettings,
} from "./types";

/**
 * Estúdio de temas e fundos (Fase 8 da evolução, decisão D17) — lógica
 * pura: modelo resolvido com clamp/validação, contraste texto/fundo,
 * prioridade de resolução (item > música > culto > padrão global),
 * fundos de mídia local/URL com limites declarados e pacotes de tema
 * exportáveis/importáveis sem sobrescrever em silêncio.
 *
 * Nada aqui conhece React/DOM/armazenamento: o editor
 * (components/themes/ThemeStudio) e o telão (components/Stage) só
 * apresentam; a mídia local mora em lib/repository.ts e nunca entra em
 * Settings, backup, nuvem ou pacote. Tudo testável em
 * tests/themes.test.ts.
 */

export {
  BUILTIN_THEMES,
  builtinTheme,
  builtinThemeAt,
  builtinThemeIdAt,
  builtinThemeIndex,
  isBuiltinThemeId,
};

// ---------------------------------------------------------------- limites

export const THEME_LIMITS = {
  name: { max: 80 },
  customThemes: { max: 60 },
  angle: { min: 0, max: 360 },
  overlay: { min: 0, max: 0.9 },
  mistIntensity: { min: 0, max: 2 },
  beamIntensity: { min: 0, max: 2 },
  haloIntensity: { min: 0, max: 2 },
  floorIntensity: { min: 0, max: 2 },
  particleCount: { min: 0, max: 120 },
  particleSpeed: { min: 0.2, max: 3 },
  particleGlow: { min: 0, max: 1 },
  grain: { min: 0, max: 0.2 },
  vignette: { min: 0, max: 1 },
  fontWeight: { min: 400, max: 900 },
  fontScale: { min: 0.6, max: 1.6 },
  letterSpacing: { min: -0.02, max: 0.3 },
  lineHeight: { min: 1, max: 1.6 },
  textShadow: { min: 0, max: 1 },
  textGlow: { min: 0, max: 1 },
  wordSpeed: { min: 0.5, max: 2.5 },
  pulseIntensity: { min: 0, max: 1.5 },
} as const;

/** Imagem de fundo local: até 1,5 MB, só neste navegador. */
export const MAX_THEME_IMAGE_BYTES = 1.5 * 1024 * 1024;
export const THEME_IMAGE_MIME_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
] as const;

/**
 * Vídeo de fundo local em loop: até 6 MB, só neste navegador. O limite
 * é o armazenamento do navegador — arquivo maior deve ser reduzido ou
 * informado por URL https. Fora de backup/nuvem/pacote, sempre.
 */
export const MAX_THEME_VIDEO_BYTES = 6 * 1024 * 1024;
export const THEME_VIDEO_MIME_TYPES = ["video/mp4", "video/webm"] as const;

const THEME_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,79}$/i;

export function isValidThemeId(value: unknown): value is string {
  return typeof value === "string" && THEME_ID_PATTERN.test(value);
}

// ------------------------------------------------------------------ cores

const HEX_PATTERN = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

/** Cor hex válida normalizada para #rrggbb minúsculo; inválida = null. */
export function normalizeHexColor(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!HEX_PATTERN.test(trimmed)) return null;
  const hex = trimmed.slice(1).toLowerCase();
  if (hex.length === 3) {
    return `#${hex[0]}${hex[0]}${hex[1]}${hex[1]}${hex[2]}${hex[2]}`;
  }
  return `#${hex}`;
}

export function hexToRgb(
  hex: string,
): { r: number; g: number; b: number } | null {
  const normalized = normalizeHexColor(hex);
  if (!normalized) return null;
  return {
    r: parseInt(normalized.slice(1, 3), 16),
    g: parseInt(normalized.slice(3, 5), 16),
    b: parseInt(normalized.slice(5, 7), 16),
  };
}

/** "rgba(r,g,b,alfa)" a partir de hex; alfa limitado a 0–1. */
export function rgbaString(hex: string, alpha: number): string {
  const rgb = hexToRgb(hex) ?? { r: 255, g: 255, b: 255 };
  const safe = Math.min(1, Math.max(0, Number.isFinite(alpha) ? alpha : 0));
  return `rgba(${rgb.r},${rgb.g},${rgb.b},${Number(safe.toFixed(3))})`;
}

function relativeLuminance(hex: string): number {
  const rgb = hexToRgb(hex);
  if (!rgb) return 0;
  const channel = (value: number) => {
    const srgb = value / 255;
    return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  };
  return (
    0.2126 * channel(rgb.r) + 0.7152 * channel(rgb.g) + 0.0722 * channel(rgb.b)
  );
}

/** Razão de contraste WCAG entre duas cores hex (1–21). */
export function contrastRatio(foreground: string, background: string): number {
  const a = relativeLuminance(foreground);
  const b = relativeLuminance(background);
  const [lighter, darker] = a >= b ? [a, b] : [b, a];
  return (lighter + 0.05) / (darker + 0.05);
}

function darkenHex(hex: string, amount: number): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return "#000000";
  const factor = 1 - Math.min(1, Math.max(0, amount));
  const part = (value: number) =>
    Math.round(value * factor)
      .toString(16)
      .padStart(2, "0");
  return `#${part(rgb.r)}${part(rgb.g)}${part(rgb.b)}`;
}

/**
 * Cor representativa do fundo para o contraste: gradiente usa a parada
 * do meio; cor sólida/mídia usam a cor de reserva — sempre com o
 * escurecimento (overlay) aplicado. Com mídia, é uma estimativa: o
 * editor avisa para conferir na prévia.
 */
export function representativeBackgroundColor(theme: ResolvedTheme): string {
  const background = theme.background;
  const base =
    background.kind === "gradient"
      ? (background.stops[1] ?? background.stops[0] ?? background.color)
      : background.color;
  return darkenHex(base, background.overlay);
}

export type ContrastLevel = "bom" | "atencao" | "insuficiente";

export interface ThemeContrast {
  /** Contraste do texto principal com o fundo representativo. */
  textRatio: number;
  /** Contraste da palavra atual (destaque) com o fundo. */
  highlightRatio: number;
  level: ContrastLevel;
  /** Fundo usado na conta (hex), para o editor explicar o aviso. */
  background: string;
  /** Fundo é mídia: a conta é estimativa, confira na prévia. */
  estimated: boolean;
}

/**
 * Contraste do tema: letra de telão é texto grande (WCAG pede 3:1);
 * abaixo disso é insuficiente, 3–4,5 pede atenção, acima é bom.
 */
export function themeContrast(theme: ResolvedTheme): ThemeContrast {
  const background = representativeBackgroundColor(theme);
  const textRatio = contrastRatio(theme.textColor, background);
  return {
    textRatio,
    highlightRatio: contrastRatio(theme.highlightColor, background),
    level: textRatio >= 4.5 ? "bom" : textRatio >= 3 ? "atencao" : "insuficiente",
    background,
    estimated:
      theme.background.kind === "image" || theme.background.kind === "video",
  };
}

// ------------------------------------------------------------- fundo (CSS)

/**
 * Gradiente complexo aceito (camadas dos embutidos/duplicados): só
 * radial/linear-gradient com rgba/hex/transparent, percentuais, graus
 * e palavras de posição — nada de url(), expression ou esquema. É o
 * que permite duplicar um embutido sem perder o visual aprovado, sem
 * abrir porta para CSS arbitrário vindo de pacote importado.
 */
const BACKGROUND_CSS_PATTERN =
  /^(?:(?:radial|linear)-gradient\([a-z0-9\s.,%#()/-]+\)(?:\s*,\s*(?:radial|linear)-gradient\([a-z0-9\s.,%#()/-]+\))*)$/i;

export function isValidBackgroundCss(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= 1200 &&
    BACKGROUND_CSS_PATTERN.test(value.trim()) &&
    !/url\s*\(/i.test(value)
  );
}

/** CSS do fundo gerado das paradas (2 paradas: início/fim; 3: com meio). */
export function gradientCss(background: ThemeBackground): string {
  const stops = background.stops;
  const parts =
    stops.length >= 3
      ? `${stops[0]}, ${stops[1]} 58%, ${stops[2]}`
      : `${stops[0] ?? background.color}, ${stops[1] ?? background.color}`;
  return `linear-gradient(${background.angle}deg, ${parts})`;
}

/** CSS de fundo para gradiente/cor sólida (mídia é elemento próprio). */
export function backgroundCss(theme: ResolvedTheme): string {
  const background = theme.background;
  if (background.kind === "solid") return background.color;
  if (background.css && isValidBackgroundCss(background.css)) {
    return background.css;
  }
  return gradientCss(background);
}

// ------------------------------------------------------------------- mídia

export type ThemeMediaValidation = { ok: true } | { ok: false; error: string };

function formatMb(bytes: number): string {
  return (bytes / (1024 * 1024)).toFixed(1).replace(".", ",");
}

/** Validação pura do arquivo de fundo (tipo + tamanho), antes de ler. */
export function validateThemeMediaFile(
  file: { type: string; size: number },
  kind: "image" | "video",
): ThemeMediaValidation {
  const types =
    kind === "image" ? THEME_IMAGE_MIME_TYPES : THEME_VIDEO_MIME_TYPES;
  const max = kind === "image" ? MAX_THEME_IMAGE_BYTES : MAX_THEME_VIDEO_BYTES;
  if (!(types as readonly string[]).includes(file.type)) {
    return {
      ok: false,
      error:
        kind === "image"
          ? "Formato não aceito. Envie a imagem em PNG, JPG, WebP ou GIF."
          : "Formato não aceito. Envie o vídeo em MP4 ou WebM.",
    };
  }
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return { ok: false, error: "O arquivo está vazio." };
  }
  if (file.size > max) {
    return {
      ok: false,
      error: `O arquivo tem ${formatMb(file.size)} MB — o limite é ${formatMb(max)} MB, porque ele fica guardado só neste navegador. Reduza o arquivo ou informe uma URL https.`,
    };
  }
  return { ok: true };
}

const IMAGE_DATA_URL_PATTERN =
  /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/;
const VIDEO_DATA_URL_PATTERN =
  /^data:video\/(mp4|webm);base64,[A-Za-z0-9+/=]+$/;

/** Data URL de mídia local aceitável (tipo e tamanho compatíveis). */
export function isValidThemeMediaDataUrl(
  kind: "image" | "video",
  value: unknown,
): value is string {
  if (typeof value !== "string") return false;
  const max = kind === "image" ? MAX_THEME_IMAGE_BYTES : MAX_THEME_VIDEO_BYTES;
  if (value.length > Math.ceil(max * 1.4) + 64) return false;
  return kind === "image"
    ? IMAGE_DATA_URL_PATTERN.test(value)
    : VIDEO_DATA_URL_PATTERN.test(value);
}

/**
 * URL de mídia informada pelo usuário: só https (nada é baixado pelo
 * produto — quem carrega é a janela de projeção). Esquemas perigosos
 * (javascript:, data:, file:…) e http puro são recusados.
 */
export function validateThemeMediaRef(ref: string | undefined): {
  ok: boolean;
  error?: string;
} {
  const value = ref?.trim() ?? "";
  if (!value) return { ok: false, error: "Informe a URL https da mídia." };
  if (value.length > 2000 || /[\u0000-\u001f\u007f]/.test(value)) {
    return { ok: false, error: "URL de mídia inválida." };
  }
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") {
      return {
        ok: false,
        error: "Só são aceitas URLs https para fundo de mídia.",
      };
    }
  } catch {
    return { ok: false, error: "URL de mídia inválida." };
  }
  return { ok: true };
}

/** O tema depende de arquivo local guardado neste navegador? */
export function themeHasLocalMedia(theme: ResolvedTheme): boolean {
  return (
    (theme.background.kind === "image" || theme.background.kind === "video") &&
    Boolean(theme.background.mediaName) &&
    !theme.background.mediaRef
  );
}

/**
 * Cópia sem mídia embutida, para backup/nuvem/pacote: o nome do
 * arquivo fica (para o operador saber o que reenviar), o data URL sai.
 */
export function stripThemeMedia<T extends ResolvedTheme>(theme: T): T {
  if (!theme.background.mediaDataUrl) return theme;
  return {
    ...theme,
    background: { ...theme.background, mediaDataUrl: undefined },
  };
}

// ------------------------------------------------------------- normalização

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

const BACKGROUND_KINDS: readonly ThemeBackgroundKind[] = [
  "gradient",
  "solid",
  "image",
  "video",
];
const FONT_FAMILIES: readonly ThemeFontFamily[] = [
  "archivo",
  "sistema",
  "serifada",
  "mono",
];
const WORD_ANIMATIONS: readonly ThemeWordAnimation[] = [
  "subir",
  "fade",
  "nenhuma",
];
const ALIGNS: readonly OutputAlign[] = ["left", "center", "right"];
const VERTICAL_ALIGNS: readonly OutputVerticalAlign[] = [
  "top",
  "center",
  "bottom",
];

function optionalCleanText(value: unknown, max: number): string | undefined {
  if (typeof value !== "string") return undefined;
  const cleaned = value.trim().slice(0, max);
  return cleaned ? cleaned : undefined;
}

function normalizeBackground(
  value: unknown,
  fallback: ThemeBackground,
  allowMediaDataUrl: boolean,
): ThemeBackground {
  const raw =
    value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const kind = pick(raw.kind, BACKGROUND_KINDS, fallback.kind);
  const rawStops = Array.isArray(raw.stops) ? raw.stops : [];
  const stops = rawStops
    .map((stop) => normalizeHexColor(stop))
    .filter((stop): stop is string => stop !== null)
    .slice(0, 3);
  while (stops.length < 2) {
    stops.push(fallback.stops[stops.length] ?? fallback.color);
  }
  const mediaRef = optionalCleanText(raw.mediaRef, 2000);
  const mediaDataUrl =
    allowMediaDataUrl &&
    (kind === "image" || kind === "video") &&
    isValidThemeMediaDataUrl(kind, raw.mediaDataUrl)
      ? (raw.mediaDataUrl as string)
      : undefined;
  return {
    kind,
    stops,
    angle: clampNumber(
      raw.angle,
      fallback.angle,
      THEME_LIMITS.angle.min,
      THEME_LIMITS.angle.max,
    ),
    color: normalizeHexColor(raw.color) ?? fallback.color,
    css:
      kind === "gradient" && isValidBackgroundCss(raw.css)
        ? (raw.css as string).trim()
        : undefined,
    mediaName: optionalCleanText(raw.mediaName, 200),
    mediaRef:
      mediaRef && validateThemeMediaRef(mediaRef).ok ? mediaRef : undefined,
    mediaDataUrl,
    overlay: clampNumber(
      raw.overlay,
      fallback.overlay,
      THEME_LIMITS.overlay.min,
      THEME_LIMITS.overlay.max,
    ),
    fit: pick(raw.fit, ["cover", "contain"] as const, fallback.fit),
  };
}

function normalizeThemeTransition(
  value: unknown,
): TransitionSettings | undefined {
  if (!value || typeof value !== "object") return undefined;
  const raw = value as Record<string, unknown>;
  if (
    raw.type !== "none" &&
    raw.type !== "fade" &&
    raw.type !== "slide" &&
    raw.type !== "zoom"
  ) {
    return undefined;
  }
  return normalizeTransition({
    type: raw.type,
    durationMs:
      typeof raw.durationMs === "number" ? raw.durationMs : undefined,
  });
}

export interface NormalizeThemeOptions {
  /**
   * Aceitar mediaDataUrl (só estado ao vivo/prévia do estúdio).
   * Settings, backup, nuvem e pacote sempre removem a mídia embutida.
   */
  allowMediaDataUrl?: boolean;
}

/**
 * Tema vindo de fora (local, backup, nuvem, pacote, estado da
 * projeção) vira tema seguro campo a campo sobre a base do primeiro
 * embutido. Sem id/nome válidos devolve null — quem chama cai para o
 * tema padrão, nunca quebra o telão.
 */
export function normalizeResolvedTheme(
  value: unknown,
  options: NormalizeThemeOptions = {},
): ResolvedTheme | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  if (!isValidThemeId(raw.id)) return null;
  const name = optionalCleanText(raw.name, THEME_LIMITS.name.max);
  if (!name) return null;
  const base = BUILTIN_THEMES[0];
  const color = (candidate: unknown, fallback: string) =>
    normalizeHexColor(candidate) ?? fallback;
  const num = (
    candidate: unknown,
    fallback: number,
    limits: { min: number; max: number },
    integer = false,
  ) => clampNumber(candidate, fallback, limits.min, limits.max, integer);
  return {
    id: raw.id,
    name,
    builtin: raw.builtin === true && isBuiltinThemeId(raw.id),
    background: normalizeBackground(
      raw.background,
      base.background,
      options.allowMediaDataUrl === true,
    ),
    textColor: color(raw.textColor, base.textColor),
    highlightColor: color(raw.highlightColor, base.highlightColor),
    mistColor: color(raw.mistColor, base.mistColor),
    mistIntensity: num(raw.mistIntensity, base.mistIntensity, THEME_LIMITS.mistIntensity),
    beamColor: color(raw.beamColor, base.beamColor),
    beamIntensity: num(raw.beamIntensity, base.beamIntensity, THEME_LIMITS.beamIntensity),
    haloColor: color(raw.haloColor, base.haloColor),
    haloIntensity: num(raw.haloIntensity, base.haloIntensity, THEME_LIMITS.haloIntensity),
    floorColor: color(raw.floorColor, base.floorColor),
    floorIntensity: num(raw.floorIntensity, base.floorIntensity, THEME_LIMITS.floorIntensity),
    particleColor: color(raw.particleColor, base.particleColor),
    particleCount: num(raw.particleCount, base.particleCount, THEME_LIMITS.particleCount, true),
    particleSpeed: num(raw.particleSpeed, base.particleSpeed, THEME_LIMITS.particleSpeed),
    particleGlow: num(raw.particleGlow, base.particleGlow, THEME_LIMITS.particleGlow),
    grain: num(raw.grain, base.grain, THEME_LIMITS.grain),
    vignette: num(raw.vignette, base.vignette, THEME_LIMITS.vignette),
    fontFamily: pick(raw.fontFamily, FONT_FAMILIES, base.fontFamily),
    fontWeight:
      Math.round(
        num(raw.fontWeight, base.fontWeight, THEME_LIMITS.fontWeight) / 100,
      ) * 100,
    fontScale: num(raw.fontScale, base.fontScale, THEME_LIMITS.fontScale),
    letterSpacing: num(raw.letterSpacing, base.letterSpacing, THEME_LIMITS.letterSpacing),
    lineHeight: num(raw.lineHeight, base.lineHeight, THEME_LIMITS.lineHeight),
    textShadow: num(raw.textShadow, base.textShadow, THEME_LIMITS.textShadow),
    textGlow: num(raw.textGlow, base.textGlow, THEME_LIMITS.textGlow),
    uppercase:
      typeof raw.uppercase === "boolean" ? raw.uppercase : base.uppercase,
    align: pick(raw.align, ALIGNS, base.align),
    verticalAlign: pick(raw.verticalAlign, VERTICAL_ALIGNS, base.verticalAlign),
    wordAnimation: pick(raw.wordAnimation, WORD_ANIMATIONS, base.wordAnimation),
    wordSpeed: num(raw.wordSpeed, base.wordSpeed, THEME_LIMITS.wordSpeed),
    pulseIntensity: num(raw.pulseIntensity, base.pulseIntensity, THEME_LIMITS.pulseIntensity),
    // Fase 9: reação por modo; tema antigo sem o campo = tudo em 1.
    reaction: normalizeReactionSettings(raw.reaction),
    transition: normalizeThemeTransition(raw.transition),
  };
}

function normalizeIso(value: unknown): string {
  return typeof value === "string" &&
    value.length <= 40 &&
    !Number.isNaN(Date.parse(value))
    ? value
    : new Date(0).toISOString();
}

/** Tema personalizado saneado, sem mídia embutida. IDs de fábrica
 * só são aceitos com a marca explícita de uma edição do operador. */
export function normalizeCustomTheme(value: unknown): CustomTheme | null {
  const theme = normalizeResolvedTheme(value);
  if (!theme) return null;
  const raw = value as Record<string, unknown>;
  const builtinOverride = isBuiltinThemeId(theme.id) && raw.builtinOverride === true;
  if (isBuiltinThemeId(theme.id) && !builtinOverride) return null;
  return {
    ...theme,
    builtin: false,
    ...(builtinOverride ? { builtinOverride: true as const } : {}),
    createdAt: normalizeIso(raw.createdAt),
    updatedAt: normalizeIso(raw.updatedAt),
  };
}

/** Lista de personalizados saneada: sem ids repetidos, com teto. */
export function normalizeCustomThemes(value: unknown): CustomTheme[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const themes: CustomTheme[] = [];
  let customCount = 0;
  for (const item of value) {
    const theme = normalizeCustomTheme(item);
    if (!theme || seen.has(theme.id)) continue;
    if (!theme.builtinOverride && customCount >= THEME_LIMITS.customThemes.max) continue;
    seen.add(theme.id);
    themes.push(theme);
    if (!theme.builtinOverride) customCount += 1;
  }
  return themes;
}

/** Os temas de fábrica personalizados não ocupam vagas de novas cópias. */
export function countCustomThemes(themes: readonly CustomTheme[]): number {
  return themes.filter((theme) => !theme.builtinOverride).length;
}

// ------------------------------------------------------- busca e prioridade

/** Tema por id (embutido ou personalizado); desconhecido = null. */
export function findTheme(
  id: string | undefined | null,
  customThemes: readonly CustomTheme[],
): ResolvedTheme | null {
  if (!id) return null;
  const factory = builtinTheme(id);
  const saved = customThemes.find((theme) => theme.id === id);
  // O id e a condição de fábrica permanecem na lista e nos vínculos.
  // Só a aparência muda; apagar a edição restaura o original.
  if (factory) return saved?.builtinOverride ? { ...saved, builtin: true } : factory;
  return saved && !saved.builtinOverride ? saved : null;
}

/** Todos os temas oferecidos: embutidos primeiro, depois os da igreja. */
export function allThemes(
  customThemes: readonly CustomTheme[],
): ResolvedTheme[] {
  return [
    ...BUILTIN_THEMES.map((theme) => findTheme(theme.id, customThemes) ?? theme),
    ...customThemes.filter((theme) => !theme.builtinOverride),
  ];
}

export type ThemeSource = "item" | "musica" | "culto" | "padrao";

export const THEME_SOURCE_LABELS: Record<ThemeSource, string> = {
  item: "tema do item do plano",
  musica: "tema da música",
  culto: "tema do culto",
  padrao: "tema padrão",
};

export interface ResolveThemeInput {
  /** Tema do item do plano (manda sobre todos). */
  itemThemeId?: string;
  /** Legado do item (Fase 6): índice embutido, vale como tema do item. */
  itemThemeIndex?: number;
  /** Tema da música (quando o conteúdo é a música). */
  songThemeId?: string;
  /** Tema padrão do culto (quando executando o plano). */
  serviceThemeId?: string;
  /** Tema padrão global das preferências. */
  defaultThemeId?: string;
  /** Legado global (Fases 0–7): índice embutido. */
  legacyThemeIndex?: number;
  customThemes: readonly CustomTheme[];
}

export interface ResolvedThemeSelection {
  theme: ResolvedTheme;
  source: ThemeSource;
  /** Índice legado correspondente (reserva p/ projeção antiga). */
  themeIndex: number;
}

/**
 * Prioridade documentada (D17): **item do plano > música > culto >
 * padrão global**. Nível com id desconhecido (tema excluído) cai para
 * o próximo sem quebrar; sem nada válido, vale o índice legado e, em
 * último caso, o primeiro embutido.
 */
export function resolveThemeSelection(
  input: ResolveThemeInput,
): ResolvedThemeSelection {
  const levels: { id?: string; source: ThemeSource }[] = [
    {
      id:
        input.itemThemeId ??
        (typeof input.itemThemeIndex === "number"
          ? builtinThemeIdAt(input.itemThemeIndex)
          : undefined),
      source: "item",
    },
    { id: input.songThemeId, source: "musica" },
    { id: input.serviceThemeId, source: "culto" },
    { id: input.defaultThemeId, source: "padrao" },
  ];
  for (const level of levels) {
    const theme = findTheme(level.id, input.customThemes);
    if (theme) {
      return {
        theme,
        source: level.source,
        themeIndex: theme.builtin
          ? builtinThemeIndex(theme.id)
          : (input.legacyThemeIndex ?? 0),
      };
    }
  }
  const factory = builtinThemeAt(input.legacyThemeIndex ?? 0);
  const fallback = findTheme(factory.id, input.customThemes) ?? factory;
  return {
    theme: fallback,
    source: "padrao",
    themeIndex: builtinThemeIndex(fallback.id),
  };
}

/**
 * Velocidade efetiva da animação palavra por palavra: a preferência do
 * operador é a base; o tema multiplica (wordSpeed > 1 = mais rápida).
 */
export function effectiveWordMs(
  settingsWordMs: number,
  theme: ResolvedTheme,
): number {
  const base =
    typeof settingsWordMs === "number" && Number.isFinite(settingsWordMs)
      ? settingsWordMs
      : 420;
  return Math.min(3000, Math.max(80, Math.round(base / theme.wordSpeed)));
}

/**
 * Alinhamento efetivo: o tema define; a configuração da saída, quando
 * o operador a mudou do padrão do papel (Fase 7), manda naquela tela.
 */
export function effectiveThemeAlign(
  theme: ResolvedTheme,
  config: OutputConfig,
  role: OutputRole,
): OutputAlign {
  return config.align !== defaultOutputConfig(role).align
    ? config.align
    : theme.align;
}

export function effectiveThemeVerticalAlign(
  theme: ResolvedTheme,
  config: OutputConfig,
  role: OutputRole,
): OutputVerticalAlign {
  return config.verticalAlign !== defaultOutputConfig(role).verticalAlign
    ? config.verticalAlign
    : theme.verticalAlign;
}

/** Pilha de fontes do tema (Archivo embutida; demais são do sistema). */
export function themeFontStack(family: ThemeFontFamily): string {
  switch (family) {
    case "archivo":
      return 'var(--font-archivo), system-ui, -apple-system, "Segoe UI", sans-serif';
    case "sistema":
      return 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
    case "serifada":
      return 'Georgia, "Times New Roman", serif';
    case "mono":
      return 'ui-monospace, "Cascadia Mono", Consolas, monospace';
  }
}

export const THEME_FONT_LABELS: Record<ThemeFontFamily, string> = {
  archivo: "Archivo (embutida)",
  sistema: "Fonte do sistema",
  serifada: "Serifada do sistema",
  mono: "Monoespaçada do sistema",
};

// ---------------------------------------------- criar/duplicar/excluir

/** Cópia personalizável de qualquer tema (embutido ou da igreja). */
export function createCustomThemeFrom(
  source: ResolvedTheme,
  input: { name?: string; now?: string; id?: string } = {},
): CustomTheme {
  const now = input.now ?? new Date().toISOString();
  const copy = stripThemeMedia(source);
  return {
    ...copy,
    id: input.id ?? newId("tema"),
    name: (input.name?.trim() || `${source.name} (cópia)`).slice(
      0,
      THEME_LIMITS.name.max,
    ),
    builtin: false,
    builtinOverride: undefined,
    background: { ...copy.background, stops: [...copy.background.stops] },
    reaction: normalizeReactionSettings(copy.reaction),
    transition: copy.transition ? { ...copy.transition } : undefined,
    createdAt: now,
    updatedAt: now,
  };
}

/** Rascunho editável do tema de fábrica sem criar um novo id.
 * Não altera a lista até o usuário salvar. */
export function createBuiltinThemeDraft(
  theme: ResolvedTheme,
  now?: string,
): CustomTheme {
  return {
    ...createCustomThemeFrom(theme, { id: theme.id, name: theme.name, now }),
    builtinOverride: true,
  };
}

/** Insere ou substitui um tema (respeitando o teto de cópias). */
export function upsertCustomTheme(
  themes: readonly CustomTheme[],
  theme: CustomTheme,
): CustomTheme[] {
  const normalized = normalizeCustomTheme(theme);
  if (!normalized) return [...themes];
  const exists = themes.some((item) => item.id === normalized.id);
  if (!exists && !normalized.builtinOverride && countCustomThemes(themes) >= THEME_LIMITS.customThemes.max) {
    return [...themes];
  }
  return exists
    ? themes.map((item) => (item.id === normalized.id ? normalized : item))
    : [...themes, normalized];
}

export function removeCustomTheme(
  themes: readonly CustomTheme[],
  id: string,
): CustomTheme[] {
  return themes.filter((theme) => theme.id !== id);
}

// ------------------------------------------------------------- pacotes

export const THEME_PACKAGE_APP = "louvorpro";
export const THEME_PACKAGE_KIND = "tema";
export const THEME_PACKAGE_VERSION = 1;

export interface ThemePackage {
  app: typeof THEME_PACKAGE_APP;
  kind: typeof THEME_PACKAGE_KIND;
  version: typeof THEME_PACKAGE_VERSION;
  exportedAt: string;
  /** Tema sem mídia embutida (arquivo local nunca viaja no pacote). */
  theme: ResolvedTheme;
  /** true quando o tema usa arquivo local que ficou neste computador. */
  mediaOmitted: boolean;
  /** Soma de verificação do arquivo (Fase 19; ausente em arquivo antigo). */
  checksum: string;
}

/** JSON versionado do tema, importável em outro computador. */
export function serializeThemePackage(
  theme: ResolvedTheme,
  exportedAt: string = new Date().toISOString(),
): string {
  const file = withFileChecksum({
    app: THEME_PACKAGE_APP,
    kind: THEME_PACKAGE_KIND,
    version: THEME_PACKAGE_VERSION,
    exportedAt,
    theme: stripThemeMedia(theme),
    mediaOmitted: themeHasLocalMedia(theme),
  }) as ThemePackage;
  return JSON.stringify(file, null, 2);
}

export function themePackageFileName(theme: ResolvedTheme): string {
  const slug = theme.name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `louvorpro-tema-${slug || theme.id}.json`;
}

export type ThemePackageParseResult =
  | {
      ok: true;
      theme: ResolvedTheme;
      exportedAt: string;
      mediaOmitted: boolean;
      /** Já existe tema com este id ou nome — importar não sobrescreve. */
      duplicate: "id" | "nome" | null;
      warnings: string[];
    }
  | { ok: false; error: string };

/**
 * Lê um pacote de tema com validação completa e prévia: o tema volta
 * saneado, duplicado é sinalizado e mídia local omitida vira aviso.
 * Nada é aplicado aqui — quem importa confirma e recebe uma cópia.
 */
export function parseThemePackage(
  input: string | unknown,
  existingCustomThemes: readonly CustomTheme[] = [],
): ThemePackageParseResult {
  let value: unknown = input;
  if (typeof input === "string") {
    try {
      value = JSON.parse(input);
    } catch {
      return {
        ok: false,
        error: "Este arquivo não é um tema do LouvorPro (JSON ilegível).",
      };
    }
  }
  if (!value || typeof value !== "object") {
    return { ok: false, error: "Este arquivo não é um tema do LouvorPro." };
  }
  const raw = value as Record<string, unknown>;
  if (raw.app !== THEME_PACKAGE_APP || raw.kind !== THEME_PACKAGE_KIND) {
    return { ok: false, error: "Este arquivo não é um tema do LouvorPro." };
  }
  if (raw.version !== THEME_PACKAGE_VERSION) {
    return {
      ok: false,
      error: `Versão de tema não suportada (${String(raw.version)}). Atualize o LouvorPro e tente de novo.`,
    };
  }
  if (verifyFileChecksum(raw) === false) {
    return {
      ok: false,
      error:
        "A soma de verificação deste tema não confere: o arquivo está corrompido ou foi alterado depois de exportado. Nada foi alterado.",
    };
  }
  const theme = normalizeResolvedTheme(raw.theme);
  if (!theme) {
    return {
      ok: false,
      error: "O tema está incompleto ou corrompido. Nada foi alterado.",
    };
  }
  const warnings: string[] = [];
  const mediaOmitted = raw.mediaOmitted === true || themeHasLocalMedia(theme);
  if (mediaOmitted) {
    warnings.push(
      `O fundo usa o arquivo local “${theme.background.mediaName ?? "mídia"}”, que não viaja no pacote. Importe o tema e envie o arquivo de novo no estúdio; até lá, o fundo usa a cor de reserva.`,
    );
  }
  const duplicate = existingCustomThemes.some((item) => item.id === theme.id)
    ? "id"
    : existingCustomThemes.some(
          (item) =>
            item.name.trim().toLowerCase() === theme.name.trim().toLowerCase(),
        ) ||
        BUILTIN_THEMES.some(
          (item) =>
            item.name.trim().toLowerCase() === theme.name.trim().toLowerCase(),
        )
      ? "nome"
      : null;
  if (duplicate) {
    warnings.push(
      "Já existe um tema com este nome/id aqui. Importar cria uma cópia — nada é sobrescrito.",
    );
  }
  const contrast = themeContrast(theme);
  if (contrast.level === "insuficiente") {
    warnings.push(
      `Contraste texto/fundo baixo (${contrast.textRatio.toFixed(1).replace(".", ",")}:1). Confira a legibilidade na prévia.`,
    );
  }
  return {
    ok: true,
    theme,
    exportedAt:
      typeof raw.exportedAt === "string" ? raw.exportedAt : new Date(0).toISOString(),
    mediaOmitted,
    duplicate,
    warnings,
  };
}

/**
 * Prepara o tema importado para entrar na lista: id livre é mantido
 * (reimportar depois é detectado como duplicado); id/nome em conflito
 * ganha id novo e sufixo — nunca sobrescreve um tema existente.
 */
export function prepareImportedTheme(
  theme: ResolvedTheme,
  existingCustomThemes: readonly CustomTheme[],
  now: string = new Date().toISOString(),
): CustomTheme {
  const idTaken =
    isBuiltinThemeId(theme.id) ||
    existingCustomThemes.some((item) => item.id === theme.id);
  const nameTaken =
    existingCustomThemes.some(
      (item) =>
        item.name.trim().toLowerCase() === theme.name.trim().toLowerCase(),
    ) ||
    BUILTIN_THEMES.some(
      (item) =>
        item.name.trim().toLowerCase() === theme.name.trim().toLowerCase(),
    );
  const copy = createCustomThemeFrom(theme, {
    id: idTaken ? newId("tema") : theme.id,
    name: nameTaken ? `${theme.name} (importado)` : theme.name,
    now,
  });
  return copy;
}

// ------------------------------------------- pacote de temas (Fase 19)

/**
 * Exportação parcial "só temas": todos os temas personalizados da
 * igreja num arquivo só, mesmo formato aberto/soma do pacote de um
 * tema. Importar mescla sem duplicar: id livre entra como está;
 * id/nome em conflito vira cópia "(importado)" — nunca sobrescreve.
 * Mídia local continua fora (só o nome viaja).
 */
export const THEMES_PACKAGE_KIND = "temas";
export const THEMES_PACKAGE_VERSION = 1;

export interface ThemesPackage {
  app: typeof THEME_PACKAGE_APP;
  kind: typeof THEMES_PACKAGE_KIND;
  version: typeof THEMES_PACKAGE_VERSION;
  exportedAt: string;
  themes: CustomTheme[];
  /** Quantos temas usam arquivo local que ficou neste computador. */
  mediaOmittedCount: number;
  checksum: string;
}

export function serializeThemesPackage(
  themes: readonly CustomTheme[],
  exportedAt: string = new Date().toISOString(),
): string {
  const clean = normalizeCustomThemes(themes.map((theme) => stripThemeMedia(theme)));
  const file = withFileChecksum({
    app: THEME_PACKAGE_APP,
    kind: THEMES_PACKAGE_KIND,
    version: THEMES_PACKAGE_VERSION,
    exportedAt,
    themes: clean,
    mediaOmittedCount: clean.filter((theme) => themeHasLocalMedia(theme)).length,
  }) as ThemesPackage;
  return JSON.stringify(file, null, 2);
}

export type ThemesPackageParseResult =
  | {
      ok: true;
      /** Temas prontos para acrescentar (ids/nomes já sem conflito). */
      themes: CustomTheme[];
      exportedAt: string;
      mediaOmittedCount: number;
      warnings: string[];
    }
  | { ok: false; error: string };

export function parseThemesPackage(
  input: string | unknown,
  existingCustomThemes: readonly CustomTheme[] = [],
  now: string = new Date().toISOString(),
): ThemesPackageParseResult {
  let value: unknown = input;
  if (typeof input === "string") {
    try {
      value = JSON.parse(input);
    } catch {
      return {
        ok: false,
        error: "Este arquivo não é um pacote de temas do LouvorPro (JSON ilegível).",
      };
    }
  }
  if (!value || typeof value !== "object") {
    return { ok: false, error: "Este arquivo não é um pacote de temas do LouvorPro." };
  }
  const raw = value as Record<string, unknown>;
  if (raw.app !== THEME_PACKAGE_APP || raw.kind !== THEMES_PACKAGE_KIND) {
    return { ok: false, error: "Este arquivo não é um pacote de temas do LouvorPro." };
  }
  if (raw.version !== THEMES_PACKAGE_VERSION) {
    return {
      ok: false,
      error: `Versão de pacote de temas não suportada (${String(raw.version)}). Atualize o LouvorPro e tente de novo.`,
    };
  }
  if (verifyFileChecksum(raw) === false) {
    return {
      ok: false,
      error:
        "A soma de verificação deste pacote não confere: o arquivo está corrompido ou foi alterado depois de exportado. Nada foi alterado.",
    };
  }
  const incoming = normalizeCustomThemes(raw.themes);
  if (!Array.isArray(raw.themes) || incoming.length === 0) {
    return {
      ok: false,
      error: "O pacote não contém nenhum tema válido. Nada foi alterado.",
    };
  }
  const warnings: string[] = [];
  const mediaOmittedCount =
    typeof raw.mediaOmittedCount === "number"
      ? Math.max(0, Math.round(raw.mediaOmittedCount))
      : incoming.filter((theme) => themeHasLocalMedia(theme)).length;
  if (mediaOmittedCount > 0) {
    warnings.push(
      `${mediaOmittedCount} tema(s) usam arquivo de fundo local, que não viaja no pacote: envie o arquivo de novo no estúdio depois de importar.`,
    );
  }
  const prepared: CustomTheme[] = [];
  const taken = [...existingCustomThemes];
  for (const theme of incoming) {
    const copy = prepareImportedTheme(theme, taken, now);
    // Preserva as datas originais quando o id entrou livre (mesmo
    // tema em outro computador continua sendo o mesmo tema).
    prepared.push(
      copy.id === theme.id
        ? { ...copy, createdAt: theme.createdAt, updatedAt: theme.updatedAt }
        : copy,
    );
    taken.push(prepared[prepared.length - 1]);
  }
  const room = THEME_LIMITS.customThemes.max - countCustomThemes(existingCustomThemes);
  if (prepared.length > room) {
    warnings.push(
      `Só cabem ${Math.max(0, room)} tema(s) novos (teto de ${THEME_LIMITS.customThemes.max} personalizados); o restante não foi importado.`,
    );
  }
  return {
    ok: true,
    themes: prepared.slice(0, Math.max(0, room)),
    exportedAt:
      typeof raw.exportedAt === "string" ? raw.exportedAt : new Date(0).toISOString(),
    mediaOmittedCount,
    warnings,
  };
}
