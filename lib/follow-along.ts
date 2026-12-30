import { z } from "zod";
import type {
  DisplayMode,
  FollowAlongSettings,
  FollowProjection,
  OutputRole,
  ProjectionState,
} from "./types";

/**
 * Acompanhamento pelo celular — letra no celular da congregação
 * (decisão D31) — lógica pura.
 *
 * Arquitetura honesta, no mesmo transporte do controle remoto
 * (D21): o servidor do próprio app guarda UM estado público por
 * sala (nuvem: linha no PostgreSQL; servidor local da igreja:
 * memória do processo) e dezenas de celulares leem esse mesmo
 * snapshot com polling curto + versão/ETag (resposta 304 quando
 * nada mudou). SSE/WebSocket exigiriam conexão longa que a
 * hospedagem serverless não sustenta; polling de 1,5 s com payload
 * de poucas centenas de bytes é leve para celular fraco e para o
 * computador da mesa — custo medido em tests/follow-along.test.ts.
 *
 * Isolamento por construção: o estado público é uma LISTA BRANCA
 * derivada do estado ao vivo (`publicStateFromProjection`) e
 * revalidada por schema no servidor antes de guardar. Mensagem do
 * palco, plano do culto, biblioteca, operador/equipe, comandos e
 * histórico não têm campo aqui — não é filtro, é ausência (mesmo
 * padrão provado da transmissão, D22). Somente leitura: a página
 * pública não tem nenhum comando para enviar.
 *
 * Emergência/tela preta/ocultar limpam a letra no celular na hora
 * (mensagem neutra, nunca a letra antiga como se fosse atual) e
 * operador fora do ar vira "aguardando", não letra congelada.
 */

export const FOLLOW_LIMITS = {
  /** Código curto de acesso opcional (dígitos, fácil no celular). */
  codeLength: 6,
  /** Token público da sala na nuvem (endereço do QR). */
  publicTokenLength: 16,
  /**
   * Teto de leitores simultâneos por sala: dezenas de celulares com
   * folga; acima disso, quem já está dentro continua e o novo
   * recebe "sala cheia, tente em instantes" (degradação graciosa).
   */
  maxReaders: 300,
  /** Leitor sem polling há mais que isto libera a vaga. */
  readerTtlMs: 30_000,
  /** Operador sem publicar há mais que isto = fora do ar p/ o público. */
  operatorOnlineMs: 20_000,
  /** Ritmo de leitura do celular (polling com ETag). */
  pollMs: 1_500,
  /** Operador publica ao mudar; sem mudança, confirma presença. */
  publishKeepaliveMs: 5_000,
  phraseMaxLength: 2_000,
  titleMaxLength: 500,
  sectionMaxLength: 200,
  creditsMaxLength: 400,
} as const;

/** Tentativas de código por IP (freia adivinhação sem travar a igreja). */
export const FOLLOW_CODE_IP_LIMIT = { max: 15, windowMs: 15 * 60_000 } as const;
/** Tentativas de código por sala (o teto que protege o código de 6 dígitos). */
export const FOLLOW_CODE_ROOM_LIMIT = { max: 30, windowMs: 15 * 60_000 } as const;
/** Leituras por leitor: polling legítimo é 40/min; enxurrada é cortada. */
export const FOLLOW_READ_LIMIT = { max: 120, windowMs: 60_000 } as const;

// ------------------------------------------------------- configuração salva

export function defaultFollowAlongSettings(): FollowAlongSettings {
  return {
    // Opt-in: nasce desligado e só liga por decisão do operador.
    enabled: false,
    requireCode: false,
    showQrOnScreen: false,
    // D37: cifra no celular só quando o operador liga (músico).
    showChords: false,
  };
}

/**
 * Configuração vinda de fora (local, backup, nuvem, aba antiga)
 * vira configuração segura campo a campo. Dado antigo sem o campo
 * ganha os padrões (desligado) — nunca liga sozinho.
 */
export function normalizeFollowAlongSettings(
  value: unknown,
  defaults: FollowAlongSettings = defaultFollowAlongSettings(),
): FollowAlongSettings {
  const raw =
    value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  return {
    enabled: typeof raw.enabled === "boolean" ? raw.enabled : defaults.enabled,
    requireCode:
      typeof raw.requireCode === "boolean" ? raw.requireCode : defaults.requireCode,
    showQrOnScreen:
      typeof raw.showQrOnScreen === "boolean"
        ? raw.showQrOnScreen
        : defaults.showQrOnScreen,
    showChords:
      typeof raw.showChords === "boolean"
        ? raw.showChords
        : (defaults.showChords ?? false),
  };
}

