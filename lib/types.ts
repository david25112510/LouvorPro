export interface Phrase {
  id: string;
  text: string;
  /** Rótulo da seção, ex.: "Verso", "Refrão" (opcional). */
  section?: string;
}

export interface Song {
  id: string;
  title: string;
  artist?: string;
  phrases: Phrase[];
  createdAt: string;
  updatedAt: string;
}

export type PulseMode = "off" | "demo" | "mic";

export interface Settings {
  themeIndex: number;
  /** Milissegundos entre cada palavra da animação. */
  wordMs: number;
  bpm: number;
  /** Sensibilidade da detecção do bumbo (0.5–2, maior = mais sensível). */
  sensitivity: number;
  pulseMode: PulseMode;
}

/** Estado enviado do operador para a janela de projeção. */
export interface ProjectionState {
  phrase: string;
  nextPhrase: string;
  songTitle: string;
  section?: string;
  themeIndex: number;
  wordMs: number;
  emergency: boolean;
  /** Muda a cada troca de frase para reiniciar a animação das palavras. */
  phraseKey: string;
  updatedAt: number;
}

export type ProjectionMessage =
  | { type: "state"; state: ProjectionState }
  | { type: "pulse"; strength: number };
