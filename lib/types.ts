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
  /**
   * Cifra da frase em ChordPro simples (D37), ex.: "[G]Santo, [D]santo".
   * Só aparece no retorno de palco e, se o operador ligar, na letra
   * no celular do músico — nunca no telão nem na transmissão. A
   * transposição é de exibição e não altera este campo.
   */
  chords?: string;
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
 * CCLI/código interno e direitos só existem quando o usuário
 * informa — o produto nunca inventa. A fonte da letra também pode
 * vir da busca online pontual do operador (Vagalume ou LRCLIB,
 * D32), sempre registrada em `lyricsSource` com a data da
 * importação — no Vagalume, também com o link da música lá.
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
  /**
   * Tema próprio da música (Fase 8): id de tema embutido ou
   * personalizado. Ausente = herda do culto/padrão global. A prioridade
   * de resolução é item do plano > música > culto > padrão global
   * (lib/theme-studio.ts, decisão D17).
   */
  themeId?: string;
  /** Histórico local de alterações (mais recente por último, teto na leitura). */
  history: SongHistoryEntry[];
  phrases: Phrase[];
  createdAt: string;
  updatedAt: string;
}

export type PulseMode = "off" | "demo" | "mic";

/**
 * Áudio reativo e sincronização musical (Fase 9 da evolução, D18).
 *
 * `Settings.pulseMode`/`bpm`/`sensitivity` continuam sendo a fonte
 * legada (cliente antigo lê e escreve); `Settings.audio` guarda o que
 * a Fase 9 acrescenta. Fonte "linha/mesa" é `pulseMode: "mic"` com
 * `audio.inputKind: "line"` — para o navegador é o mesmo dispositivo
 * de entrada, muda a orientação ao operador. A lógica pura (detector,
 * BPM, calibração, reação) vive em lib/beat-detector.ts.
 */
export type AudioInputKind = "mic" | "line";

/** Modos de reação do fundo à batida, combináveis (0 = desligado, 1 = aprovado). */
export interface ReactionSettings {
  /** Pulso de luz: brilho/escala do fundo, névoa e brilho no chão. */
  light: number;
  /** Expansão dos anéis de halo. */
  halo: number;
  /** Partículas acelerando e brilhando. */
  particles: number;
  /** Feixes de luz acendendo. */
  beams: number;
  /** Brilho da palavra atual. */
  wordGlow: number;
}

export interface AudioSettings {
  /** Microfone ou entrada de linha/mesa (quando pulseMode é "mic"). */
  inputKind: AudioInputKind;
  /** Dispositivo de entrada escolhido; ausente = padrão do navegador. */
  deviceId?: string;
  /** Ganho aplicado antes da detecção (0,2–3). */
  gain: number;
  /** Tempo mínimo entre batidas, em ms (100–500). */
  minIntervalMs: number;
  /**
   * Dominância mínima dos graves (0–0,9): fração da energia total que
   * precisa estar nos graves para contar como bumbo — rejeita voz/ruído.
   */
  bassDominance: number;
  /** Limiar que acompanha o ruído do ambiente (ligado por padrão). */
  adaptiveThreshold: boolean;
  /** Tempos por compasso para acento/contagem (2–12; compasso da música manda). */
  beatsPerBar: number;
  /** Reação do fundo escolhida pelo operador (multiplica a do tema). */
  reaction: ReactionSettings;
  /**
   * Intensidade da reação por saída (0–1): telão pleno; retorno do
   * palco discreto; transmissão/celular desligados por padrão.
   */
  outputIntensity: Record<OutputRole, number>;
  /** Retorno do palco mostra BPM estimado. */
  showStageTempo: boolean;
  /** Retorno do palco mostra compasso/tempo atual. */
  showStageBar: boolean;
  /** BPM cadastrado da música vira referência do metrônomo/demo. */
  useSongBpm: boolean;
  /**
   * Avanço automático de frases por compassos: DESLIGADO por padrão,
   * só anda dentro da música e qualquer ação manual cancela.
   */
  autoAdvanceEnabled: boolean;
  /** Compassos por frase no avanço automático (1–16). */
  autoAdvanceBars: number;
}

/** Configuração de áudio que viaja no estado da projeção (v6). */
export interface ProjectionAudio {
  reaction: ReactionSettings;
  outputIntensity: Record<OutputRole, number>;
  showStageTempo: boolean;
  showStageBar: boolean;
}

/** Tempo musical ao vivo, transportado junto de cada pulso. */
export interface TempoInfo {
  /** BPM estimado (microfone) ou do metrônomo; null sem estimativa. */
  bpm: number | null;
  /** Confiança da estimativa (0–1); metrônomo = 1. */
  confidence: number;
  /** Tempo dentro do compasso (0 = tempo 1, acento). */
  beatInBar: number;
  beatsPerBar: number;
  /** Compasso atual desde que a fonte ligou (1 em diante). */
  bar: number;
  accent: boolean;
}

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

/**
 * Nível de desempenho do telão neste computador (Fase 18): completo é
 * o visual aprovado; equilibrado/leve cortam efeitos caros para
 * hardware fraco. A escolha do operador (auto/manual) fica só neste
 * aparelho; o nível resolvido viaja no estado v11. Regras em
 * lib/performance.ts.
 */
export type PerformanceTier = "completo" | "equilibrado" | "leve";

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

/**
 * Saídas de projeção (Fase 7 da evolução): cada papel é uma janela/rota
 * própria recebendo o mesmo estado ao vivo, com apresentação adequada.
 * - "main": telão principal da congregação (visual aprovado);
 * - "stage": retorno do palco (monitor profissional da Fase 11 —
 *   frase/próxima, seção, tom/BPM, relógio, cronômetro e mensagens
 *   exclusivas do operador);
 * - "stream": transmissão profissional (Fase 13 — lower-third
 *   configurável, tela cheia com tema, versículo, aviso/contagem e
 *   tela de espera; ver StreamSettings);
 * - "mobile": visualização enxuta e legível no celular.
 * Todas vivem no mesmo navegador/computador (BroadcastChannel +
 * localStorage); sincronizar entre dispositivos é das Fases 12/13.
 */
export type OutputRole = "main" | "stage" | "stream" | "mobile";

/**
 * Proporção alvo da saída; "auto" preenche a janela como sempre foi.
 * 9:16/1:1/4:5 entraram na Fase 13 para a transmissão vertical
 * (Instagram/TikTok/Shorts) e quadrada, sem quebrar as anteriores.
 */
export type OutputAspect =
  | "auto"
  | "16:9"
  | "9:16"
  | "1:1"
  | "4:5"
  | "4:3"
  | "21:9"
  | "custom";

export type OutputAlign = "left" | "center" | "right";
export type OutputVerticalAlign = "top" | "center" | "bottom";