export function withFollowAlongSettings(
  settings: FollowAlongSettings,
  patch: Partial<FollowAlongSettings>,
): FollowAlongSettings {
  return normalizeFollowAlongSettings({ ...settings, ...patch }, settings);
}

/** Resumo saneado para o ProjectionState v12 (QR entre músicas). */
export function normalizeFollowProjection(
  value: unknown,
): FollowProjection | undefined {
  if (!value || typeof value !== "object") return undefined;
  const raw = value as Record<string, unknown>;
  const url = typeof raw.url === "string" ? raw.url.trim() : "";
  // Só endereço http(s) do próprio acompanhamento entra no telão.
  if (!/^https?:\/\/[^\s]{1,500}$/.test(url) || !url.includes("/acompanhar")) {
    return undefined;
  }
  const code =
    typeof raw.code === "string" && /^\d{6}$/.test(raw.code)
      ? raw.code
      : undefined;
  return code ? { url, code } : { url };
}

/**
 * QR no telão só entre músicas: telas de logo/ocultar do telão
 * principal, nunca sobre a letra, emergência ou tela preta (preta é
 * preta), e nunca nas outras saídas (palco/transmissão/celular).
 */
export function shouldShowQrOnScreen(input: {
  role: OutputRole;
  displayMode: DisplayMode;
  emergency: boolean;
  follow: FollowProjection | undefined;
}): boolean {
  if (!input.follow || input.emergency) return false;
  if (input.role !== "main") return false;
  return input.displayMode === "logo" || input.displayMode === "hidden";
}

// ------------------------------------------------------------------- modo

export type FollowMode = "nuvem" | "local" | "indisponivel";

/**
 * Mesmo desenho do remoto (saneamento P0-1): sem banco, o modo
 * local sem conta só existe com opt-in explícito do servidor da
 * igreja ou em desenvolvimento — implantação pública sem banco não
 * expõe a letra por acidente. E mesmo no servidor local, nada é
 * publicado sem o operador ligar no painel.
 */
export function resolveFollowMode(input: {
  databaseConfigured: boolean;
  localOptIn: boolean;
  nodeEnv: string | undefined;
}): FollowMode {
  if (input.databaseConfigured) return "nuvem";
  if (
    input.localOptIn ||
    input.nodeEnv === "development" ||
    input.nodeEnv === "test"
  ) {
    return "local";
  }
  return "indisponivel";
}

// ---------------------------------------------------------- estado público

export type FollowKind =
  | "letra"
  | "biblia"
  | "aviso"
  | "espera"
  | "preta"
  | "emergencia";

export interface FollowBibleVerse {
  number: number;
  text: string;
  role?: "dirigente" | "congregacao";
}

export interface FollowPublicState {
  kind: FollowKind;
  /** Título da música/item/referência; vazio nas telas neutras. */
  title: string;
  section?: string;
  /** Frase atual (letra) ou texto do aviso; vazia nas telas neutras. */
  phrase: string;
  /** Próxima frase/versículo, quando houver. */
  nextPhrase: string;
  bible?: {
    label: string;
    version: string;
    credit: string;
    verses: FollowBibleVerse[];
    nextLabel?: string;
  };
  verseOfDay?: { label: string; version: string; credit: string; text: string };
  /** Créditos da música (compositores/artista/CCLI), só o cadastrado. */
  creditsLine?: string;
  /**
   * D37: cifra da frase atual (ChordPro transposta), SOMENTE quando
   * o operador liga "cifra no celular" para o músico. Desligado, o
   * campo não existe no estado público.
   */
  chordLine?: string;
  /** Contagem regressiva do aviso: instante final (epoch ms). */
  countdownEndsAt?: number;
}

export const FOLLOW_EMERGENCY_MESSAGE =
  "Um momento, por favor. Acompanhe as orientações no local.";
export const FOLLOW_WAITING_MESSAGE = "Aguardando o início…";
export const FOLLOW_BLACK_MESSAGE = "Acompanhe pelo telão.";

function neutral(kind: FollowKind, phrase: string): FollowPublicState {
  return { kind, title: "", phrase, nextPhrase: "" };
}

/**
 * Deriva o estado público (lista branca) do estado AO VIVO do
 * telão. É a fronteira de isolamento: qualquer campo que não esteja
 * explicitamente copiado aqui não existe para a congregação.
 */
