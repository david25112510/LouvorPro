import type { PerformanceTier } from "./types";

/**
 * Performance no computador da igreja (Fase 18 da evolução, decisão
 * D27) — núcleo puro, sem React nem navegador.
 *
 * O LouvorPro roda em hardware modesto, com Wi-Fi instável e um telão
 * animado (névoa com blur, feixes, halo, partículas em canvas, fundo
 * reativo ao áudio). Este módulo decide, de forma testável, quanto
 * efeito cada aparelho aguenta:
 *
 * - o operador escolhe o modo ("auto" é o padrão) e a escolha fica
 *   NESTE computador (lib/repository.ts) — desempenho é do aparelho,
 *   não da conta: não sincroniza, não entra no backup;
 * - "auto" lê sinais baratos do navegador (núcleos, memória
 *   aproximada, economia de dados) e cai para equilibrado/leve em
 *   máquina fraca, sem o voluntário precisar saber o que é GPU;
 * - o nível resolvido viaja no estado da projeção (v11) como comando
 *   imediato, para a janela do telão aplicar o mesmo perfil;
 * - `prefers-reduced-motion` continua mandando por cima de tudo no
 *   Stage (acessibilidade não é preferência de desempenho).
 *
 * Medições antes/depois e como medir de novo: docs/PERFORMANCE.md.
 */

/** Escolha do operador neste computador. */
export type PerformanceMode = "auto" | PerformanceTier;

export const PERFORMANCE_MODES: readonly PerformanceMode[] = [
  "auto",
  "completo",
  "equilibrado",
  "leve",
];

export const PERFORMANCE_MODE_LABELS: Record<PerformanceMode, string> = {
  auto: "Automático (recomendado)",
  completo: "Completo (visual aprovado)",
  equilibrado: "Equilibrado (menos efeitos)",
  leve: "Leve (computador fraco)",
};

export const PERFORMANCE_TIER_LABELS: Record<PerformanceTier, string> = {
  completo: "completo",
  equilibrado: "equilibrado",
  leve: "leve",
};

/** Valor guardado quebrado/ausente volta para o automático. */
export function normalizePerformanceMode(value: unknown): PerformanceMode {
  return value === "completo" || value === "equilibrado" || value === "leve"
    ? value
    : "auto";
}

/** Nível que viaja no estado; ausente/quebrado = visual aprovado. */
export function normalizePerformanceTier(value: unknown): PerformanceTier {
  return value === "equilibrado" || value === "leve" ? value : "completo";
}

/** Sinais baratos do aparelho (todos opcionais: nem todo navegador expõe). */
export interface DeviceSignals {
  /** navigator.hardwareConcurrency. */
  hardwareConcurrency?: number;
  /** navigator.deviceMemory (GB aproximados, só Chromium). */
  deviceMemoryGb?: number;
  /** navigator.connection.saveData. */
  saveData?: boolean;
}

export interface ResolvedPerformance {
  tier: PerformanceTier;
  /** Por que este nível (para a tela explicar sem jargão). */
  reason: string;
}

/**
 * Resolve o modo escolhido + sinais do aparelho num nível concreto.
 * Escolha manual sempre vence; o automático só rebaixa com sinal
 * claro de máquina fraca — sem sinal nenhum, mantém o visual aprovado
 * (não punir quem tem computador bom só porque o navegador não conta).
 */
export function resolvePerformanceTier(
  mode: PerformanceMode,
  signals: DeviceSignals = {},
): ResolvedPerformance {
  if (mode !== "auto") {
    return { tier: mode, reason: "escolha manual do operador" };
  }
  const cores = signals.hardwareConcurrency;
  const memory = signals.deviceMemoryGb;
  if (
    (typeof cores === "number" && cores > 0 && cores <= 2) ||
    (typeof memory === "number" && memory > 0 && memory <= 2)
  ) {
    return {
      tier: "leve",
      reason: "automático: aparelho com poucos núcleos/memória",
    };
  }
  if (
    (typeof cores === "number" && cores > 0 && cores <= 4) ||
    (typeof memory === "number" && memory > 0 && memory <= 4) ||
    signals.saveData === true
  ) {
    return {
      tier: "equilibrado",
      reason: "automático: aparelho modesto ou economia de dados ligada",
    };
  }
  return { tier: "completo", reason: "automático: aparelho sem sinal de fraqueza" };
}

