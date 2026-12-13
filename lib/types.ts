export interface Phrase {
  id: string;
  text: string;
  /** Rótulo da seção, ex.: "Verso", "Refrão" (opcional). */
  section?: string;
  /**
   * Slide personalizado (Fase 5): aviso, leitura, chamada etc. criado
   * pelo operador — projeta como frase, mas não é letra da música.
   */
  custom?: boolean;
}

/** Registro local de alteração da música (Fase 5): quando e o quê, em resumo. */
export interface SongHistoryEntry {
  /** ISO da alteração. */
  at: string;
  /** Resumo legível, ex.: "Tom alterado", "Letra editada". */
  summary: string;
}

/**
 * Música da biblioteca (Fase 5 — cadastro completo).
 *
 * Os campos além de título/artista/frases têm padrão seguro na leitura
 * (lib/schemas.ts): música antiga (local, backup v1 ou nuvem sem as
 * colunas novas) migra sem perda, ganhando listas vazias/false/0.
 * `artist` é o intérprete/ministério; compositores vão em `composers`.
 * CCLI/código interno, direitos e fonte só existem quando o usuário
 * informa — o produto nunca inventa nem busca letra fora (D9/D14).
 */
export interface Song {
  id: string;
  title: string;
  /** Título alternativo (ex.: como a igreja conhece a música). */
  alternateTitle?: string;
  /** Intérprete / ministério. */
  artist?: string;
  /** Compositores/autores, um por item. */
  composers: string[];
  album?: string;
  year?: number;
  /** Idioma da letra (padrão "pt-BR"). */
  language: string;
  /** Tom, ex.: "G", "D#m", "Bb". */
  musicalKey?: string;
  bpm?: number;
  /** Compasso, ex.: "4/4", "6/8". */
  timeSignature?: string;
  /** Duração aproximada em segundos. */
  durationSec?: number;
  /** Etiquetas livres (ex.: "ceia", "batismo"). */
  tags: string[];
  /** Categorias (ex.: "Adoração", "Celebração"). */
  categories: string[];
  notes?: string;
  /** CCLI ou código interno, quando informado pelo usuário. */
  ccli?: string;
  /** Direitos autorais, quando informados pelo usuário. */
  copyright?: string;
  /** Fonte da letra (quem forneceu / de onde a igreja copiou). */
  lyricsSource?: string;
  favorite: boolean;
  /** Arquivada: some das buscas padrão e do culto, sem excluir. */
  archived: boolean;
  /** ISO da exclusão suave (lixeira); ausente = ativa/arquivada. */
  deletedAt?: string;
  /** ISO da última vez projetada no telão. */
  lastUsedAt?: string;
  /** Quantas vezes foi projetada (conta ao entrar no telão). */
  useCount: number;
  /**
   * Ordem de execução: sequência de rótulos de seção, repetível
   * (ex.: ["Verso 1", "Refrão", "Verso 2", "Refrão", "Ponte", "Refrão"]).
   * Vazia = ordem natural das frases.
   */
  arrangement: string[];
  /** Histórico local de alterações (mais recente por último, teto na leitura). */
  history: SongHistoryEntry[];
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

/**
 * Plano do culto (Fase 6 da evolução).
 *
 * Um culto nomeado substitui o setlist simples como entidade principal:
 * vários cultos salvos, modelos reutilizáveis e histórico de realizados.
 * O setlist antigo (lista de ids) continua existindo como espelho legado
 * do culto ativo — backup/sync/nuvem antigos seguem lendo — e, na
 * migração, vira um culto sem data com os mesmos itens de música, sem
 * perda (lib/service-plan.ts, decisão D15).
 */
export type ServiceType =
  | "domingo-manha"
  | "domingo-noite"
  | "quarta"
  | "vigilia"
  | "conferencia"
  | "culto-jovem"
  | "santa-ceia"
  | "batismo"
  | "ensaio"
  | "personalizado";

/** Tipos de item do plano além de música. */
export type PlanItemType =
  | "song"
  | "bible"
  | "text"
  | "image"
  | "video"
  | "audio"
  | "countdown"
  | "clock"
  | "black"
  | "logo"
  | "custom";

export interface PlanItem {
  id: string;
  type: PlanItemType;
  title: string;
  notes?: string;
  /** Responsável pelo item (ministro, banda, mídia…). */
  responsible?: string;
  /** Duração estimada em segundos (música sem duração usa a do cadastro). */
  durationSec?: number;
  /** Tema/fundo próprio do item; ausente = tema geral do operador. */
  themeIndex?: number;
  /** Transição própria do item; ausente = transição geral. */
  transition?: TransitionSettings;
  /** Bloco do culto (abertura, louvor, palavra, ceia, encerramento…). */
  group?: string;
  /** type=song: id da música (pode repetir no mesmo culto). */
  songId?: string;
  /** type=bible: referência, ex.: "João 3:16" (busca na Bíblia embutida). */
  bibleReference?: string;
  /**
   * Texto do item: aviso (text), versículo informado (bible, quando o
   * operador prefere o texto próprio), item personalizado (custom) ou
   * legenda da contagem/relógio/mídia.
   */
  body?: string;
  /**
   * type=image/video/audio: referência informada pelo usuário — URL
   * http(s) ou nome/caminho de arquivo local. Nesta fase não há
   * biblioteca de mídia: referência local ou que falha mostra
   * "mídia não carregada" no telão, sem quebrar o culto.
   */
  mediaRef?: string;
  /** type=countdown: duração da contagem regressiva em segundos. */
  countdownSec?: number;
}

export interface ServicePlan {
  id: string;
  name: string;
  /** Data do culto (AAAA-MM-DD); ausente = sem data (ex.: setlist migrado). */
  date?: string;
  /** Horário (HH:MM). */
  time?: string;
  type: ServiceType;
  /** Responsável/ministro do culto. */
  leader?: string;
  notes?: string;
  /** Modelo reutilizável: não é um culto datado, é a base para criar cultos. */
  isTemplate: boolean;
  /** ISO de quando foi marcado como realizado (histórico). */
  completedAt?: string;
  items: PlanItem[];
  createdAt: string;
  updatedAt: string;
}

/** Conteúdo de item do plano no telão (Fase 6, ProjectionState v3). */
export interface PlanProjection {
  itemId: string;
  kind: "text" | "custom" | "countdown" | "clock" | "image" | "video" | "audio";
  title: string;
  body?: string;
  mediaRef?: string;
  /** Contagem: instante final (epoch ms); a projeção conta sozinha. */
  countdownEndsAt?: number;
  countdownSec?: number;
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
 * pausar animações, transição e logo da igreja. Versão 3 (Fase 6): item
 * do plano do culto (`planItemId`/`planItem` — aviso, contagem, relógio,
 * mídia). Todos os campos novos são opcionais no tipo e preenchidos com
 * padrões seguros na leitura (lib/schemas.ts), então estados antigos
 * (v1/v2, sem esses campos) continuam válidos e uma projeção antiga
 * ignora o que não conhece (a frase/título do item viajam nos campos
 * clássicos como reserva).
 */
export interface ProjectionState {
  version?: 1 | 2 | 3;
  phrase: string;
  nextPhrase: string;
  songTitle: string;
  /** Id da música ao vivo (Fase 5: registra utilização); ausente em estados antigos/Bíblia. */
  songId?: string;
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
  /** Fase 6: item do plano ao vivo (qualquer tipo, inclusive música). */
  planItemId?: string;
  /** Fase 6: conteúdo projetável de item não-música/não-Bíblia. */
  planItem?: PlanProjection;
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
