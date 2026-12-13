import type {
  OutputAlign,
  OutputAspect,
  OutputBackground,
  OutputConfig,
  OutputRole,
  OutputSettings,
  OutputVerticalAlign,
} from "./types";

/**
 * Motor de projeção profissional (Fase 7 da evolução) — lógica pura.
 *
 * Papéis de saída (telão, retorno do palco, transmissão, celular),
 * configuração por saída com padrão/clamp/migração, geometria da área
 * segura e da proporção alvo, escala de fonte, status de conexão por
 * saída (recuperação/reconexão), posição/tamanho lembrados da janela e
 * detecção de telas (Window Management) com fallback gracioso.
 *
 * Nada aqui conhece React/DOM: quem abre janela, pede permissão ou
 * entra em tela cheia é a apresentação (components/projection,
 * components/operator/OutputsPanel, LouvorApp). Tudo testável em
 * tests/outputs.test.ts.
 */

// ------------------------------------------------------------------ papéis

export const OUTPUT_ROLES: readonly OutputRole[] = [
  "main",
  "stage",
  "stream",
  "mobile",
];

export const OUTPUT_LABELS: Record<OutputRole, string> = {
  main: "Telão principal",
  stage: "Retorno do palco",
  stream: "Transmissão",
  mobile: "Celular",
};

export const OUTPUT_DESCRIPTIONS: Record<OutputRole, string> = {
  main: "A tela que a congregação vê, com o visual aprovado do LouvorPro.",
  stage:
    "Monitor da banda (Fase 11): frase atual e próxima em destaque, seção, tom/BPM, relógio, cronômetro e mensagens exclusivas do operador.",
  stream:
    "Transmissão profissional (Fase 13): lower-third configurável, tela cheia, versículo, aviso/contagem e tela de espera para OBS/vMix.",
  mobile: "Visualização enxuta e legível numa janela do tamanho do celular.",
};

/** Rota de cada saída; o telão mantém /projecao (links antigos valem). */
export const OUTPUT_ROUTES: Record<OutputRole, string> = {
  main: "/projecao",
  stage: "/projecao/palco",
  stream: "/projecao/transmissao",
  mobile: "/projecao/celular",
};

const ROUTE_SLUGS: Record<string, OutputRole> = {
  palco: "stage",
  transmissao: "stream",
  celular: "mobile",
};

/** Papel a partir do trecho da rota; desconhecido = null (tela calma). */
export function outputRoleFromSlug(slug: unknown): OutputRole | null {
  if (typeof slug !== "string") return null;
  return ROUTE_SLUGS[slug.toLowerCase()] ?? null;
}

export function isOutputRole(value: unknown): value is OutputRole {
  return (
    value === "main" ||
    value === "stage" ||
    value === "stream" ||
    value === "mobile"
  );
}

/** Papel de uma mensagem de presença; mensagem antiga = telão. */
export function messageOutputRole(value: unknown): OutputRole {
  return isOutputRole(value) ? value : "main";
}

// ------------------------------------------------------- configuração padrão

export const OUTPUT_LIMITS = {
  customWidth: { min: 1, max: 64 },
  customHeight: { min: 1, max: 64 },
  safeMarginPercent: { min: 0, max: 25 },
  fontScale: { min: 0.5, max: 2 },
} as const;

/**
 * Padrão de cada papel. O telão nasce exatamente como sempre foi
 * (preenche a janela, fonte aprovada, próxima frase visível) — quem já
 * operava não percebe mudança; os papéis novos nascem adequados ao uso.
 */
export function defaultOutputConfig(role: OutputRole): OutputConfig {
  switch (role) {
    case "main":
      return {
        aspect: "auto",
        customWidth: 16,
        customHeight: 9,
        safeMarginXPercent: 0,
        safeMarginYPercent: 0,
        fontScale: 1,
        align: "center",
        verticalAlign: "center",
        mirror: false,
        showNextPhrase: true,
        background: "theme",
      };
    case "stage":
      return {
        aspect: "auto",
        customWidth: 16,
        customHeight: 9,
        safeMarginXPercent: 3,
        safeMarginYPercent: 3,
        fontScale: 1,
        align: "center",
        verticalAlign: "center",
        mirror: false,
        showNextPhrase: true,
        background: "theme",
      };
    case "stream":
      return {
        aspect: "16:9",
        customWidth: 16,
        customHeight: 9,
        safeMarginXPercent: 4,
        safeMarginYPercent: 4,
        fontScale: 0.85,
        align: "center",
        verticalAlign: "bottom",
        mirror: false,
        showNextPhrase: false,
        background: "transparent",
      };
    case "mobile":
      return {
        aspect: "auto",
        customWidth: 9,
        customHeight: 16,
        safeMarginXPercent: 4,
        safeMarginYPercent: 3,
        fontScale: 0.9,
        align: "center",
        verticalAlign: "center",
        mirror: false,
        showNextPhrase: true,
        background: "theme",
      };
  }
}