/**
 * Fundo da saída: tema do telão, transparente ou chroma key
 * (verde/magenta da Fase 7; azul entrou na Fase 13).
 */
export type OutputBackground =
  | "theme"
  | "transparent"
  | "chroma-green"
  | "chroma-magenta"
  | "chroma-blue";

/**
 * Configuração de uma saída, salva como preferência (Settings.outputs —
 * viaja em backup/nuvem). A posição/tamanho da janela NÃO mora aqui:
 * é do computador (monitor layout), guardada só localmente.
 * Todos os campos têm padrão seguro por papel e clamp na leitura
 * (lib/outputs.ts), então preferência antiga/corrompida migra sem perda.
 */
export interface OutputConfig {
  aspect: OutputAspect;
  /** Proporção personalizada (largura:altura), ex.: 32:9 de LED. */
  customWidth: number;
  customHeight: number;
  /** Área segura: margem horizontal, em % da largura (0–25). */
  safeMarginXPercent: number;
  /** Área segura: margem vertical, em % da altura (0–25). */
  safeMarginYPercent: number;
  /** Escala da fonte (0,5–2; 1 = tamanho aprovado do telão). */
  fontScale: number;
  align: OutputAlign;
  verticalAlign: OutputVerticalAlign;
  /** Espelhar horizontalmente (teleprompter/espelho de palco). */
  mirror: boolean;
  /** Mostrar a próxima frase nesta saída. */
  showNextPhrase: boolean;
  background: OutputBackground;
}

export type OutputSettings = Record<OutputRole, OutputConfig>;

/**
 * Estúdio de temas e fundos (Fase 8 da evolução, decisão D17).
 *
 * Um tema resolvido é tudo que o telão precisa para desenhar: fundo
 * (gradiente/cor sólida/imagem/vídeo local ou por URL), cores, névoa,
 * feixes, partículas, halo, grão, vinheta, tipografia, animação
 * palavra por palavra, pulso e transição. Os temas embutidos (os 5
 * originais aprovados + variações de conferência) e os personalizados
 * da igreja têm exatamente este formato — a lógica pura (clamp,
 * contraste, prioridade, pacotes) vive em lib/theme-studio.ts e os
 * embutidos em lib/themes.ts.
 *
 * Mídia local (imagem/vídeo enviados) NÃO mora aqui: o arquivo fica só
 * neste navegador (lib/repository.ts), fora de backup/nuvem/pacote; o
 * tema guarda só o nome e, na hora de projetar, o operador injeta o
 * data URL no tema resolvido do estado ao vivo (`mediaDataUrl`).
 */
export type ThemeBackgroundKind = "gradient" | "solid" | "image" | "video";

/** Famílias disponíveis no app: Archivo embutida; as demais são do sistema. */
export type ThemeFontFamily = "archivo" | "sistema" | "serifada" | "mono";

export type ThemeWordAnimation = "subir" | "fade" | "nenhuma";

export interface ThemeBackground {
  kind: ThemeBackgroundKind;
  /** Paradas do gradiente (2–3 cores hex). */
  stops: string[];
  /** Ângulo do gradiente, em graus (0–360). */
  angle: number;
  /** Cor sólida (kind=solid) e reserva quando a mídia não carrega. */
  color: string;
  /**
   * Gradiente complexo já validado (camadas radiais dos temas
   * embutidos aprovados). Só aceito no formato estrito de
   * lib/theme-studio.ts; editar as paradas no estúdio limpa este campo.
   */
  css?: string;
  /** Nome do arquivo de mídia local enviado (o arquivo fica neste navegador). */
  mediaName?: string;
  /** URL http(s) da mídia, quando informada em vez de envio local. */
  mediaRef?: string;
  /**
   * Data URL da mídia local — só existe no tema resolvido do estado ao
   * vivo e na prévia do estúdio; nunca é gravado em Settings, backup,
   * nuvem ou pacote exportado.
   */
  mediaDataUrl?: string;
  /** Escurecimento sobre o fundo para legibilidade (0–0,9). */
  overlay: number;
  /** Como a mídia preenche o telão. */
  fit: "cover" | "contain";
}

export interface ResolvedTheme {
  id: string;
  name: string;
  /** Tema de fábrica do LouvorPro (editável, restaurável, não excluível). */
  builtin: boolean;
  background: ThemeBackground;
  textColor: string;
  /** Cor de destaque do tema (dourado luminoso nos temas aprovados). */
  highlightColor: string;
  mistColor: string;
  /** Intensidade da névoa (0 = desligada, 1 = aprovada). */
  mistIntensity: number;
  beamColor: string;
  beamIntensity: number;
  haloColor: string;
  haloIntensity: number;
  floorColor: string;
  /** Intensidade do brilho no chão (0–1,5; aprovado = 1). */
  floorIntensity: number;
  particleColor: string;
  /** Teto de partículas (0–120; o telão ainda limita pela área). */
  particleCount: number;
  /** Velocidade das partículas (0,2–3×). */
  particleSpeed: number;
  /** Brilho das partículas (0–1). */
  particleGlow: number;
  /** Opacidade do grão cinematográfico (0–0,2; aprovado = 0,07). */
  grain: number;
  /** Força da vinheta (0–1; aprovado = 1). */
  vignette: number;
  fontFamily: ThemeFontFamily;
  /** Peso da fonte (400–900). */
  fontWeight: number;
  /** Escala do tamanho da letra sobre o aprovado (0,6–1,6). */
  fontScale: number;
  /** Espaçamento entre letras, em em (−0,02–0,3). */
  letterSpacing: number;
  lineHeight: number;
  /** Intensidade da sombra do texto (0–1). */
  textShadow: number;
  /** Intensidade do brilho da frase inteira (0–1). */
  textGlow: number;
  uppercase: boolean;
  align: OutputAlign;
  verticalAlign: OutputVerticalAlign;
  /** Campo legado para ler temas antigos; o telão agora exibe a frase completa. */
  wordAnimation: ThemeWordAnimation;
  /** Multiplicador legado (0,5–2,5×), mantido para interoperabilidade. */
  wordSpeed: number;
  /** Intensidade do pulso na batida (0–1,5; aprovado = 1). */
  pulseIntensity: number;
  /**
   * Reação do tema por modo (Fase 9): multiplica a reação do operador.
   * Ausente em tema antigo = todos os modos em 1 (visual aprovado).
   */
  reaction?: ReactionSettings;
  /**
   * Transição própria do tema; ausente = herda a do operador.
   * Prioridade: item do plano > tema > operador.
   */
  transition?: TransitionSettings;
}

