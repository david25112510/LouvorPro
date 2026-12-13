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

/**
 * Modo do operador (Fase 4 da evolução):
 * - "direct": selecionar/avançar vai ao telão na hora (fluxo do voluntário,
 *   padrão — preserva o comportamento das Fases 0–3);
 * - "preview": selecionar/avançar mexe só na pré-visualização; o telão só
 *   muda no comando explícito "Enviar ao vivo". Comandos de segurança
 *   (emergência, tela preta, logo, ocultar, congelar, pausar) são imediatos
 *   nos dois modos.
 */
export type OperatorMode = "direct" | "preview";

/** Transição básica entre conteúdos no telão. */
export type TransitionType = "none" | "fade" | "slide" | "zoom";

export interface TransitionSettings {
  type: TransitionType;
  durationMs: number;
}

/** O que o telão mostra além do conteúdo (comandos imediatos da Fase 4). */
export type DisplayMode = "content" | "black" | "logo" | "hidden";

/** Ações com atalho de teclado personalizável (Fase 4). */
export type ShortcutAction =
  | "next"
  | "prev"
  | "sendLive"
  | "emergency"
  | "black"
  | "logo"
  | "hidden"
  | "freeze"
  | "pauseAnimations"
  | "theme"
  | "bibleSearch";

/**
 * Mapa ação → código físico da tecla (`KeyboardEvent.code`, ex.: "Space",
 * "ArrowLeft", "KeyT"). String vazia = ação sem atalho. A validação e os
 * padrões vivem em lib/operator.ts.
 */
export type ShortcutMap = Record<ShortcutAction, string>;

export interface Settings {
  themeIndex: number;
  /** Milissegundos entre cada palavra da animação. */
  wordMs: number;
  bpm: number;
  /** Sensibilidade da detecção do bumbo (0.5–2, maior = mais sensível). */
  sensitivity: number;
  pulseMode: PulseMode;
  /** Direto (padrão) ou prévia com "Enviar ao vivo" — ver OperatorMode. */
  operatorMode: OperatorMode;
  /** Modo simplificado do voluntário (frase atual/próxima + avançar/voltar). */
  simpleMode: boolean;
  transitionType: TransitionType;
  /** Duração da transição no telão, em ms (0–2000). */
  transitionMs: number;
  shortcuts: ShortcutMap;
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

/**
 * Estado enviado do operador para a janela de projeção.
 *
 * Versão 2 (Fase 4): comandos de exibição (preta/logo/ocultar), congelar,
 * pausar animações, transição e logo da igreja. Todos os campos novos são
 * opcionais no tipo e preenchidos com padrões seguros na leitura
 * (lib/schemas.ts), então estados antigos (v1, sem esses campos) continuam
 * válidos e uma projeção antiga ignora o que não conhece.
 */
export interface ProjectionState {
  version?: 1 | 2;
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
  /** content = letra/versículo; black/logo/hidden = comandos imediatos. */
  displayMode?: DisplayMode;
  /** Congelado: o telão ignora trocas de conteúdo até descongelar. */
  frozen?: boolean;
  /** Animações pausadas: letra inteira visível, fundo parado, sem pulso. */
  animationsPaused?: boolean;
  transition?: TransitionSettings;
  /**
   * Logo da igreja como data URL (png/jpeg/webp/svg, até 1,5 MB).
   * Só viaja no estado quando displayMode é "logo", para não pesar nas
   * publicações de letra; a cópia guardada fica no navegador do operador.
   */
  churchLogoDataUrl?: string;
}

export type ProjectionMessage =
  | { type: "state"; state: ProjectionState }
  | { type: "pulse"; strength: number }
  /** Janela de projeção pede o estado atual ao operador (reconexão). */
  | { type: "request-state"; requestId?: string }
  /** Projeção confirma que recebeu/aplicou um estado (handshake). */
  | { type: "ack"; seq?: number; session?: string; at: number }
  /** Projeção viva avisa periodicamente (o operador deriva o status). */
  | { type: "heartbeat"; seq?: number; session?: string; at: number };