export function publicStateFromProjection(
  state: ProjectionState,
  options: { showChords?: boolean } = {},
): FollowPublicState {
  // Emergência manda em tudo: mensagem neutra, nunca letra antiga.
  if (state.emergency) return neutral("emergencia", FOLLOW_EMERGENCY_MESSAGE);
  const displayMode = state.displayMode ?? "content";
  if (displayMode === "black") return neutral("preta", FOLLOW_BLACK_MESSAGE);
  if (displayMode === "hidden") return neutral("espera", FOLLOW_WAITING_MESSAGE);
  if (displayMode === "logo") {
    const waiting = neutral("espera", FOLLOW_WAITING_MESSAGE);
    if (state.verseOfDay) {
      waiting.verseOfDay = {
        label: state.verseOfDay.label,
        version: state.verseOfDay.version,
        credit: state.verseOfDay.credit,
        text: state.verseOfDay.text,
      };
    }
    return waiting;
  }

  if (state.bible) {
    const page = state.bible.pages[state.bible.pageIndex] ?? [];
    return {
      kind: "biblia",
      title: state.bible.label,
      phrase: page.map((verse) => verse.text).join(" "),
      nextPhrase: state.bible.nextText ?? "",
      bible: {
        label: state.bible.label,
        version: state.bible.version,
        credit: state.bible.credit,
        verses: page.map((verse) => ({
          number: verse.number,
          text: verse.text,
          ...(verse.role ? { role: verse.role } : {}),
        })),
        ...(state.bible.nextLabel ? { nextLabel: state.bible.nextLabel } : {}),
      },
    };
  }

  if (state.planItem) {
    const item = state.planItem;
    if (item.kind === "text" || item.kind === "custom") {
      return {
        kind: "aviso",
        title: item.title,
        phrase: item.body ?? "",
        nextPhrase: "",
      };
    }
    if (item.kind === "countdown") {
      return {
        kind: "aviso",
        title: item.title,
        phrase: item.body ?? "",
        nextPhrase: "",
        ...(item.countdownEndsAt
          ? { countdownEndsAt: item.countdownEndsAt }
          : {}),
      };
    }
    // Mídia/relógio: o celular não recebe arquivo nem referência —
    // só o título do item e a espera digna.
    return {
      kind: "espera",
      title: item.title,
      phrase: FOLLOW_WAITING_MESSAGE,
      nextPhrase: "",
    };
  }

  if (!state.phrase.trim()) {
    return {
      kind: "espera",
      title: state.songTitle,
      phrase: FOLLOW_WAITING_MESSAGE,
      nextPhrase: "",
    };
  }

  const credits = state.stream?.credits;
  const creditParts: string[] = [];
  if (credits) {
    if (credits.composers.length > 0) {
      creditParts.push(credits.composers.join(", "));
    } else if (credits.artist) {
      creditParts.push(credits.artist);
    }
    if (credits.ccli) creditParts.push(`CCLI ${credits.ccli}`);
    if (credits.copyright) creditParts.push(credits.copyright);
  }
  const creditsLine = creditParts.join(" · ").trim();

  return {
    kind: "letra",
    title: state.songTitle,
    ...(state.section ? { section: state.section } : {}),
    phrase: state.phrase,
    nextPhrase: state.nextPhrase,
    ...(creditsLine
      ? { creditsLine: creditsLine.slice(0, FOLLOW_LIMITS.creditsMaxLength) }
      : {}),
    // D37: a cifra viaja no bloco do palco do estado ao vivo; só
    // entra no público com a opção do operador ligada.
    ...(options.showChords && state.stage?.chordLine
      ? { chordLine: state.stage.chordLine.slice(0, 2000) }
      : {}),
  };
}

// Schema do estado público: o servidor revalida o que o operador
// publica — campo fora da lista branca é descartado pelo zod, e
// texto gigante é recusado em vez de guardado.
const optionalTrimmed = (max: number) =>
  z
    .string()
    .max(max)
    .optional()
    .transform((value) => {
      const cleaned = value?.trim();
      return cleaned ? cleaned : undefined;
    });

export const followPublicStateSchema = z.object({
  kind: z.enum(["letra", "biblia", "aviso", "espera", "preta", "emergencia"]),
  title: z.string().max(FOLLOW_LIMITS.titleMaxLength),
  section: optionalTrimmed(FOLLOW_LIMITS.sectionMaxLength),
  phrase: z.string().max(FOLLOW_LIMITS.phraseMaxLength),
  nextPhrase: z.string().max(FOLLOW_LIMITS.phraseMaxLength),
  bible: z
    .object({
      label: z.string().min(1).max(500),
      version: z.string().max(120),
      credit: z.string().max(300),
      verses: z
        .array(
          z.object({
            number: z.number().int().min(0).max(1000),
            text: z.string().max(4000),
            role: z.enum(["dirigente", "congregacao"]).optional(),
          }),
        )
        .max(50),
      nextLabel: optionalTrimmed(200),
    })
    .optional(),
  verseOfDay: z
    .object({
      label: z.string().min(1).max(200),
      version: z.string().max(120),
      credit: z.string().max(300),
      text: z.string().min(1).max(4000),
    })
    .optional(),
  creditsLine: optionalTrimmed(FOLLOW_LIMITS.creditsMaxLength),
  chordLine: optionalTrimmed(2000),
  countdownEndsAt: z.number().finite().min(0).optional(),
});

