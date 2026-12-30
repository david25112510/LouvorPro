import { DEFAULT_REACTION } from "./beat-detector";
import type { ResolvedTheme } from "./types";

/**
 * Temas embutidos do LouvorPro (Fase 8 da evolução, decisão D17).
 *
 * Os 5 primeiros são os temas originais aprovados pelo David em
 * 12/12/2026 — mesmos valores visuais de sempre (fundo em camadas,
 * névoa, feixes, halo, partículas, grão, vinheta, Archivo pesada,
 * palavra atual dourada, pulso), agora também no formato resolvido do
 * estúdio para poderem ser duplicados e personalizados. Os 5 seguintes
 * são variações originais de conferência no mesmo padrão (dourado
 * clássico, azul profundo, vinho, verde esmeralda, monocromático).
 * Nenhum visual copiado de concorrentes.
 *
 * A ordem importa: o índice legado (`themeIndex`, Fases 0–7) aponta
 * para esta lista — os originais mantêm os índices 0–4.
 */

export interface Theme {
  name: string;
  /** Fundo base em camadas (gradientes originais, duas matizes). */
  background: string;
  /** Cor da palavra atual durante a animação (dourado luminoso). */
  highlight: string;
  /** Névoa luminosa que deriva sobre o fundo. */
  mist: string;
  /** Feixes de luz que balançam do topo. */
  beam: string;
  /** Anéis de halo atrás da letra. */
  halo: string;
  /** Brilho no chão, na base do telão. */
  floor: string;
  /** Poeira luminosa (partículas do canvas), "r,g,b". */
  particle: string;
}

/**
 * Formato legado dos temas (vitrine do design system e reserva de
 * projeção antiga). Os valores dos 5 originais são os aprovados,
 * intactos; os novos seguem o mesmo padrão de camadas.
 */
