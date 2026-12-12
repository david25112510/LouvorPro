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
  /** Poeira luminosa (partículas do canvas). */
  particle: string;
}

/**
 * Temas originais do LouvorPro — nenhum visual copiado de concorrentes.
 * Redesign do telão aprovado pelo David em 12/12/2026: profundidade com
 * névoa, feixes, halo, partículas e grão, mantendo o texto branco legível.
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
];

export function themeAt(index: number): Theme {
  const safe = ((index % THEMES.length) + THEMES.length) % THEMES.length;
  return THEMES[safe];
}