/** Heartbeat do operador: estado público + configuração da sala. */
export const followOperatorHeartbeatSchema = z.object({
  instanceId: z.string().min(8).max(120),
  forcePrincipal: z
    .boolean()
    .optional()
    .transform((value) => value === true),
  requireCode: z.boolean(),
  state: followPublicStateSchema,
});

/** Ação do operador sobre a sala (novo código / novo endereço). */
export const followOperatorActionSchema = z.object({
  action: z.enum(["novo-codigo", "novo-endereco"]),
});

/** Entrada do público com código curto. */
export const followEnterSchema = z.object({
  sala: z.string().max(64).optional(),
  code: z
    .string()
    .max(20)
    .transform((value) => value.replace(/\D/g, ""))
    .refine(
      (value) => value.length === FOLLOW_LIMITS.codeLength,
      "Código inválido. Confira os 6 dígitos com o operador.",
    ),
});

/** Impressão digital do conteúdo (versão só sobe quando muda). */
export function followStateFingerprint(state: FollowPublicState): string {
  return JSON.stringify(state);
}

// ------------------------------------------------------------- endereço/QR

const PUBLIC_TOKEN_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

/** Token público da sala a partir de bytes aleatórios do servidor. */
export function publicTokenFromBytes(bytes: Uint8Array): string {
  let token = "";
  for (let i = 0; i < FOLLOW_LIMITS.publicTokenLength; i += 1) {
    token += PUBLIC_TOKEN_ALPHABET[bytes[i % bytes.length] % PUBLIC_TOKEN_ALPHABET.length];
  }
  return token;
}

export function isValidPublicToken(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length === FOLLOW_LIMITS.publicTokenLength &&
    [...value].every((char) => PUBLIC_TOKEN_ALPHABET.includes(char))
  );
}

/**
 * Endereço público de acompanhamento conforme o modo:
 * - local (rede da igreja): a origem onde o operador está aberto
 *   (o endereço IP da rede local) + /acompanhar, sem token — sala
 *   única do servidor local;
 * - nuvem: base pública (APP_URL quando configurada, senão a
 *   origem do operador) + /acompanhar?sala=<token da conta>.
 * Devolve null sem base válida — a interface declara, não inventa.
 */
export function followAlongUrl(input: {
  mode: FollowMode;
  baseUrl: string | null | undefined;
  publicToken?: string | null;
}): string | null {
  const base = input.baseUrl?.trim().replace(/\/+$/, "");
  if (!base || !/^https?:\/\/[^\s]+$/.test(base)) return null;
  if (input.mode === "local") return `${base}/acompanhar`;
  if (input.mode === "nuvem") {
    if (!isValidPublicToken(input.publicToken)) return null;
    return `${base}/acompanhar?sala=${input.publicToken}`;
  }
  return null;
}

/**
 * Operador aberto em localhost: o QR apontaria para o próprio
 * celular de quem lê — o painel avisa para abrir pelo endereço da
 * rede local antes de mostrar o QR à congregação.
 */
export function isLoopbackBase(baseUrl: string | null | undefined): boolean {
  if (!baseUrl) return false;
  try {
    const hostname = new URL(baseUrl).hostname;
    return (
      hostname === "localhost" ||
      hostname === "127.0.0.1" ||
      hostname === "::1" ||
      hostname === "[::1]"
    );
  } catch {
    return false;
  }
}

// ------------------------------------------------- sincronia no celular

export type FollowSyncStatus = "sincronizado" | "reconectando" | "sem-conexao";

/**
 * Estado honesto da leitura: sucesso recente = sincronizado; falha
 * curta = "reconectando…" (letra esmaecida, marcada como talvez
 * atrasada); falha longa = sem conexão (letra escondida — nunca
 * letra velha fingindo ser a atual).
 */
export function followSyncStatus(input: {
  lastOkAt: number | null;
  now: number;
}): FollowSyncStatus {
  if (input.lastOkAt === null) return "reconectando";
  const age = input.now - input.lastOkAt;
  if (age <= 6_000) return "sincronizado";
  if (age <= 25_000) return "reconectando";
  return "sem-conexao";
}