export const DEFAULT_OUTPUT_SETTINGS: OutputSettings = {
  main: defaultOutputConfig("main"),
  stage: defaultOutputConfig("stage"),
  stream: defaultOutputConfig("stream"),
  mobile: defaultOutputConfig("mobile"),
};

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

const ASPECTS: readonly OutputAspect[] = [
  "auto",
  "16:9",
  "9:16",
  "1:1",
  "4:5",
  "4:3",
  "21:9",
  "custom",
];
const ALIGNS: readonly OutputAlign[] = ["left", "center", "right"];
const VERTICAL_ALIGNS: readonly OutputVerticalAlign[] = ["top", "center", "bottom"];
const BACKGROUNDS: readonly OutputBackground[] = [
  "theme",
  "transparent",
  "chroma-green",
  "chroma-magenta",
  "chroma-blue",
];

function pick<T extends string>(
  value: unknown,
  allowed: readonly T[],
  fallback: T,
): T {
  return typeof value === "string" && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

/**
 * Configuração de uma saída vinda de fora (local, backup, nuvem, estado
 * da projeção) vira configuração segura campo a campo: valor inválido
 * volta ao padrão daquele campo/papel, sem perder os demais.
 */
export function normalizeOutputConfig(
  role: OutputRole,
  value: unknown,
): OutputConfig {
  const fallback = defaultOutputConfig(role);
  const raw =
    value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  return {
    aspect: pick(raw.aspect, ASPECTS, fallback.aspect),
    customWidth: clampNumber(
      raw.customWidth,
      fallback.customWidth,
      OUTPUT_LIMITS.customWidth.min,
      OUTPUT_LIMITS.customWidth.max,
      true,
    ),
    customHeight: clampNumber(
      raw.customHeight,
      fallback.customHeight,
      OUTPUT_LIMITS.customHeight.min,
      OUTPUT_LIMITS.customHeight.max,
      true,
    ),
    safeMarginXPercent: clampNumber(
      raw.safeMarginXPercent,
      fallback.safeMarginXPercent,
      OUTPUT_LIMITS.safeMarginPercent.min,
      OUTPUT_LIMITS.safeMarginPercent.max,
    ),
    safeMarginYPercent: clampNumber(
      raw.safeMarginYPercent,
      fallback.safeMarginYPercent,
      OUTPUT_LIMITS.safeMarginPercent.min,
      OUTPUT_LIMITS.safeMarginPercent.max,
    ),
    fontScale: clampNumber(
      raw.fontScale,
      fallback.fontScale,
      OUTPUT_LIMITS.fontScale.min,
      OUTPUT_LIMITS.fontScale.max,
    ),
    align: pick(raw.align, ALIGNS, fallback.align),
    verticalAlign: pick(raw.verticalAlign, VERTICAL_ALIGNS, fallback.verticalAlign),
    mirror: typeof raw.mirror === "boolean" ? raw.mirror : fallback.mirror,
    showNextPhrase:
      typeof raw.showNextPhrase === "boolean"
        ? raw.showNextPhrase
        : fallback.showNextPhrase,
    background: pick(raw.background, BACKGROUNDS, fallback.background),
  };
}

/**
 * Todas as saídas normalizadas. Preferência antiga (sem `outputs`),
 * backup/nuvem de versão anterior ou dado corrompido ganham os padrões
 * por papel — migração sem perda do restante das preferências.
 */
export function normalizeOutputSettings(value: unknown): OutputSettings {
  const raw =
    value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  return {
    main: normalizeOutputConfig("main", raw.main),
    stage: normalizeOutputConfig("stage", raw.stage),
    stream: normalizeOutputConfig("stream", raw.stream),
    mobile: normalizeOutputConfig("mobile", raw.mobile),
  };
}

/** Troca a configuração de uma saída, já saneada (uso da interface). */
export function withOutputConfig(
  settings: OutputSettings,
  role: OutputRole,
  patch: Partial<OutputConfig>,
): OutputSettings {
  return {
    ...settings,
    [role]: normalizeOutputConfig(role, { ...settings[role], ...patch }),
  };
}

// ------------------------------------------------- proporção, área segura

/**
 * Razão largura/altura alvo da saída, ou null em "auto" (preenche a
 * janela). Personalizada inválida já foi saneada no normalize.
 */
export function aspectRatio(config: OutputConfig): number | null {
  switch (config.aspect) {
    case "auto":
      return null;
    case "16:9":
      return 16 / 9;
    case "9:16":
      return 9 / 16;
    case "1:1":
      return 1;
    case "4:5":
      return 4 / 5;
    case "4:3":
      return 4 / 3;
    case "21:9":
      return 21 / 9;
    case "custom":
      return config.customWidth / config.customHeight;
  }
}

export interface OutputBox {
  width: number;
  height: number;
  offsetX: number;
  offsetY: number;
}

/**
 * Caixa da saída dentro da janela: a maior caixa com a proporção alvo
 * que cabe sem cortar (letterbox/pillarbox centrado). Em "auto", a
 * janela inteira. Dimensão inválida devolve caixa zerada segura.
 */
export function fitAspectBox(
  viewportWidth: number,
  viewportHeight: number,
  config: OutputConfig,
): OutputBox {
  const width = Number.isFinite(viewportWidth) ? Math.max(0, viewportWidth) : 0;
  const height = Number.isFinite(viewportHeight) ? Math.max(0, viewportHeight) : 0;
  const ratio = aspectRatio(config);
  if (ratio === null || width === 0 || height === 0) {
    return { width, height, offsetX: 0, offsetY: 0 };
  }
  const viewportRatio = width / height;
  if (viewportRatio > ratio) {
    const fittedWidth = height * ratio;
    return {
      width: fittedWidth,
      height,
      offsetX: (width - fittedWidth) / 2,
      offsetY: 0,
    };
  }
  const fittedHeight = width / ratio;
  return {
    width,
    height: fittedHeight,
    offsetX: 0,
    offsetY: (height - fittedHeight) / 2,
  };
}

/**
 * Área segura dentro da caixa: recua as margens configuradas (X em % da
 * largura, Y em % da altura) para o conteúdo nunca encostar na borda
 * que o projetor/TV pode cortar. Nunca devolve tamanho negativo.
 */
export function safeAreaBox(box: OutputBox, config: OutputConfig): OutputBox {
  const insetX = (box.width * config.safeMarginXPercent) / 100;
  const insetY = (box.height * config.safeMarginYPercent) / 100;
  return {
    width: Math.max(0, box.width - insetX * 2),
    height: Math.max(0, box.height - insetY * 2),
    offsetX: box.offsetX + insetX,
    offsetY: box.offsetY + insetY,
  };
}

/**
 * Tamanho da fonte da frase em px para uma caixa: a fórmula aprovada do
 * telão (clamp por largura, faixas por comprimento em lib/phraseKey)
 * aplicada à largura da CAIXA — não da janela — vezes a escala da
 * saída, com teto pela altura para proporção larga/baixa (21:9, LED)
 * não estourar na vertical. É a mesma conta que o Stage expressa em
 * CSS (cqw/cqh); aqui ela é testável.
 */
export const PHRASE_FONT_TIERS = [
  { min: 36, widthPercent: 6.4, max: 88 },
  { min: 32, widthPercent: 5.4, max: 72 },
  { min: 28, widthPercent: 4.6, max: 60 },
  { min: 24, widthPercent: 3.8, max: 48 },
  { min: 20, widthPercent: 3.2, max: 40 },
] as const;

/** Teto da fonte como fração da altura da caixa (anti-corte vertical). */
export const PHRASE_MAX_HEIGHT_FRACTION = 0.15;

export function phraseFontSizePx(input: {
  boxWidth: number;
  boxHeight: number;
  tier: number;
  fontScale: number;
}): number {
  const tier =
    PHRASE_FONT_TIERS[
      Math.min(PHRASE_FONT_TIERS.length - 1, Math.max(0, Math.floor(input.tier) || 0))
    ];
  const width = Number.isFinite(input.boxWidth) ? Math.max(0, input.boxWidth) : 0;
  const height = Number.isFinite(input.boxHeight) ? Math.max(0, input.boxHeight) : 0;
  const scale = clampNumber(
    input.fontScale,
    1,
    OUTPUT_LIMITS.fontScale.min,
    OUTPUT_LIMITS.fontScale.max,
  );
  const byWidth = Math.min(
    tier.max,
    Math.max(tier.min, (width * tier.widthPercent) / 100),
  );
  const byHeight = height > 0 ? height * PHRASE_MAX_HEIGHT_FRACTION : byWidth;
  return Math.min(byWidth, byHeight) * scale;
}

// ------------------------------------------------------- fundo da saída

/** Cor sólida do chroma key, quando configurado. */
export function chromaColor(background: OutputBackground): string | null {
  if (background === "chroma-green") return "#00b140";
  if (background === "chroma-magenta") return "#ff00ff";
  if (background === "chroma-blue") return "#0000ff";
  return null;
}

/** A saída dispensa o fundo do tema (transparente ou chroma)? */
export function isKeyedBackground(background: OutputBackground): boolean {
  return background !== "theme";
}

// ------------------------------------------- conexão/recuperação por saída

export type OutputConnection =
  | "conectada"
  | "aguardando"
  | "reconectando"
  | "fechada";

/** Sem ack/heartbeat há mais que isto, a saída é dada como perdida. */
export const OUTPUT_STALE_MS = 6000;

export const OUTPUT_CONNECTION_LABELS: Record<OutputConnection, string> = {
  conectada: "Conectada",
  aguardando: "Aguardando abrir",
  reconectando: "Reconectando…",
  fechada: "Fechada",
};

/**
 * Status de uma saída a partir do último ack/heartbeat dela:
 * - janela conhecida fechada (handle.closed ou aviso "bye") = fechada,
 *   mesmo que o último heartbeat seja recente — o operador reabre num
 *   clique;
 * - nunca ouviu nada = aguardando;
 * - ouviu há pouco = conectada;
 * - ouvia e parou (travou, recarregou, perdeu o canal) = reconectando;
 *   se ela voltar, o handshake restaura o estado sozinho.
 */
export function outputConnectionStatus(input: {
  lastSeenAt: number | null;
  now: number;
  windowClosed?: boolean;
}): OutputConnection {
  if (input.windowClosed) return "fechada";
  if (input.lastSeenAt === null) return "aguardando";
  return input.now - input.lastSeenAt <= OUTPUT_STALE_MS
    ? "conectada"
    : "reconectando";
}

/** A saída caiu depois de estar viva? (merece alerta + reabrir) */
export function outputNeedsAttention(status: OutputConnection): boolean {
  return status === "reconectando" || status === "fechada";
}

// ------------------------------------------- janela: posição/tamanho/telas

/** Posição/tamanho lembrados da janela de uma saída (só neste computador). */
export interface WindowGeometry {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const GEOMETRY_LIMITS = {
  coordinate: { min: -10000, max: 10000 },
  width: { min: 320, max: 7680 },
  height: { min: 240, max: 4320 },
} as const;

/** Tamanho inicial de cada saída quando ainda não há posição lembrada. */
export const DEFAULT_WINDOW_SIZE: Record<OutputRole, { width: number; height: number }> = {
  main: { width: 1280, height: 720 },
  stage: { width: 1024, height: 600 },
  stream: { width: 1280, height: 720 },
  mobile: { width: 420, height: 780 },
};

/** Geometria vinda do armazenamento, saneada; inválida = null. */
export function normalizeWindowGeometry(value: unknown): WindowGeometry | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const numbers = [raw.x, raw.y, raw.width, raw.height];
  if (!numbers.every((item) => typeof item === "number" && Number.isFinite(item))) {
    return null;
  }
  return {
    x: clampNumber(raw.x, 0, GEOMETRY_LIMITS.coordinate.min, GEOMETRY_LIMITS.coordinate.max, true),
    y: clampNumber(raw.y, 0, GEOMETRY_LIMITS.coordinate.min, GEOMETRY_LIMITS.coordinate.max, true),
    width: clampNumber(raw.width, 1280, GEOMETRY_LIMITS.width.min, GEOMETRY_LIMITS.width.max, true),
    height: clampNumber(raw.height, 720, GEOMETRY_LIMITS.height.min, GEOMETRY_LIMITS.height.max, true),
  };
}

/** Mapa papel → geometria saneado (leitura do armazenamento local). */
export function normalizeWindowGeometries(
  value: unknown,
): Partial<Record<OutputRole, WindowGeometry>> {
  const raw =
    value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const result: Partial<Record<OutputRole, WindowGeometry>> = {};
  for (const role of OUTPUT_ROLES) {
    const geometry = normalizeWindowGeometry(raw[role]);
    if (geometry) result[role] = geometry;
  }
  return result;
}

/**
 * Recursos do window.open para uma saída: posição/tamanho lembrados
 * quando existem, senão o tamanho padrão do papel. Navegadores podem
 * ignorar posição (e popup precisa de gesto do usuário) — quem chama
 * trata o bloqueio com mensagem e o fallback nesta tela.
 */
export function windowFeatures(
  role: OutputRole,
  geometry?: WindowGeometry | null,
): string {
  const size = geometry ?? DEFAULT_WINDOW_SIZE[role];
  const parts = ["popup", `width=${size.width}`, `height=${size.height}`];
  if (geometry) {
    parts.push(`left=${geometry.x}`, `top=${geometry.y}`);
  }
  return parts.join(",");
}

/** Nome da janela por saída (reabrir foca a mesma; telão mantém o nome antigo). */
export function outputWindowName(role: OutputRole): string {
  return role === "main" ? "louvorpro-projecao" : `louvorpro-projecao-${role}`;
}

// ------------------------------------------------ detecção de telas

/** Tela detectada (Window Management API), já saneada. */
export interface ScreenInfo {
  label: string;
  left: number;
  top: number;
  width: number;
  height: number;
  isPrimary: boolean;
  isInternal: boolean;
}

/**
 * Saneia o resultado de `window.getScreenDetails()` (forma varia por
 * navegador; sem a API/permissão, quem chama cai no fallback manual de
 * arrastar a janela). Entrada qualquer vira lista segura.
 */
export function parseScreenDetails(value: unknown): ScreenInfo[] {
  if (!value || typeof value !== "object") return [];
  const screens = (value as Record<string, unknown>).screens;
  if (!Array.isArray(screens)) return [];
  const result: ScreenInfo[] = [];
  for (const item of screens.slice(0, 16)) {
    if (!item || typeof item !== "object") continue;
    const raw = item as Record<string, unknown>;
    const width =
      typeof raw.availWidth === "number" && raw.availWidth > 0
        ? raw.availWidth
        : typeof raw.width === "number"
          ? raw.width
          : 0;
    const height =
      typeof raw.availHeight === "number" && raw.availHeight > 0
        ? raw.availHeight
        : typeof raw.height === "number"
          ? raw.height
          : 0;
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
      continue;
    }
    result.push({
      label:
        typeof raw.label === "string" && raw.label.trim()
          ? raw.label.trim().slice(0, 80)
          : `Tela ${result.length + 1}`,
      left: clampNumber(
        typeof raw.availLeft === "number" ? raw.availLeft : raw.left,
        0,
        GEOMETRY_LIMITS.coordinate.min,
        GEOMETRY_LIMITS.coordinate.max,
        true,
      ),
      top: clampNumber(
        typeof raw.availTop === "number" ? raw.availTop : raw.top,
        0,
        GEOMETRY_LIMITS.coordinate.min,
        GEOMETRY_LIMITS.coordinate.max,
        true,
      ),
      width: clampNumber(width, 1280, GEOMETRY_LIMITS.width.min, GEOMETRY_LIMITS.width.max, true),
      height: clampNumber(height, 720, GEOMETRY_LIMITS.height.min, GEOMETRY_LIMITS.height.max, true),
      isPrimary: raw.isPrimary === true,
      isInternal: raw.isInternal === true,
    });
  }
  return result;
}

/** Geometria para abrir a saída ocupando uma tela detectada. */
export function geometryForScreen(screen: ScreenInfo): WindowGeometry {
  return {
    x: screen.left,
    y: screen.top,
    width: screen.width,
    height: screen.height,
  };
}