/** Tema personalizado da igreja, guardado em Settings.customThemes. */
export interface CustomTheme extends ResolvedTheme {
  builtin: false;
  /** Edição explícita de um tema de fábrica; preserva seu id e vínculos. */
  builtinOverride?: true;
  createdAt: string;
  updatedAt: string;
}

/**
 * Bíblia profissional (Fase 10 da evolução, decisão D19).
 *
 * Os dados pessoais bíblicos (favoritos, histórico, marcadores,
 * anotações, listas/planos de leitura, versículo do dia e a seleção de
 * tradução) vivem em `Settings.bible` — viajam em backup/nuvem/abas
 * como temas e áudio, com migração tolerante (lib/bible-library.ts).
 * O TEXTO de uma tradução importada pelo usuário fica só neste
 * navegador (como a mídia local de tema): aqui viaja só o cadastro
 * (nome/crédito/licença informados), e em outro computador o operador
 * importa o arquivo de novo. Tradução embutida: só a Bíblia Livre
 * (BLIVRE, CC BY 3.0 BR) — nenhuma tradução protegida é distribuída.
 */

/** Como o trecho é quebrado em telas no telão. */
export type BibleProjectionMode = "blocos" | "versiculo" | "responsiva";

/** Quem lê na leitura responsiva (alterna a cada versículo). */
export type BibleReaderRole = "dirigente" | "congregacao";

/** Referência guardada (favorito, histórico, lista…): rótulo + estrutura. */
export interface BibleSavedReference {
  id: string;
  /** Rótulo legível, ex.: "João 3:16-18" (fonte para reabrir). */
  reference: string;
  bookCode?: string;
  chapter?: number;
  verseStart?: number;
  verseEnd?: number;
  /** Capítulo final quando o trecho atravessa capítulos. */
  chapterEnd?: number;
  /** Tradução em uso quando foi guardada (informativo). */
  translationId?: string;
  createdAt: string;
}

export interface BibleFavorite extends BibleSavedReference {
  note?: string;
}

export interface BibleHistoryEntry extends BibleSavedReference {
  kind: "projetada" | "lida";
}

export interface BibleBookmark extends BibleSavedReference {
  /** Nome do marcador, ex.: "Onde parei na leitura". */
  label?: string;
}

export interface BibleNote extends BibleSavedReference {
  text: string;
  updatedAt: string;
}

export interface BibleListItem extends BibleSavedReference {
  note?: string;
  /** Plano de leitura: dia sugerido (1 em diante). */
  day?: number;
  /** Plano de leitura: ISO de quando foi marcado como lido. */
  doneAt?: string;
}

export interface BibleList {
  id: string;
  name: string;
  kind: "lista" | "plano";
  items: BibleListItem[];
  createdAt: string;
  updatedAt: string;
}

/** Cadastro de tradução importada pelo usuário (texto fica local). */
export interface BibleTranslationMeta {
  id: string;
  name: string;
  language?: string;
  /** Crédito exibido junto ao texto (informado na importação). */
  credit: string;
  /** Licença informada pelo usuário na importação. */
  license?: string;
  /** Códigos de livro presentes no arquivo importado. */
  bookCodes: string[];
  importedAt: string;
}

export interface BibleVerseOfDaySettings {
  enabled: boolean;
  /** "fixa": sempre a referência escolhida; "lista": gira pela lista. */
  mode: "fixa" | "lista";
  reference?: string;
  listId?: string;
}

export interface BibleSettings {
  /** Tradução selecionada para leitura/projeção ("blivre" = embutida). */
  translationId: string;
  /** Segunda tradução para comparar na prévia (ausente = sem comparação). */
  compareTranslationId?: string;
  projectionMode: BibleProjectionMode;
  /** Quem começa a leitura responsiva. */
  responsiveStart: BibleReaderRole;
  favorites: BibleFavorite[];
  history: BibleHistoryEntry[];
  bookmarks: BibleBookmark[];
  notes: BibleNote[];
  lists: BibleList[];
  verseOfDay: BibleVerseOfDaySettings;
  importedTranslations: BibleTranslationMeta[];
}

/**
 * Monitor de retorno do palco profissional (Fase 11 da evolução,
 * decisão D20).
 *
 * A configuração (layout, mensagens prontas, duração do aviso e o que
 * mostrar) mora em `Settings.stageMonitor` — viaja em backup/nuvem/
 * abas com migração tolerante (lib/stage-monitor.ts). A mensagem ao
 * palco e o cronômetro do culto NÃO são preferência: viajam no estado
 * da projeção (v8, `ProjectionState.stage`) com base em timestamp,
 * para todas as janelas contarem igual sem depender de mensagens a
 * cada segundo. A mensagem é renderizada SOMENTE na saída palco —
 * nunca no telão, na transmissão ou no celular (isolamento testado).
 */

/** Layouts do retorno do palco, salvos por saída (só a saída palco). */
export type StageLayout = "letra" | "letra-relogio" | "relogio" | "grade";

export interface StageMonitorSettings {
  /** Layout escolhido para a janela /projecao/palco. */
  layout: StageLayout;
  /** Quanto tempo o aviso do operador fica em destaque (5–300 s). */
  messageDurationSec: number;
  /** Mensagens prontas editáveis do operador (botões de um toque). */
  quickMessages: string[];
  /** Mostrar relógio nos layouts que têm relógio. */
  showClock: boolean;
  /** Mostrar cronômetro do culto/item. */
  showTimer: boolean;
  /** Mostrar próximo item/música do plano. */
  showNextItem: boolean;
  /** Mostrar tom e BPM da música atual. */
  showKeyBpm: boolean;
  /** Mostrar seção atual/próxima (verso/refrão/ponte). */
  showSection: boolean;
  /** Alerta visual discreto ao estourar o tempo estimado. */
  overtimeAlert: boolean;
  /** D37: mostrar cifras no retorno de palco (padrão ligado). */
  showChords?: boolean;
  /**
   * D37: transposição de exibição das cifras, em semitons (−11–11).
   * Vale só para palco/celular do músico; a música salva não muda.
   */
  chordTranspose?: number;
}

/** Aviso exclusivo do palco enviado pelo operador (expira sozinho). */
export interface StageMessage {
  id: string;
  text: string;
  /** Epoch ms do envio. */
  sentAt: number;
  /** Epoch ms em que sai do destaque (a janela esconde sozinha). */
  expiresAt: number;
}

/**
 * Cronômetro do culto com base em timestamp: o tempo decorrido é
 * `accumulatedMs + (agora - runningSince)` quando rodando, então
 * operador e retorno mostram o mesmo número mesmo abrindo depois.
 * O cronômetro do item zera quando o item ao vivo muda (o operador
 * sincroniza); pausar congela os dois.
 */