export const THEMES: Theme[] = [
  {
    name: "Verde-azulado",
    background:
      "radial-gradient(ellipse at 28% 18%, rgba(20,184,166,.38) 0%, transparent 55%), radial-gradient(ellipse at 78% 82%, rgba(13,148,136,.42) 0%, transparent 52%), radial-gradient(ellipse at 60% 40%, rgba(8,145,178,.20) 0%, transparent 60%), linear-gradient(160deg, #042f2e, #022c22 58%, #01120f)",
    highlight: "#fde68a",
    mist: "rgba(45,212,191,.20)",
    beam: "rgba(94,234,212,.16)",
    halo: "rgba(45,212,191,.35)",
    floor: "rgba(20,184,166,.30)",
    particle: "190,242,230",
  },
  {
    name: "Laranja queimado",
    background:
      "radial-gradient(ellipse at 72% 14%, rgba(234,88,12,.40) 0%, transparent 55%), radial-gradient(ellipse at 18% 86%, rgba(194,65,12,.44) 0%, transparent 52%), radial-gradient(ellipse at 45% 45%, rgba(220,38,38,.18) 0%, transparent 60%), linear-gradient(200deg, #431407, #290f04 58%, #140701)",
    highlight: "#fde68a",
    mist: "rgba(251,146,60,.20)",
    beam: "rgba(253,186,116,.16)",
    halo: "rgba(249,115,22,.35)",
    floor: "rgba(234,88,12,.30)",
    particle: "255,224,196",
  },
  {
    name: "Roxo índigo",
    background:
      "radial-gradient(ellipse at 50% 0%, rgba(79,70,229,.44) 0%, transparent 60%), radial-gradient(ellipse at 86% 90%, rgba(147,51,234,.40) 0%, transparent 52%), radial-gradient(ellipse at 15% 60%, rgba(37,99,235,.20) 0%, transparent 58%), linear-gradient(180deg, #1e1b4b, #120e33 58%, #07051c)",
    highlight: "#fde68a",
    mist: "rgba(167,139,250,.20)",
    beam: "rgba(196,181,253,.16)",
    halo: "rgba(139,92,246,.38)",
    floor: "rgba(124,58,237,.30)",
    particle: "221,214,254",
  },
  {
    name: "Rosa vinho",
    background:
      "radial-gradient(ellipse at 14% 28%, rgba(219,39,119,.38) 0%, transparent 55%), radial-gradient(ellipse at 90% 72%, rgba(190,24,93,.44) 0%, transparent 52%), radial-gradient(ellipse at 55% 40%, rgba(147,51,234,.16) 0%, transparent 60%), linear-gradient(150deg, #500724, #33051a 58%, #1a020d)",
    highlight: "#fde68a",
    mist: "rgba(244,114,182,.20)",
    beam: "rgba(249,168,212,.15)",
    halo: "rgba(236,72,153,.35)",
    floor: "rgba(219,39,119,.30)",
    particle: "252,220,235",
  },
  {
    name: "Dourado",
    background:
      "radial-gradient(ellipse at 50% 112%, rgba(217,119,6,.46) 0%, transparent 60%), radial-gradient(ellipse at 10% 8%, rgba(202,138,4,.36) 0%, transparent 48%), radial-gradient(ellipse at 85% 35%, rgba(180,83,9,.20) 0%, transparent 58%), linear-gradient(170deg, #422006, #2a1503 58%, #120901)",
    highlight: "#fef3c7",
    mist: "rgba(251,191,36,.18)",
    beam: "rgba(253,224,171,.15)",
    halo: "rgba(245,158,11,.38)",
    floor: "rgba(217,119,6,.32)",
    particle: "254,240,199",
  },
  // ---- Variações de conferência (Fase 8), mesmo padrão visual ----
  {
    name: "Dourado clássico",
    background:
      "radial-gradient(ellipse at 50% -8%, rgba(245,158,11,.40) 0%, transparent 58%), radial-gradient(ellipse at 88% 88%, rgba(180,83,9,.38) 0%, transparent 52%), radial-gradient(ellipse at 12% 70%, rgba(217,119,6,.18) 0%, transparent 58%), linear-gradient(165deg, #3a2403, #241503 58%, #0f0801)",
    highlight: "#fde68a",
    mist: "rgba(251,191,36,.18)",
    beam: "rgba(253,230,138,.15)",
    halo: "rgba(245,158,11,.38)",
    floor: "rgba(217,119,6,.32)",
    particle: "254,240,199",
  },
  {
    name: "Azul profundo",
    background:
      "radial-gradient(ellipse at 50% 0%, rgba(37,99,235,.42) 0%, transparent 60%), radial-gradient(ellipse at 84% 86%, rgba(14,165,233,.34) 0%, transparent 52%), radial-gradient(ellipse at 14% 55%, rgba(99,102,241,.20) 0%, transparent 58%), linear-gradient(180deg, #0a1e42, #06122b 58%, #02060f)",
    highlight: "#fde68a",
    mist: "rgba(96,165,250,.20)",
    beam: "rgba(147,197,253,.16)",
    halo: "rgba(59,130,246,.36)",
    floor: "rgba(37,99,235,.30)",
    particle: "191,219,254",
  },
  {
    name: "Vinho conferência",
    background:
      "radial-gradient(ellipse at 20% 12%, rgba(159,18,57,.44) 0%, transparent 55%), radial-gradient(ellipse at 86% 80%, rgba(136,19,55,.40) 0%, transparent 52%), radial-gradient(ellipse at 55% 42%, rgba(147,51,234,.16) 0%, transparent 60%), linear-gradient(155deg, #3d0a1e, #260613 58%, #12020a)",
    highlight: "#fef3c7",
    mist: "rgba(251,113,133,.18)",
    beam: "rgba(253,164,175,.15)",
    halo: "rgba(225,29,72,.36)",
    floor: "rgba(159,18,57,.30)",
    particle: "255,228,230",
  },
  {
    name: "Verde esmeralda",
    background:
      "radial-gradient(ellipse at 26% 16%, rgba(16,185,129,.40) 0%, transparent 55%), radial-gradient(ellipse at 80% 84%, rgba(5,150,105,.38) 0%, transparent 52%), radial-gradient(ellipse at 58% 38%, rgba(132,204,22,.16) 0%, transparent 60%), linear-gradient(170deg, #06301f, #04241a 58%, #01120c)",
    highlight: "#fef3c7",
    mist: "rgba(52,211,153,.20)",
    beam: "rgba(110,231,183,.16)",
    halo: "rgba(16,185,129,.36)",
    floor: "rgba(5,150,105,.30)",
    particle: "209,250,229",
  },
  {
    name: "Monocromático",
    background:
      "radial-gradient(ellipse at 50% 0%, rgba(212,212,216,.28) 0%, transparent 58%), radial-gradient(ellipse at 85% 88%, rgba(161,161,170,.22) 0%, transparent 52%), radial-gradient(ellipse at 15% 60%, rgba(113,113,122,.16) 0%, transparent 58%), linear-gradient(180deg, #1c1c22, #101014 58%, #050506)",
    highlight: "#fafafa",
    mist: "rgba(212,212,216,.16)",
    beam: "rgba(228,228,231,.13)",
    halo: "rgba(161,161,170,.32)",
    floor: "rgba(113,113,122,.28)",
    particle: "244,244,245",
  },
];

