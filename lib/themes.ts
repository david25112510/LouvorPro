export interface Theme {
  name: string;
  /** Fundo em camadas (gradientes originais). */
  background: string;
  /** Cor da palavra atual durante a animação. */
  highlight: string;
}

/** Temas originais do LouvorPro — nenhum visual copiado de concorrentes. */
export const THEMES: Theme[] = [
  {
    name: "Verde-azulado",
    background:
      "radial-gradient(ellipse at 30% 20%, #134e4a 0%, transparent 55%), radial-gradient(ellipse at 75% 80%, #0f766e 0%, transparent 50%), linear-gradient(160deg, #042f2e, #022c22 60%, #011a16)",
    highlight: "#fde68a",
  },
  {
    name: "Laranja queimado",
    background:
      "radial-gradient(ellipse at 70% 15%, #7c2d12 0%, transparent 55%), radial-gradient(ellipse at 20% 85%, #9a3412 0%, transparent 50%), linear-gradient(200deg, #431407, #290f04 60%, #180a02)",
    highlight: "#fde68a",
  },
  {
    name: "Roxo índigo",
    background:
      "radial-gradient(ellipse at 50% 0%, #312e81 0%, transparent 60%), radial-gradient(ellipse at 85% 90%, #6d28d9 0%, transparent 50%), linear-gradient(180deg, #1e1b4b, #120e33 60%, #0a0724)",
    highlight: "#fde68a",
  },
  {
    name: "Rosa vinho",
    background:
      "radial-gradient(ellipse at 15% 30%, #831843 0%, transparent 55%), radial-gradient(ellipse at 90% 70%, #be185d 0%, transparent 50%), linear-gradient(150deg, #500724, #33051a 60%, #1f0310)",
    highlight: "#fde68a",
  },
  {
    name: "Dourado",
    background:
      "radial-gradient(ellipse at 50% 110%, #713f12 0%, transparent 60%), radial-gradient(ellipse at 10% 10%, #a16207 0%, transparent 45%), linear-gradient(170deg, #422006, #2a1503 60%, #170c02)",
    highlight: "#fef3c7",
  },
];

export function themeAt(index: number): Theme {
  const safe = ((index % THEMES.length) + THEMES.length) % THEMES.length;
  return THEMES[safe];
}