/** Espera entre leituras: ritmo normal, recuo em falha, pausa oculta. */
export function followPollDelayMs(input: {
  failures: number;
  hidden: boolean;
}): number {
  if (input.hidden) return 15_000;
  if (input.failures <= 0) return FOLLOW_LIMITS.pollMs;
  return Math.min(10_000, FOLLOW_LIMITS.pollMs * 2 ** Math.min(input.failures, 3));
}

// ------------------------------------------------------------- leitores

export interface FollowReaderRegistry {
  /** readerId efêmero da aba → última leitura (epoch ms). */
  readers: Map<string, number>;
}

export function createReaderRegistry(): FollowReaderRegistry {
  return { readers: new Map() };
}

function pruneReaders(registry: FollowReaderRegistry, now: number): void {
  for (const [id, lastSeenAt] of registry.readers) {
    if (now - lastSeenAt > FOLLOW_LIMITS.readerTtlMs) {
      registry.readers.delete(id);
    }
  }
}

/**
 * Registra/renova um leitor respeitando o teto da sala. Quem já
 * está dentro sempre renova; novo leitor acima do teto é recusado
 * com degradação graciosa (o culto e os demais não sentem).
 * O id é efêmero da aba — nenhum dado pessoal é guardado.
 */
export function registerReader(
  registry: FollowReaderRegistry,
  readerId: string,
  now: number,
  maxReaders: number = FOLLOW_LIMITS.maxReaders,
): { ok: boolean; activeReaders: number } {
  pruneReaders(registry, now);
  if (!registry.readers.has(readerId) && registry.readers.size >= maxReaders) {
    return { ok: false, activeReaders: registry.readers.size };
  }
  registry.readers.set(readerId, now);
  return { ok: true, activeReaders: registry.readers.size };
}

export function activeReaders(
  registry: FollowReaderRegistry,
  now: number,
): number {
  pruneReaders(registry, now);
  return registry.readers.size;
}

// ------------------------------------------------------- fonte do celular

/** Escalas de fonte que a pessoa pode escolher no celular. */
export const FOLLOW_FONT_SCALES = [0.85, 1, 1.15, 1.3, 1.5] as const;

export function clampFollowFontScale(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 1;
  let best: number = FOLLOW_FONT_SCALES[0];
  for (const scale of FOLLOW_FONT_SCALES) {
    if (Math.abs(scale - value) < Math.abs(best - value)) best = scale;
  }
  return best;
}

export function stepFollowFontScale(current: number, direction: 1 | -1): number {
  const index = FOLLOW_FONT_SCALES.indexOf(
    clampFollowFontScale(current) as (typeof FOLLOW_FONT_SCALES)[number],
  );
  const next = Math.min(
    FOLLOW_FONT_SCALES.length - 1,
    Math.max(0, index + direction),
  );
  return FOLLOW_FONT_SCALES[next];
}

// ---------------------------------------------------- decisão de leitura

export type FollowReadStatus = "ok" | "desligado" | "codigo" | "aguardando";

/**
 * O que uma leitura pública pode receber agora:
 * - desligado: operador desligou (ou nunca ligou) — corte imediato;
 * - codigo: código exigido e sessão do celular ausente/inválida;
 * - aguardando: ligado, mas operador fora do ar ou sem estado —
 *   nunca entrega letra velha como se fosse a atual;
 * - ok: estado público vigente.
 */
export function evaluateFollowRead(input: {
  enabled: boolean;
  requireCode: boolean;
  codeSessionValid: boolean;
  operatorOnline: boolean;
  hasState: boolean;
}): FollowReadStatus {
  if (!input.enabled) return "desligado";
  if (input.requireCode && !input.codeSessionValid) return "codigo";
  if (!input.operatorOnline || !input.hasState) return "aguardando";
  return "ok";
}

/** Operador publicou recentemente o bastante para a letra ser atual? */
export function isFollowOperatorOnline(
  stateUpdatedAt: number | undefined,
  now: number,
): boolean {
  return (
    stateUpdatedAt !== undefined &&
    now - stateUpdatedAt <= FOLLOW_LIMITS.operatorOnlineMs
  );
}

/**
 * ETag da leitura pública: muda quando o conteúdo (versão), o
 * acesso (código/sessão) ou o status mudam — 304 só quando o
 * celular já tem exatamente esta resposta.
 */
export function followEtag(input: {
  status: FollowReadStatus;
  stateVersion: number;
  codeVersion: number;
}): string {
  return `W/"acompanhar-${input.status}-${input.stateVersion}-${input.codeVersion}"`;
}