export function themeAt(index: number): Theme {
  const safe = ((index % THEMES.length) + THEMES.length) % THEMES.length;
  return THEMES[safe];
}

/** Ids estáveis dos embutidos, na mesma ordem de THEMES (índice legado). */
export const BUILTIN_THEME_IDS = [
  "verde-azulado",
  "laranja-queimado",
  "roxo-indigo",
  "rosa-vinho",
  "dourado",
  "dourado-classico",
  "azul-profundo",
  "vinho-conferencia",
  "verde-esmeralda",
  "monocromatico",
] as const;

export type BuiltinThemeId = (typeof BUILTIN_THEME_IDS)[number];

export function isBuiltinThemeId(id: unknown): id is BuiltinThemeId {
  return (
    typeof id === "string" &&
    (BUILTIN_THEME_IDS as readonly string[]).includes(id)
  );
}

/** Índice legado de um embutido; -1 se não for embutido. */
export function builtinThemeIndex(id: string): number {
  return (BUILTIN_THEME_IDS as readonly string[]).indexOf(id);
}

/** Embutido do índice legado (com volta, como themeAt sempre fez). */
export function builtinThemeIdAt(index: number): BuiltinThemeId {
  const safe =
    ((index % BUILTIN_THEME_IDS.length) + BUILTIN_THEME_IDS.length) %
    BUILTIN_THEME_IDS.length;
  return BUILTIN_THEME_IDS[safe];
}

interface BuiltinSpec {
  stops: [string, string, string];
  angle: number;
  mistColor: string;
  mistIntensity: number;
  beamColor: string;
  beamIntensity: number;
  haloColor: string;
  haloIntensity: number;
  floorColor: string;
  floorIntensity: number;
  particleColor: string;
}

/**
 * Cores estruturadas de cada embutido, extraídas dos valores aprovados:
 * as intensidades reproduzem os alfas originais sobre as bases do
 * Stage (névoa 0,20 · feixe 0,16 · halo 0,35 · chão 0,30).
 */
const BUILTIN_SPECS: BuiltinSpec[] = [
  {
    stops: ["#042f2e", "#022c22", "#01120f"], angle: 160,
    mistColor: "#2dd4bf", mistIntensity: 1,
    beamColor: "#5eead4", beamIntensity: 1,
    haloColor: "#2dd4bf", haloIntensity: 1,
    floorColor: "#14b8a6", floorIntensity: 1,
    particleColor: "#bef2e6",
  },
  {
    stops: ["#431407", "#290f04", "#140701"], angle: 200,
    mistColor: "#fb923c", mistIntensity: 1,
    beamColor: "#fdba74", beamIntensity: 1,
    haloColor: "#f97316", haloIntensity: 1,
    floorColor: "#ea580c", floorIntensity: 1,
    particleColor: "#ffe0c4",
  },
  {
    stops: ["#1e1b4b", "#120e33", "#07051c"], angle: 180,
    mistColor: "#a78bfa", mistIntensity: 1,
    beamColor: "#c4b5fd", beamIntensity: 1,
    haloColor: "#8b5cf6", haloIntensity: 38 / 35,
    floorColor: "#7c3aed", floorIntensity: 1,
    particleColor: "#ddd6fe",
  },
  {
    stops: ["#500724", "#33051a", "#1a020d"], angle: 150,
    mistColor: "#f472b6", mistIntensity: 1,
    beamColor: "#f9a8d4", beamIntensity: 15 / 16,
    haloColor: "#ec4899", haloIntensity: 1,
    floorColor: "#db2777", floorIntensity: 1,
    particleColor: "#fcdceb",
  },
  {
    stops: ["#422006", "#2a1503", "#120901"], angle: 170,
    mistColor: "#fbbf24", mistIntensity: 18 / 20,
    beamColor: "#fde0ab", beamIntensity: 15 / 16,
    haloColor: "#f59e0b", haloIntensity: 38 / 35,
    floorColor: "#d97706", floorIntensity: 32 / 30,
    particleColor: "#fef0c7",
  },
  {
    stops: ["#3a2403", "#241503", "#0f0801"], angle: 165,
    mistColor: "#fbbf24", mistIntensity: 18 / 20,
    beamColor: "#fde68a", beamIntensity: 15 / 16,
    haloColor: "#f59e0b", haloIntensity: 38 / 35,
    floorColor: "#d97706", floorIntensity: 32 / 30,
    particleColor: "#fef0c7",
  },
  {
    stops: ["#0a1e42", "#06122b", "#02060f"], angle: 180,
    mistColor: "#60a5fa", mistIntensity: 1,
    beamColor: "#93c5fd", beamIntensity: 1,
    haloColor: "#3b82f6", haloIntensity: 36 / 35,
    floorColor: "#2563eb", floorIntensity: 1,
    particleColor: "#bfdbfe",
  },
  {
    stops: ["#3d0a1e", "#260613", "#12020a"], angle: 155,
    mistColor: "#fb7185", mistIntensity: 18 / 20,
    beamColor: "#fda4af", beamIntensity: 15 / 16,
    haloColor: "#e11d48", haloIntensity: 36 / 35,
    floorColor: "#9f1239", floorIntensity: 1,
    particleColor: "#ffe4e6",
  },
  {
    stops: ["#06301f", "#04241a", "#01120c"], angle: 170,
    mistColor: "#34d399", mistIntensity: 1,
    beamColor: "#6ee7b7", beamIntensity: 1,
    haloColor: "#10b981", haloIntensity: 36 / 35,
    floorColor: "#059669", floorIntensity: 1,
    particleColor: "#d1fae5",
  },
  {
    stops: ["#1c1c22", "#101014", "#050506"], angle: 180,
    mistColor: "#d4d4d8", mistIntensity: 16 / 20,
    beamColor: "#e4e4e7", beamIntensity: 13 / 16,
    haloColor: "#a1a1aa", haloIntensity: 32 / 35,
    floorColor: "#71717a", floorIntensity: 28 / 30,
    particleColor: "#f4f4f5",
  },
];