/**
 * O que cada nível liga/desliga no telão. "Completo" reproduz
 * exatamente o visual aprovado (fatores 1, blur original); os outros
 * cortam primeiro o que custa GPU sem mudar a leitura da letra:
 * blur grande da névoa, partículas, grão (mix-blend), halo com
 * sombra gigante e o filtro brightness/saturate do fundo reativo
 * (repintura da tela inteira a cada frame do pulso).
 */
export interface PerformanceProfile {
  tier: PerformanceTier;
  /** Fator sobre a quantidade de partículas do tema (0 = sem canvas). */
  particleFactor: number;
  /** Teto de devicePixelRatio do canvas de partículas. */
  particleDprCap: number;
  /** Blur da névoa em px (0 = sem filtro, só o gradiente). */
  mistBlurPx: number;
  /** Blur dos feixes em px. */
  beamBlurPx: number;
  /** Névoa/feixes/halo/chão visíveis (fundo do tema continua). */
  decor: boolean;
  /** Grão cinematográfico (mix-blend-mode: overlay é caro). */
  grain: boolean;
  /** Sombra gigante do halo (box-shadow de 70–90px). */
  haloGlow: boolean;
  /** Fundo reativo aplica filter brightness/saturate a cada frame. */
  reactiveFilter: boolean;
  /** Palavra que entra usa blur(3px) + rotateX (filtro por palavra). */
  wordBlur: boolean;
  /** Vídeo de fundo do tema pode tocar (leve mostra a cor de reserva). */
  backgroundVideo: boolean;
}

export const PERFORMANCE_PROFILES: Record<PerformanceTier, PerformanceProfile> = {
  completo: {
    tier: "completo",
    particleFactor: 1,
    particleDprCap: 1.5,
    mistBlurPx: 30,
    beamBlurPx: 6,
    decor: true,
    grain: true,
    haloGlow: true,
    reactiveFilter: true,
    wordBlur: true,
    backgroundVideo: true,
  },
  equilibrado: {
    tier: "equilibrado",
    particleFactor: 0.4,
    particleDprCap: 1,
    mistBlurPx: 14,
    beamBlurPx: 0,
    decor: true,
    grain: false,
    haloGlow: false,
    reactiveFilter: false,
    wordBlur: false,
    backgroundVideo: true,
  },
  leve: {
    tier: "leve",
    particleFactor: 0,
    particleDprCap: 1,
    mistBlurPx: 0,
    beamBlurPx: 0,
    decor: false,
    grain: false,
    haloGlow: false,
    reactiveFilter: false,
    wordBlur: false,
    backgroundVideo: false,
  },
};

export function performanceProfile(
  tier: PerformanceTier | undefined,
): PerformanceProfile {
  return PERFORMANCE_PROFILES[normalizePerformanceTier(tier)];
}

/**
 * Quantidade de partículas de fato: tema × perfil × teto pela área.
 * Puro para o teste provar que o leve zera e o equilibrado corta.
 */
export function particleBudget(input: {
  themeCount: number;
  profile: PerformanceProfile;
  areaPx: number;
  compact: boolean;
}): number {
  if (input.profile.particleFactor <= 0) return 0;
  const areaCap = input.compact
    ? Math.min(36, Math.floor(input.areaPx / 26000))
    : Math.min(90, Math.floor(input.areaPx / 22000));
  return Math.max(
    0,
    Math.min(
      Math.round(input.themeCount * input.profile.particleFactor),
      areaCap,
    ),
  );
}

/**
 * Renderização incremental de listas grandes (biblioteca com
 * centenas/milhares de músicas): mostra um lote e oferece "mostrar
 * mais" — sem virtualização complexa, sem perder o item focado nem a
 * ordem do teclado (o botão fica depois da lista).
 */
export const LIST_PAGE_SIZE = 60;

export function visibleSlice<T>(
  items: readonly T[],
  visibleCount: number,
): { visible: T[]; remaining: number } {
  const count = Math.max(0, Math.floor(visibleCount));
  return {
    visible: items.slice(0, count),
    remaining: Math.max(0, items.length - count),
  };
}
