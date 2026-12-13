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

/** Trecho bíblico projetado (Fase 2), já quebrado em telas navegáveis. */
export interface BibleProjection {
  /** Referência em destaque, ex.: "João 3:16". */
  label: string;
  /** Versão exibida, ex.: "Bíblia Livre (BLIVRE)". */
  version: string;
  /** Crédito obrigatório da licença, discreto no rodapé da tela. */
  credit: string;
  /** Telas do trecho; cada tela é uma lista de versículos. */
  pages: { number: number; text: string }[][];
  pageIndex: number;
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
  /** Sequência crescente dentro da sessão do operador (ignora mensagens velhas). */
  seq?: number;
  /** Identifica a aba/sessão do operador que publicou o estado. */
  session?: string;
  /** Presente quando o telão mostra um versículo em vez da letra. */
  bible?: BibleProjection;
}

export type ProjectionMessage =
  | { type: "state"; state: ProjectionState }
  | { type: "pulse"; strength: number }
  /** Janela de projeção pede o estado atual ao operador (reconexão). */
  | { type: "request-state"; requestId?: string };