/**
 * Padrões aprovados do telão, compartilhados por todos os embutidos:
 * Archivo pesada, palavra atual dourada, névoa/feixes/halo/partículas,
 * grão 0,07, vinheta cheia, pulso 1. Personalizar parte daqui.
 */
export const APPROVED_THEME_DEFAULTS = {
  textColor: "#ffffff",
  particleCount: 90,
  particleSpeed: 1,
  particleGlow: 0.8,
  grain: 0.07,
  vignette: 1,
  fontFamily: "archivo",
  fontWeight: 900,
  fontScale: 1,
  letterSpacing: 0.025,
  lineHeight: 1.16,
  textShadow: 1,
  textGlow: 1,
  uppercase: true,
  align: "center",
  verticalAlign: "center",
  wordAnimation: "nenhuma",
  wordSpeed: 1,
  pulseIntensity: 1,
} as const;

/** Reação aprovada dos embutidos (Fase 9): todos os modos em 1. */
export const APPROVED_REACTION = { ...DEFAULT_REACTION };

/** Os 10 embutidos no formato resolvido do estúdio (restauráveis). */
export const BUILTIN_THEMES: ResolvedTheme[] = THEMES.map((legacy, index) => {
  const spec = BUILTIN_SPECS[index];
  return {
    id: BUILTIN_THEME_IDS[index],
    name: legacy.name,
    builtin: true,
    background: {
      kind: "gradient",
      stops: [...spec.stops],
      angle: spec.angle,
      color: spec.stops[2],
      // Camadas radiais originais, intactas.
      css: legacy.background,
      overlay: 0,
      fit: "cover",
    },
    highlightColor: legacy.highlight,
    mistColor: spec.mistColor,
    mistIntensity: spec.mistIntensity,
    beamColor: spec.beamColor,
    beamIntensity: spec.beamIntensity,
    haloColor: spec.haloColor,
    haloIntensity: spec.haloIntensity,
    floorColor: spec.floorColor,
    floorIntensity: spec.floorIntensity,
    particleColor: spec.particleColor,
    ...APPROVED_THEME_DEFAULTS,
    reaction: { ...APPROVED_REACTION },
  };
});

export function builtinTheme(id: string): ResolvedTheme | null {
  return BUILTIN_THEMES.find((theme) => theme.id === id) ?? null;
}

/** Embutido resolvido do índice legado (com volta, como themeAt). */
export function builtinThemeAt(index: number): ResolvedTheme {
  return builtinTheme(builtinThemeIdAt(index)) ?? BUILTIN_THEMES[0];
}