export interface ServiceTimerState {
  status: "idle" | "running" | "paused";
  /** Tempo do culto já acumulado fora do trecho atual, em ms. */
  accumulatedMs: number;
  /** Epoch ms em que o trecho atual começou; ausente pausado/parado. */
  runningSince?: number;
  /** Item do plano ao vivo a que o cronômetro do item se refere. */
  itemId?: string;
  /** Tempo do item já acumulado fora do trecho atual, em ms. */
  itemAccumulatedMs: number;
  /** Epoch ms do trecho atual do item; ausente pausado/parado. */
  itemRunningSince?: number;
}

/**
 * O que viaja no estado da projeção para o retorno do palco (v8).
 * Layout/toggles/mensagem/cronômetro são imediatos (preferência e
 * comando do operador, valem mesmo em modo prévia/congelado); o
 * contexto (próxima seção, próximo item, tom/BPM, estimativas) segue
 * o conteúdo ao vivo, como a frase.
 */
export interface StageProjection {
  layout: StageLayout;
  showClock: boolean;
  showTimer: boolean;
  showNextItem: boolean;
  showKeyBpm: boolean;
  showSection: boolean;
  overtimeAlert: boolean;
  /** Aviso exclusivo do palco; ausente = nenhum. Só a saída palco lê. */
  message?: StageMessage;
  /** Cronômetro do culto/item (timestamp); ausente = parado/zerado. */
  timer?: ServiceTimerState;
  /** Seção da próxima frase (ex.: "Refrão"), quando conhecida. */
  nextSection?: string;
  /** Título do item/música atual do plano. */
  currentItemTitle?: string;
  /** Título do próximo item/música do plano. */
  nextItemTitle?: string;
  /** Tipo do próximo item, legível (ex.: "Música", "Santa ceia" não — tipo). */
  nextItemKind?: string;
  /** Tom da música atual, quando cadastrado. */
  musicalKey?: string;
  /** BPM cadastrado da música atual, quando informado. */
  bpm?: number;
  /** Referência bíblica atual (quando não é o conteúdo projetado). */
  bibleReference?: string;
  /** Próxima referência bíblica (próxima tela ou próximo item). */
  bibleNextReference?: string;
  /** Contagem regressiva ativa: instante final (epoch ms). */
  countdownEndsAt?: number;
  /** Duração estimada do item atual, em segundos (0/ausente = sem estimativa). */
  estimatedItemSec?: number;
  /** Duração estimada total do plano, em segundos. */
  estimatedTotalSec?: number;
  /**
   * D37: cifra da frase atual (ChordPro já transposta para exibição).
   * Só a saída palco renderiza — telão/transmissão ignoram o campo,
   * como a mensagem exclusiva do palco (D20).
   */
  chordLine?: string;
  /** D37: cifra da próxima frase, para o músico se preparar. */
  nextChordLine?: string;
  /** D37: tom já transposto para exibição no retorno. */
  displayKey?: string;
}

/**
 * Controle remoto (Fase 12 da evolução, decisão D21).
 *
 * O celular do voluntário/ministro controla a projeção pelo servidor
 * do próprio app (rotas /api/remoto + polling — sem serviço pago,
 * funciona na nuvem e em servidor local na rede da igreja). Nada é
 * aceito sem pareamento: código temporário de uso único gerado pelo
 * operador, aprovação explícita com papel, sessão remota com
 * expiração e revogação imediata. A preferência (ligado/papel padrão/
 * duração da sessão) mora em `Settings.remote` e viaja em backup/
 * nuvem/abas com migração tolerante; dispositivos, códigos, tokens e
 * comandos NUNCA viajam em backup — são do servidor e do culto.
 * A lógica pura vive em lib/remote.ts.
 */

/** Papel do dispositivo remoto, definido na aprovação pelo operador. */
export type RemoteRole = "completo" | "avancar" | "mensagens" | "leitura";

export interface RemoteSettings {
  /**
   * Controle remoto ligado neste operador. Nasce DESLIGADO (opt-in):
   * desligar corta as sessões remotas na hora no servidor.
   */
  enabled: boolean;
  /** Papel sugerido ao aprovar um dispositivo (menor privilégio). */
  defaultRole: RemoteRole;
  /** Duração da sessão remota após a aprovação, em horas (1–12). */
  sessionHours: number;
}

/** Comandos que um dispositivo remoto pode pedir (validados por schema). */
export type RemoteCommandType =
  | "next"
  | "prev"
  | "planItem"
  | "emergency"
  | "black"
  | "logo"
  | "hidden"
  | "sendLive"
  | "stageMessage"
  | "clearStageMessage";

export interface RemoteCommandPayload {
  /** planItem: id do item do plano do culto. */
  itemId?: string;
  /** stageMessage: texto do aviso exclusivo do palco. */
  text?: string;
}

/** Ciclo de vida do dispositivo pareado (servidor é a fonte da verdade). */
export type RemoteDeviceStatus =
  | "pending"
  | "approved"
  | "refused"
  | "revoked"
  | "expired";

/** Item do plano como o remoto enxerga (só o necessário, LGPD mínima). */
export interface RemotePlanItem {
  id: string;
  title: string;
  /** Tipo legível (ex.: "Música", "Versículo"). */
  kind: string;
  current: boolean;
}

/**
 * Estado refletido que o operador principal publica no servidor para
 * o remoto ler (frase atual/próxima, item, comandos de exibição).
 * É derivado do estado ao vivo — o servidor nunca inventa conteúdo.
 */
export interface RemoteStateSnapshot {
  phrase: string;
  nextPhrase: string;
  title: string;
  section?: string;
  displayMode: DisplayMode;
  emergency: boolean;
  frozen: boolean;
  operatorMode: OperatorMode;
  /** Há prévia aguardando "Enviar ao vivo" (modo prévia). */
  pendingPreview: boolean;
  planItems: RemotePlanItem[];
  /** Aviso do palco vigente (só papéis completo/mensagens recebem). */
  stageMessageText?: string;
  /** Epoch ms da publicação pelo operador principal. */
  updatedAt: number;
}

/**
 * Resumo do remoto que viaja no estado da projeção (v9): quantos
 * dispositivos aprovados estão conectados e o último comando remoto
 * aplicado. Não é renderizado no telão — serve ao operador e ao
 * retorno do palco; projeção antiga ignora o campo.
 */
export interface RemoteProjection {
  connectedDevices: number;
  pendingDevices: number;
  lastCommandAt?: number;
  /** Rótulo legível, ex.: "Avançar (Celular do ministro)". */
  lastCommandLabel?: string;
}

/**
 * Acompanhamento pelo celular — letra no celular da congregação
 * (decisão D31, pedido do David em 2026-12-17).
 *
 * A congregação abre /acompanhar no navegador do celular (sem
 * instalar, sem conta) e lê a mesma letra do telão, sincronizada
 * pelo servidor do próprio app (polling curto com versão/ETag —
 * mesmo transporte honesto do remoto, D21). Somente leitura: o
 * estado público é uma lista branca derivada do ao vivo
 * (lib/follow-along.ts) — mensagem do palco, plano, biblioteca,
 * operador e comandos NUNCA entram (isolamento testado, no mesmo
 * padrão da transmissão). A preferência mora em
 * `Settings.followAlong` e viaja em backup/nuvem/abas com migração
 * tolerante; código de acesso, endereço público da sala e leitores
 * são do servidor e do culto — nunca viajam em backup.
 */
export interface FollowAlongSettings {
  /**
   * Acompanhamento ligado neste operador. Nasce DESLIGADO (opt-in):
   * desligar corta a leitura pública na hora no servidor.
   */
  enabled: boolean;
  /**
   * Exigir código curto de acesso (6 dígitos, gerado no servidor e
   * mostrado ao operador/telão) para não expor a letra fora da
   * igreja. Desligado por padrão: na rede local o QR já é a porta.
   */
  requireCode: boolean;
  /**
   * Mostrar o QR code no telão entre músicas (telas de logo/ocultar,
   * nunca sobre a letra, emergência ou tela preta). Desligado por
   * padrão para não poluir o fluxo do culto.
   */
  showQrOnScreen: boolean;
  /**
   * D37: incluir a cifra da frase no estado público, para o músico
   * acompanhar pelo celular. Desligado por padrão — a congregação
   * vê só a letra; ligar é decisão do operador.
   */
  showChords?: boolean;
}

/**
 * Dados da igreja para o item de oferta (D39): chave Pix e
 * identificação do recebedor. Mora nas preferências (viaja em
 * backup/nuvem como as demais), o QR é gerado localmente e nenhum
 * dado sai do aparelho — quem paga é o celular de quem escaneia.
 */
export interface ChurchSettings {
  /** Chave Pix da igreja (CPF/CNPJ/e-mail/telefone/aleatória). */
  pixKey?: string;
  /** Nome do recebedor como aparece no Pix (máx. 25 no payload). */
  pixName?: string;
  /** Cidade do recebedor (máx. 15 no payload). */
  pixCity?: string;
}

/**
 * O que viaja no estado da projeção para o QR no telão (v12):
 * endereço público de acompanhamento e código vigente (quando
 * exigido). Imediato como saídas/remoto; só a saída telão renderiza
 * o cartão, e só entre músicas. Projeção antiga ignora o campo.
 */
export interface FollowProjection {
  /** Endereço público completo (QR/link), já resolvido por modo. */
  url: string;
  /** Código curto vigente; ausente quando o operador não exige. */
  code?: string;
}

/**
 * Transmissão e streaming profissional (Fase 13 da evolução, decisão
 * D22).
 *
 * A saída /projecao/transmissao ganha apresentação própria: lower-third
 * configurável sobre o vídeo da live (captura de janela/navegador no
 * OBS/vMix — sem plugin proprietário nem serviço pago), letra com o
 * fundo do tema em tela cheia, versículo em destaque, aviso/contagem
 * e tela de espera com logo/relógio/contagem. A configuração mora em
 * `Settings.stream` — viaja em backup/nuvem/abas com migração
 * tolerante (lib/stream.ts); o modo e a contagem ao vivo são comando
 * imediato do operador (valem mesmo em modo prévia/congelado, sem
 * afetar telão/retorno) e viajam no estado da projeção v10
 * (`ProjectionState.stream`) junto dos créditos da música ao vivo.
 *
 * Isolamento (testado): a transmissão NUNCA mostra mensagem do palco,
 * histórico, erro técnico nem controles; emergência/tela preta/ocultar
 * limpam a live. Desempenho leve por padrão: sem pulso, partículas ou
 * decoração pesada nesta saída.
 */

/** Modos da transmissão, alternáveis pelo operador a qualquer momento. */
export type StreamMode =
  | "lower-third"
  | "fullscreen"
  | "verse"
  | "notice"
  | "waiting";

/** Onde a faixa do lower-third ancora na caixa da transmissão. */
export type StreamAnchor =
  | "bottom-left"
  | "bottom-center"
  | "bottom-right"
  | "top-left"
  | "top-center"
  | "top-right";

/** Fundo da faixa do lower-third (a página atrás segue a saída). */
export type StreamBarBackground =
  | "solid"
  | "transparent"
  | "chroma-green"
  | "chroma-magenta"
  | "chroma-blue";

/** Entrada/saída suave da faixa/conteúdo da transmissão. */
export type StreamAnimation = "none" | "fade" | "slide-up" | "slide-down";

/** Aviso da live: faixa sobre o vídeo ou tela cheia com o tema. */
export type StreamNoticeStyle = "overlay" | "fullscreen";

/**
 * Guias de área segura por plataforma (só na prévia do operador —
 * nunca na saída real que o OBS captura).
 */
export type StreamSafePreset =
  | "none"
  | "youtube"
  | "youtube-shorts"
  | "instagram"
  | "tiktok";

/** Fundo de vídeo de exemplo da prévia, gerado pelo app (sem mídia externa). */
export type StreamPreviewScene = "palco" | "claro" | "escuro" | "grade";

export interface StreamSettings {
  /** Modo atual da transmissão (comando imediato do operador). */
  mode: StreamMode;
  /** Posição da faixa do lower-third. */
  anchor: StreamAnchor;
  /** Largura da faixa, em % da caixa (40–100). */
  widthPercent: number;
  /** Altura mínima da faixa, em % da caixa (8–45). */
  heightPercent: number;
  /** Distância da faixa à borda horizontal, em % (0–20). */
  marginXPercent: number;
  /** Distância da faixa à borda vertical, em % (0–20). */
  marginYPercent: number;
  /** Fundo da faixa: sólido, transparente ou chroma. */
  barBackground: StreamBarBackground;
  /** Cor do fundo sólido da faixa (hex). */
  barColor: string;
  /** Opacidade do fundo sólido da faixa (0–1). */
  barOpacity: number;
  /** Cor do texto da transmissão (hex). */
  textColor: string;
  /** Cor de destaque: título, referência, créditos (hex). */
  accentColor: string;
  /** Borda da faixa para legibilidade sobre vídeo. */
  borderEnabled: boolean;
  borderColor: string;
  /** Espessura da borda, em px (0–6). */
  borderWidthPx: number;
  /** Sombra do texto/faixa para legibilidade (0–1). */
  shadowStrength: number;
  /** Raio dos cantos da faixa, em px (0–48). */
  cornerRadiusPx: number;
  /** Fonte própria da transmissão. */
  fontFamily: ThemeFontFamily;
  /** Escala da fonte da transmissão (0,5–2). */
  fontScale: number;
  /** Peso da fonte (400–900). */
  fontWeight: number;
  /** Letra em caixa alta na transmissão. */
  uppercase: boolean;
  /** Alinhamento do texto dentro da faixa/tela. */
  align: OutputAlign;
  /** Mostrar o nome da música (crédito) na transmissão. */
  showSongTitle: boolean;
  /** Mostrar compositores/artista/CCLI quando cadastrados. */
  showComposers: boolean;
  /** Mostrar a referência bíblica (o crédito da licença sempre vai). */
  showBibleReference: boolean;
  /** Animação de entrada/saída suave. */
  animation: StreamAnimation;
  /** Duração da animação, em ms (0–1200). */
  animationMs: number;
  /** Aviso sobre o vídeo ou em tela cheia. */
  noticeStyle: StreamNoticeStyle;
  /** Título do aviso da live (ex.: "Aviso"). */
  noticeTitle: string;
  /** Texto do aviso da live. */
  noticeMessage: string;
  /** Título da tela de espera (ex.: nome da igreja/culto). */
  waitingTitle: string;
  /** Texto da tela de espera (ex.: "Começamos em breve"). */
  waitingMessage: string;
  /** Relógio na tela de espera. */
  showWaitingClock: boolean;
  /** Duração padrão da contagem da live, em minutos (1–120). */
  countdownMinutes: number;
  /** Guias de área segura na prévia do operador. */
  safePreset: StreamSafePreset;
  /** Mostrar as guias na prévia (nunca na saída real). */
  showSafeGuides: boolean;
  /** Fundo de exemplo da prévia simulando a live. */
  previewScene: StreamPreviewScene;
}

/** Créditos da música ao vivo para a transmissão (só o cadastrado). */
export interface StreamCredits {
  title: string;
  artist?: string;
  composers: string[];
  ccli?: string;
  copyright?: string;
}

/**
 * O que viaja no estado da projeção para a transmissão (v10).
 * Configuração/modo e contagem são imediatos (comando do operador);
 * os créditos seguem o conteúdo ao vivo, como a frase. Só a saída
 * transmissão lê este campo — telão/palco/celular ignoram.
 */
export interface StreamProjection {
  settings: StreamSettings;
  /** Contagem da live ativa: instante final (epoch ms). */
  countdownEndsAt?: number;
  /** Créditos da música ao vivo; ausente fora de música. */
  credits?: StreamCredits;
}

/**
 * Offline-first e sincronização profissional (Fase 14 da evolução,
 * decisão D23). O culto nunca depende da internet: biblioteca, plano,
 * Bíblia, temas, projeção em todas as saídas, retorno, transmissão
 * local e controle na mesma máquina funcionam sem nenhuma rede; a
 * nuvem é só sincronização. A preferência mora em `Settings.sync` —
 * viaja em backup/nuvem/abas com migração tolerante (`syncAbsent`,
 * lib/offline.ts). Fila de operações, metadados de sync, histórico e
 * o modo culto são locais deste navegador (nunca sobem: são estado
 * deste aparelho, como o logo da igreja).
 */
export interface SyncSettings {
  /**
   * Sincronizar sozinho ao reconectar e após alterações (padrão).
   * Desligado, o operador sincroniza pelo botão "Sincronizar agora"
   * — as alterações continuam na fila persistida, sem se perder.
   */
  autoSync: boolean;
  /** Quantos registros guardar no histórico de sincronização (10–200). */
  historyLimit: number;
}

/**
 * Metadados de sincronização versionados (Fase 14): identificam este
 * aparelho, a base comum da última sincronização bem-sucedida e as
 * impressões digitais (hash de conteúdo) de cada item nessa base.
 * É a base que permite detectar edição simultânea item a item —
 * sem ela (cliente antigo/primeira sincronização), item diferente
 * dos dois lados vira conflito para o operador decidir, nunca
 * sobrescrita silenciosa. Viaja no snapshot como `syncMeta`
 * (opcional: cliente antigo ignora; ausência = `syncAbsent` nas
 * preferências preserva a configuração local).
 */
export interface SyncMeta {
  version: 1;
  /** Id estável deste aparelho/navegador (gerado localmente). */
  deviceId: string;
  /** ISO da última sincronização concluída; null = nunca sincronizou. */
  lastSyncedAt: string | null;
  /** `updatedAt` do snapshot na última sincronização (base comum). */
  baseUpdatedAt: string | null;
  /** Hash de conteúdo por item na base: `song:<id>`, `service:<id>`, `settings`, `activeService`. */
  baseFingerprints: Record<string, string>;
  /** Id da última operação confirmada pelo servidor (idempotência). */
  lastOperationId?: string;
  /** Versão monotônica do servidor, quando informada. */
  serverVersion?: number;
}

/**
 * Backup, exportação e recuperação (Fase 19 da evolução, decisão
 * D28). A preferência (lembrete e retenção dos pontos de
 * restauração) mora em `Settings.backup` — viaja em backup/nuvem/
 * abas com migração tolerante (`backupAbsent`, lib/recovery.ts).
 * O que é deste aparelho NUNCA viaja: data do último backup
 * exportado, adiamento do lembrete, os pontos de restauração e a
 * sessão do operador interrompida são locais deste navegador —
 * restaurar um backup antigo não pode fingir que este computador
 * já fez backup, nem trazer pontos de outro computador.
 */
export interface BackupSettings {
  /** Lembrar de exportar backup quando vencer o intervalo. */
  reminderEnabled: boolean;
  /** Dias entre lembretes de backup (1–365; padrão 30). */
  reminderIntervalDays: number;
  /** Quantos pontos de restauração locais guardar (1–10; padrão 5). */
  restorePointLimit: number;
}

export interface Settings {
  /**
   * Índice legado do tema embutido (0–20): espelho do tema padrão
   * quando ele é embutido e reserva para cliente/projeção antigos.
   * A fonte da verdade desde a Fase 8 é `defaultThemeId`.
   */
  themeIndex: number;
  /** Tema padrão global (id embutido ou personalizado) — Fase 8. */
  defaultThemeId: string;
  /** Temas personalizados da igreja (sem mídia embutida) — Fase 8. */
  customThemes: CustomTheme[];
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
  /** Configuração por saída de projeção (Fase 7). */
  outputs: OutputSettings;
  /** Áudio reativo (Fase 9); ausente em dado antigo ganha padrões. */
  audio: AudioSettings;
  /** Bíblia (Fase 10); ausente em dado antigo ganha padrões/migração. */
  bible: BibleSettings;
  /** Retorno do palco (Fase 11); ausente em dado antigo ganha padrões. */
  stageMonitor: StageMonitorSettings;
  /** Controle remoto (Fase 12); ausente em dado antigo ganha padrões. */
  remote: RemoteSettings;
  /** Transmissão (Fase 13); ausente em dado antigo ganha padrões. */
  stream: StreamSettings;
  /** Offline/sincronização (Fase 14); ausente em dado antigo ganha padrões. */
  sync: SyncSettings;
  /** Backup/recuperação (Fase 19); ausente em dado antigo ganha padrões. */
  backup: BackupSettings;
  /** Letra no celular (D31); ausente em dado antigo ganha padrões. */
  followAlong: FollowAlongSettings;
  /** Igreja/Pix (D39); ausente em dado antigo = sem chave cadastrada. */
  church?: ChurchSettings;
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
  | "offering"
  | "event"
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
  /**
   * Tema/fundo próprio do item (Fase 8); ausente = herda da
   * música/culto/padrão. Item manda sobre música, culto e padrão.
   */
  themeId?: string;
  /** Legado (Fase 6): índice do tema embutido; migra para themeId. */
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
   * type=image/video/audio: referência da mídia — URL http(s) ou
   * referência da biblioteca local deste computador
   * (`louvorpro-media:<id>?fit=…&bg=…&loop=…&sound=…&kind=…&name=…`,
   * decisão D33 + adendo de movimento; o arquivo fica só neste
   * navegador e nunca sincroniza). Referência de outro aparelho ou
   * mídia excluída mostra estado digno no telão, sem quebrar o culto.
   */
  mediaRef?: string;
  /** type=countdown: duração da contagem regressiva em segundos. */
  countdownSec?: number;
  /**
   * type=offering (D39): chave Pix deste item; ausente = usa a chave
   * da igreja das preferências. Nome/cidade idem.
   */
  pixKey?: string;
  pixName?: string;
  pixCity?: string;
  /** Valor sugerido da oferta, em centavos (opcional). */
  pixAmountCents?: number;
  /** Meta da campanha, em centavos; com `goalRaisedCents`, vira termômetro. */
  goalCents?: number;
  /** Quanto já foi arrecadado, em centavos (informado pelo operador). */
  goalRaisedCents?: number;
  /** type=event (D39): início/fim ISO do evento para o QR de agenda. */
  eventStartsAt?: string;
  eventEndsAt?: string;
  /** type=event: local do evento. */
  eventLocation?: string;
  /** type=event: link opcional (inscrição, mapa…) dentro do evento. */
  eventUrl?: string;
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
  /** Tema padrão deste culto (Fase 8); ausente = padrão global. */
  themeId?: string;
  /** ISO de quando foi marcado como realizado (histórico). */
  completedAt?: string;
  items: PlanItem[];
  createdAt: string;
  updatedAt: string;
}

/** Enquadramento da mídia do plano no telão (D33). */
export type MediaFit = "cover" | "contain" | "fill";

/** Conteúdo de item do plano no telão (Fase 6, ProjectionState v3). */
export interface PlanProjection {
  itemId: string;
  kind:
    | "text"
    | "custom"
    | "countdown"
    | "clock"
    | "image"
    | "video"
    | "audio"
    | "offering"
    | "event";
  title: string;
  body?: string;
  mediaRef?: string;
  /**
   * D33: mídia da biblioteca local resolvida NESTE computador — data
   * URL injetado só no estado ao vivo/prévia (como logo/mídia de
   * tema); nunca vai para nuvem, público ou remoto.
   */
  mediaDataUrl?: string;
  /** D33: nome da mídia (biblioteca ou guardado no plano). */
  mediaName?: string;
  /** D33: enquadramento preencher/caber/esticar. */
  mediaFit?: MediaFit;
  /** D33: cor de fundo (#rrggbb) quando sobra borda. */
  mediaBackground?: string;
  /** D33: referência local sem arquivo neste computador (removida/outro aparelho). */
  mediaMissing?: boolean;
  /** Adendo D33: fixa, em movimento (GIF/WebP animado) ou vídeo. */
  mediaKind?: "still" | "animated" | "video";
  /** Adendo D33: repetir em loop (padrão ligado em movimento). */
  mediaLoop?: boolean;
  /** Adendo D33: som do vídeo (padrão mudo). */
  mediaSound?: boolean;
  /** Adendo D33: quadro parado (poster) p/ pausa/congelar/sem movimento. */
  mediaPosterDataUrl?: string;
  /** Adendo D33: duração conhecida (loop desligado de animação). */
  mediaDurationSec?: number;
  /** Adendo D33: dimensões/tamanho p/ decisão de desempenho leve. */
  mediaWidth?: number;
  mediaHeight?: number;
  mediaSize?: number;
  /** Contagem: instante final (epoch ms); a projeção conta sozinha. */
  countdownEndsAt?: number;
  countdownSec?: number;
  /**
   * D39: conteúdo do QR já montado pelo operador (payload Pix BR
   * Code ou iCalendar do evento), gerado 100% localmente. A saída
   * só desenha o QR com lib/qr.ts — nenhum dado sai do aparelho.
   */
  qrPayload?: string;
  /** D39: chave Pix exibida em texto (para quem digita manualmente). */
  pixKeyLabel?: string;
  /** D39: valor sugerido em centavos, para exibição. */
  pixAmountCents?: number;
  /** D39: meta/arrecadado em centavos para o termômetro. */
  goalCents?: number;
  goalRaisedCents?: number;
  /** D39: quando/onde do evento, já formatado para exibição. */
  eventWhenLabel?: string;
  eventLocation?: string;
}

/** Versículo de uma tela da projeção bíblica. */
export interface BibleProjectionVerse {
  number: number;
  text: string;
  /** Capítulo do versículo (trecho que atravessa capítulos — Fase 10). */
  chapter?: number;
  /** Referência do segmento (lista de referências — Fase 10). */
  referenceLabel?: string;
  /** Leitura responsiva: quem lê este versículo (Fase 10). */
  role?: BibleReaderRole;
}

/** Trecho bíblico projetado (Fase 2), já quebrado em telas navegáveis. */
export interface BibleProjection {
  /** Referência em destaque, ex.: "João 3:16" (sempre no telão). */
  label: string;
  /** Versão exibida, ex.: "Bíblia Livre (BLIVRE)". */
  version: string;
  /** Crédito obrigatório da licença, discreto no rodapé da tela. */
  credit: string;
  /** Telas do trecho; cada tela é uma lista de versículos. */
  pages: BibleProjectionVerse[][];
  pageIndex: number;
  /** Fase 10: id da tradução projetada ("blivre" ou importada). */
  translationId?: string;
  /** Fase 10: leitura responsiva ativa (rótulo dirigente/congregação). */
  responsive?: boolean;
  /**
   * Fase 10: próxima tela/versículo para o retorno do palco e o
   * celular (atual/próximo). O telão principal não mostra.
   */
  nextLabel?: string;
  nextText?: string;
}

/** Versículo do dia na tela de espera/logo (Fase 10). */
export interface VerseOfDayProjection {
  label: string;
  version: string;
  credit: string;
  text: string;
}

/**
 * Estado enviado do operador para a janela de projeção.
 *
 * Versão 2 (Fase 4): comandos de exibição (preta/logo/ocultar), congelar,
 * pausar animações, transição e logo da igreja. Versão 3 (Fase 6): item
 * do plano do culto (`planItemId`/`planItem` — aviso, contagem, relógio,
 * mídia). Versão 4 (Fase 7): configuração das saídas (`outputs`).
 * Versão 5 (Fase 8): tema resolvido (`theme`/`themeId`) já com a
 * prioridade item > música > culto > padrão aplicada e a mídia local
 * injetada — aplicar tema não reinicia a projeção. Versão 6 (Fase 9):
 * configuração de reação ao áudio (`audio`) — o tempo/BPM viaja junto
 * de cada mensagem de pulso, não no estado. Versão 7 (Fase 10):
 * Bíblia profissional — tradução, leitura responsiva, atual/próximo
 * no retorno (`bible.nextText`) e versículo do dia na tela de logo
 * (`verseOfDay`). Versão 8 (Fase 11): monitor de retorno do palco
 * (`stage` — layout, mensagem exclusiva do palco com expiração,
 * cronômetro do culto/item por timestamp e contexto do plano);
 * projeção antiga ignora o campo e a mensagem nunca é renderizada
 * fora da saída palco. Versão 9 (Fase 12): resumo do controle
 * remoto (`remote` — dispositivos conectados e último comando
 * aplicado); não é renderizado no telão e projeção antiga ignora.
 * Versão 10 (Fase 13): transmissão profissional (`stream` — modo,
 * lower-third configurável, aviso/espera, contagem por timestamp e
 * créditos da música); só a saída transmissão lê o campo, projeção
 * antiga ignora e a mensagem do palco continua fora da live.
 * Versão 11 (Fase 18): nível de desempenho deste computador
 * (`performance` — completo/equilibrado/leve), comando imediato como
 * saídas/áudio; projeção antiga ignora e mostra o visual completo.
 * Versão 12 (D31): letra no celular (`followAlong` — endereço público
 * e código para o QR entre músicas no telão), imediato como
 * saídas/remoto; ausente = acompanhamento desligado/sem QR, e
 * projeção antiga ignora o campo. Versão 13 (D33): imagem da
 * biblioteca local no item do plano (`planItem.mediaDataUrl`/
 * `mediaFit`/`mediaBackground`/`mediaMissing`) — o arquivo resolvido
 * neste computador viaja só neste estado entre operador e saídas do
 * mesmo navegador; projeção antiga mostra "mídia não carregada".
 * Todos os campos novos são opcionais no tipo e preenchidos com
 * padrões seguros na leitura (lib/schemas.ts), então estados antigos
 * (v1–v4, sem esses campos) continuam válidos e uma projeção antiga
 * ignora o que não conhece (a frase/título do item viajam nos campos
 * clássicos como reserva; `themeIndex` segue como reserva do tema).
 */
export interface ProjectionState {
  version?: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15;
  phrase: string;
  nextPhrase: string;
  songTitle: string;
  /** Id da música ao vivo (Fase 5: registra utilização); ausente em estados antigos/Bíblia. */
  songId?: string;
  section?: string;
  /** Reserva legada do tema (índice embutido) para projeção antiga. */
  themeIndex: number;
  /** Fase 8: id do tema resolvido aplicado neste estado. */
  themeId?: string;
  /** Fase 8: tema resolvido completo (saneado na leitura). */
  theme?: ResolvedTheme;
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
  /**
   * Fase 7: configuração das saídas (telão/palco/transmissão/celular).
   * Viaja no estado para cada janela aplicar o seu papel mesmo abrindo
   * depois do operador; projeção antiga ignora o campo.
   */
  outputs?: OutputSettings;
  /** Fase 9: reação ao áudio por modo/saída (padrões na leitura). */
  audio?: ProjectionAudio;
  /** Fase 10: versículo do dia (mostrado na tela de espera/logo). */
  verseOfDay?: VerseOfDayProjection;
  /**
   * Fase 11: retorno do palco (layout, mensagem exclusiva, cronômetro
   * por timestamp, contexto). Só a saída palco renderiza a mensagem;
   * telão/transmissão/celular ignoram o campo inteiro.
   */
  stage?: StageProjection;
  /**
   * Fase 12: resumo do controle remoto (dispositivos conectados,
   * último comando). Imediato como saídas/áudio/palco; nunca
   * renderizado no telão/transmissão/celular.
   */
  remote?: RemoteProjection;
  /**
   * Fase 13: transmissão (modo/lower-third/aviso/espera/contagem/
   * créditos). Configuração e contagem imediatas; créditos seguem o
   * conteúdo ao vivo. Só a saída transmissão renderiza.
   */
  stream?: StreamProjection;
  /** Fase 18: nível de desempenho resolvido neste computador. */
  performance?: PerformanceTier;
  /**
   * D31: letra no celular (endereço público + código para o QR
   * entre músicas). Imediato; só o telão renderiza, projeção antiga
   * ignora e a congregação nunca lê este estado — ela lê o estado
   * público derivado no servidor (lib/follow-along.ts).
   */
  followAlong?: FollowProjection;
  planItemId?: string;
  /** Fase 6: conteúdo projetável de item não-música/não-Bíblia. */
  planItem?: PlanProjection;
}

export type ProjectionMessage =
  | { type: "state"; state: ProjectionState }
  | {
      type: "pulse";
      strength: number;
      /** Fase 9: tempo musical da batida; ausente em operador antigo. */
      tempo?: TempoInfo;
    }
  /**
   * Janela de saída pede o estado atual ao operador (reconexão).
   * `role`/`outputId` identificam qual saída (Fase 7); ausentes em
   * mensagens antigas = telão principal.
   */
  | {
      type: "request-state";
      requestId?: string;
      role?: OutputRole;
      outputId?: string;
    }
  /** Saída confirma que recebeu/aplicou um estado (handshake). */
  | {
      type: "ack";
      seq?: number;
      session?: string;
      at: number;
      role?: OutputRole;
      outputId?: string;
    }
  /** Saída viva avisa periodicamente (o operador deriva o status). */
  | {
      type: "heartbeat";
      seq?: number;
      session?: string;
      at: number;
      role?: OutputRole;
      outputId?: string;
    }
  /** Saída fechando/recarregando avisa (Fase 7): operador oferece reabrir. */
  | { type: "bye"; at: number; role?: OutputRole; outputId?: string };
