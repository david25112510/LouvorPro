import { z } from "zod";
import type {
  RemoteCommandPayload,
  RemoteCommandType,
  RemoteDeviceStatus,
  RemoteProjection,
  RemoteRole,
  RemoteSettings,
  RemoteStateSnapshot,
} from "./types";

/**
 * Controle remoto (Fase 12 da evolução, decisão D21) — lógica pura.
 *
 * Arquitetura honesta: o canal remoto é o servidor do próprio app
 * (rotas /api/remoto com polling curto — sem serviço pago, funciona
 * na Vercel e em servidor local na rede da igreja; SSE/WebSocket
 * exigiriam conexão longa que a hospedagem serverless não sustenta).
 * O estado ao vivo continua morando no navegador do operador
 * principal: o remoto envia comandos ao servidor, o operador
 * principal busca, aplica pelos mesmos caminhos do teclado/botões e
 * publica o estado refletido de volta. Sem servidor acessível (modo
 * local em arquivo/sem rede), não há remoto — a interface declara o
 * limite em vez de fingir que funciona.
 *
 * Segurança que mora aqui e é testada (tests/remote.test.ts):
 * - pareamento por código temporário de uso único + aprovação
 *   explícita do operador com papel; sem código e sem aprovação,
 *   nenhum comando é aceito;
 * - permissões por papel (menor privilégio por padrão);
 * - idempotência/sequência: comando duplicado ou atrasado não avança
 *   duas vezes; comando velho expira em vez de disparar depois;
 * - revogação/expiração cortam o acesso na hora;
 * - rate limiting das tentativas de pareamento e de comandos;
 * - validação de todo comando/estado por schema (zod), com limites.
 *
 * Nada aqui conhece React/DOM/rede/banco: instantes e aleatoriedade
 * entram como parâmetros. Tokens e códigos só existem no servidor
 * como hash (lib/server/remote.ts).
 */

// ------------------------------------------------------------------ limites

export const REMOTE_LIMITS = {
  /** Código de pareamento: 8 caracteres em dois blocos (XXXX-XXXX). */
  pairingCodeLength: 8,
  /** Validade do código de pareamento, em minutos (1–30). */
  pairingCodeMinutes: { min: 1, max: 30, default: 5 },
  /** Duração da sessão remota após aprovação, em horas (1–12). */
  sessionHours: { min: 1, max: 12, default: 4 },
  /** Nome do dispositivo informado no pareamento. */
  deviceNameMaxLength: 60,
  /** Texto da mensagem remota para o palco (mesmo teto da Fase 11). */
  stageMessageMaxLength: 240,
  /**
   * Comando na fila expira rápido: se o operador principal estiver
   * fechado, o "avançar" de agora não pode disparar minutos depois
   * quando ele abrir — o remoto recebe "expirado" e decide de novo.
   */
  commandTtlMs: 20_000,
  /** Dispositivo aprovado visto há menos que isto = conectado. */
  connectedWindowMs: 15_000,
  /** Estado refletido mais velho que isto = operador fora do ar. */
  operatorOnlineWindowMs: 15_000,
  /** Operador principal sem heartbeat há mais que isto pode ser substituído. */
  principalStaleMs: 15_000,
  /** Itens do plano no estado refletido. */
  planItemsMax: 100,
  /** Auditoria visível ao operador (comandos recentes). */
  auditMax: 50,
  /** Pedido de pareamento aguardando aprovação expira sozinho. */
  pendingRequestTtlMs: 30 * 60_000,
  /** Auditoria/comandos antigos são apagados (LGPD: dado mínimo). */
  auditRetentionMs: 7 * 24 * 3_600_000,
} as const;

/** Tentativas de pareamento por IP: freia adivinhação do código. */
export const PAIRING_RATE_LIMIT = { max: 10, windowMs: 15 * 60_000 } as const;
/** Comandos por dispositivo: avanço rápido legítimo, sem enxurrada. */
export const COMMAND_RATE_LIMIT = { max: 120, windowMs: 60_000 } as const;
/** Geração de códigos por operador. */
export const CODE_RATE_LIMIT = { max: 20, windowMs: 15 * 60_000 } as const;

// ------------------------------------------------------- configuração salva

export const REMOTE_ROLES: readonly RemoteRole[] = [
  "completo",
  "avancar",
  "mensagens",
  "leitura",
];

export const REMOTE_ROLE_LABELS: Record<RemoteRole, string> = {
  completo: "Operador completo",
  avancar: "Só avançar/voltar",
  mensagens: "Só mensagens do palco",
  leitura: "Somente leitura",
};

export const REMOTE_ROLE_DESCRIPTIONS: Record<RemoteRole, string> = {
  completo:
    "Avançar/voltar, itens do plano, emergência, tela preta/logo/ocultar, enviar ao vivo e mensagens do palco.",
  avancar:
    "Só avançar e voltar as frases, vendo a frase atual e a próxima. Ideal para o ministro ou voluntário no palco.",
  mensagens:
    "Só enviar e limpar avisos exclusivos do retorno do palco, vendo a frase atual e a próxima.",
  leitura:
    "Só acompanhar a frase atual e a próxima no celular, sem comandar nada.",
};

export function isRemoteRole(value: unknown): value is RemoteRole {
  return (
    value === "completo" ||
    value === "avancar" ||
    value === "mensagens" ||
    value === "leitura"
  );
}

export function defaultRemoteSettings(): RemoteSettings {
  return {
    // Opt-in: o remoto nasce desligado e só liga por decisão do operador.
    enabled: false,
    // Menor privilégio: quem pareia nasce podendo só avançar/voltar.
    defaultRole: "avancar",
    sessionHours: REMOTE_LIMITS.sessionHours.default,
  };
}

/**
 * Configuração do remoto vinda de fora (local, backup, nuvem, aba
 * antiga) vira configuração segura campo a campo — migração sem
 * perda do restante das preferências. Dado antigo sem o campo ganha
 * os padrões (desligado), nunca liga sozinho.
 */
export function normalizeRemoteSettings(
  value: unknown,
  defaults: RemoteSettings = defaultRemoteSettings(),
): RemoteSettings {
  const raw =
    value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const hours =
    typeof raw.sessionHours === "number" && Number.isFinite(raw.sessionHours)
      ? Math.min(
          REMOTE_LIMITS.sessionHours.max,
          Math.max(REMOTE_LIMITS.sessionHours.min, Math.round(raw.sessionHours)),
        )
      : defaults.sessionHours;
  return {
    enabled: typeof raw.enabled === "boolean" ? raw.enabled : defaults.enabled,
    defaultRole: isRemoteRole(raw.defaultRole)
      ? raw.defaultRole
      : defaults.defaultRole,
    sessionHours: hours,
  };
}

/** Troca parte da configuração do remoto, já saneada (uso da interface). */
export function withRemoteSettings(
  settings: RemoteSettings,
  patch: Partial<RemoteSettings>,
): RemoteSettings {
  return normalizeRemoteSettings({ ...settings, ...patch }, settings);
}

// ------------------------------------------------------------ permissões

export const REMOTE_COMMAND_TYPES: readonly RemoteCommandType[] = [
  "next",
  "prev",
  "planItem",
  "emergency",
  "black",
  "logo",
  "hidden",
  "sendLive",
  "stageMessage",
  "clearStageMessage",
];

export const REMOTE_COMMAND_LABELS: Record<RemoteCommandType, string> = {
  next: "Avançar",
  prev: "Voltar",
  planItem: "Ir para item do plano",
  emergency: "Emergência",
  black: "Tela preta",
  logo: "Logo da igreja",
  hidden: "Ocultar letras",
  sendLive: "Enviar ao vivo",
  stageMessage: "Mensagem para o palco",
  clearStageMessage: "Limpar mensagem do palco",
};

/**
 * Matriz de permissões por papel — a regra única que servidor e
 * interface consultam. O operador principal sempre manda mais: ele
 * define o papel, pode revogar na hora, e comandos remotos passam
 * pelos mesmos caminhos locais (prévia × ao vivo, congelado e
 * emergência do operador nunca são contornados pelo remoto).
 */
const ROLE_PERMISSIONS: Record<RemoteRole, ReadonlySet<RemoteCommandType>> = {
  completo: new Set(REMOTE_COMMAND_TYPES),
  avancar: new Set<RemoteCommandType>(["next", "prev"]),
  mensagens: new Set<RemoteCommandType>(["stageMessage", "clearStageMessage"]),
  leitura: new Set<RemoteCommandType>(),
};

export function canRoleCommand(
  role: RemoteRole,
  type: RemoteCommandType,
): boolean {
  return ROLE_PERMISSIONS[role].has(type);
}

export function commandsForRole(role: RemoteRole): RemoteCommandType[] {
  return REMOTE_COMMAND_TYPES.filter((type) => canRoleCommand(role, type));
}

/** Quem enxerga a lista de itens do plano no estado refletido. */
export function roleSeesPlanItems(role: RemoteRole): boolean {
  return role === "completo" || role === "avancar";
}

/** Quem enxerga o aviso vigente do palco no estado refletido. */
export function roleSeesStageMessage(role: RemoteRole): boolean {
  return role === "completo" || role === "mensagens";
}

// ------------------------------------------------------- código de pareamento

/**
 * Alfabeto sem caracteres ambíguos (sem 0/O, 1/I/L): 31 símbolos,
 * 8 posições ≈ 40 bits — com expiração curta, uso único, rate
 * limiting e aprovação manual, adivinhar é inviável na prática.
 */
export const PAIRING_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

/** Código a partir de bytes aleatórios (o servidor injeta o CSPRNG). */
export function pairingCodeFromBytes(bytes: Uint8Array): string {
  let code = "";
  for (let i = 0; i < REMOTE_LIMITS.pairingCodeLength; i += 1) {
    const byte = bytes[i % bytes.length] ?? 0;
    code += PAIRING_CODE_ALPHABET[byte % PAIRING_CODE_ALPHABET.length];
  }
  return code;
}

/** Exibição agrupada para ditar/ler de longe: "ABCD-EFGH". */
export function formatPairingCode(code: string): string {
  const clean = normalizePairingCode(code);
  return clean.length === REMOTE_LIMITS.pairingCodeLength
    ? `${clean.slice(0, 4)}-${clean.slice(4)}`
    : clean;
}

/**
 * Normaliza o que o voluntário digitou: caixa alta, sem hífen/espaço,
 * e confusões comuns corrigidas (O→Q não existe no alfabeto; 0 e 1
 * são removidos como erro de digitação em vez de virarem outro código).
 */
export function normalizePairingCode(value: unknown): string {
  if (typeof value !== "string") return "";
  return value
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, REMOTE_LIMITS.pairingCodeLength);
}

export function isValidPairingCode(value: unknown): boolean {
  const clean = normalizePairingCode(value);
  return (
    clean.length === REMOTE_LIMITS.pairingCodeLength &&
    [...clean].every((char) => PAIRING_CODE_ALPHABET.includes(char))
  );
}

/** Registro do código no servidor (só o hash é guardado). */
export interface PairingCodeRecord {
  expiresAt: number;
  usedAt?: number;
}

export type PairingClaimResult =
  | { ok: true }
  | { ok: false; reason: "expirado" | "ja-usado" };

/** Código vale uma única vez e só dentro da validade. */
export function evaluatePairingClaim(
  record: PairingCodeRecord,
  now: number,
): PairingClaimResult {
  if (record.usedAt !== undefined) return { ok: false, reason: "ja-usado" };
  if (now >= record.expiresAt) return { ok: false, reason: "expirado" };
  return { ok: true };
}

export function pairingCodeExpiry(
  now: number,
  minutes: number = REMOTE_LIMITS.pairingCodeMinutes.default,
): number {
  const clamped = Math.min(
    REMOTE_LIMITS.pairingCodeMinutes.max,
    Math.max(REMOTE_LIMITS.pairingCodeMinutes.min, Math.round(minutes)),
  );
  return now + clamped * 60_000;
}

// ------------------------------------------------------- dispositivo/sessão

export interface RemoteDeviceState {
  status: RemoteDeviceStatus;
  role: RemoteRole;
  /** Epoch ms em que a sessão aprovada expira; ausente = sem sessão. */
  expiresAt?: number;
  lastSeenAt?: number;
}

/** Status efetivo: sessão aprovada vencida vira "expired" na leitura. */
export function effectiveDeviceStatus(
  device: RemoteDeviceState,
  now: number,
): RemoteDeviceStatus {
  if (
    device.status === "approved" &&
    device.expiresAt !== undefined &&
    now >= device.expiresAt
  ) {
    return "expired";
  }
  return device.status;
}

/** Só dispositivo aprovado e dentro da validade pode comandar/ler. */
export function canDeviceAct(device: RemoteDeviceState, now: number): boolean {
  return effectiveDeviceStatus(device, now) === "approved";
}

export type DeviceTransition =
  | { action: "approve"; role: RemoteRole; sessionHours: number }
  | { action: "refuse" }
  | { action: "revoke" }
  | { action: "setRole"; role: RemoteRole };

export type DeviceTransitionResult =
  | { ok: true; device: RemoteDeviceState }
  | { ok: false; error: string };

/**
 * Transições do dispositivo decididas pelo operador principal.
 * Aprovar só de pendente (com papel e expiração); recusar só
 * pendente; revogar corta pendente/aprovado na hora; trocar papel só
 * de aprovado vigente. Recusado/revogado/expirado não volta — parear
 * de novo com código novo.
 */
export function transitionDevice(
  device: RemoteDeviceState,
  transition: DeviceTransition,
  now: number,
): DeviceTransitionResult {
  const status = effectiveDeviceStatus(device, now);
  switch (transition.action) {
    case "approve": {
      if (status !== "pending") {
        return { ok: false, error: "Só dispositivo aguardando aprovação pode ser aprovado." };
      }
      const hours = Math.min(
        REMOTE_LIMITS.sessionHours.max,
        Math.max(REMOTE_LIMITS.sessionHours.min, Math.round(transition.sessionHours)),
      );
      return {
        ok: true,
        device: {
          ...device,
          status: "approved",
          role: transition.role,
          expiresAt: now + hours * 3_600_000,
        },
      };
    }
    case "refuse": {
      if (status !== "pending") {
        return { ok: false, error: "Só dispositivo aguardando aprovação pode ser recusado." };
      }
      return { ok: true, device: { ...device, status: "refused", expiresAt: undefined } };
    }
    case "revoke": {
      if (status !== "pending" && status !== "approved") {
        return { ok: false, error: "Este dispositivo já não tem acesso." };
      }
      return { ok: true, device: { ...device, status: "revoked", expiresAt: undefined } };
    }
    case "setRole": {
      if (status !== "approved") {
        return { ok: false, error: "Só dispositivo aprovado e vigente muda de papel." };
      }
      return { ok: true, device: { ...device, role: transition.role } };
    }
  }
}

/** Dispositivo aprovado visto recentemente (indicador de conexão). */
export function isDeviceConnected(
  device: RemoteDeviceState,
  now: number,
): boolean {
  return (
    canDeviceAct(device, now) &&
    device.lastSeenAt !== undefined &&
    now - device.lastSeenAt <= REMOTE_LIMITS.connectedWindowMs
  );
}

/** Operador principal publicando estado recentemente. */
export function isOperatorOnline(
  stateUpdatedAt: number | undefined,
  now: number,
): boolean {
  return (
    stateUpdatedAt !== undefined &&
    now - stateUpdatedAt <= REMOTE_LIMITS.operatorOnlineWindowMs
  );
}

/**
 * Quem é o operador principal: a aba que fez heartbeat por último
 * dentro da janela continua principal; principal sumido pode ser
 * substituído; assumir à força é decisão explícita do operador.
 */
export function canBecomePrincipal(input: {
  currentPrincipalId?: string;
  principalSeenAt?: number;
  candidateId: string;
  now: number;
  force?: boolean;
}): boolean {
  if (!input.currentPrincipalId) return true;
  if (input.currentPrincipalId === input.candidateId) return true;
  if (input.force) return true;
  return (
    input.principalSeenAt === undefined ||
    input.now - input.principalSeenAt > REMOTE_LIMITS.principalStaleMs
  );
}

// ------------------------------------------------------------- comandos

export interface RemoteCommandInput {
  /** Chave de idempotência gerada pelo remoto (retry reusa a mesma). */
  clientCommandId: string;
  /** Sequência crescente do dispositivo (retry reusa a mesma). */
  clientSeq: number;
  type: RemoteCommandType;
  payload?: RemoteCommandPayload;
}

export type CommandAcceptance =
  | { ok: true; duplicate: false }
  | { ok: true; duplicate: true }
  | { ok: false; reason: "sem-permissao" | "atrasado" | "sessao-invalida" };

/**
 * Aceite de comando no servidor. Duplicado (mesma chave de
 * idempotência) confirma sem enfileirar de novo — retry de rede não
 * avança duas vezes. Sequência menor/igual à última aceita com chave
 * nova é comando atrasado e é recusado. Papel e sessão são
 * conferidos sempre, mesmo para duplicado.
 */
export function evaluateCommandAcceptance(input: {
  device: RemoteDeviceState;
  command: RemoteCommandInput;
  /** Chaves de idempotência já aceitas deste dispositivo. */
  knownClientCommandIds: ReadonlySet<string>;
  /** Maior clientSeq já aceito deste dispositivo (0 = nenhum). */
  lastClientSeq: number;
  now: number;
}): CommandAcceptance {
  if (!canDeviceAct(input.device, input.now)) {
    return { ok: false, reason: "sessao-invalida" };
  }
  if (!canRoleCommand(input.device.role, input.command.type)) {
    return { ok: false, reason: "sem-permissao" };
  }
  if (input.knownClientCommandIds.has(input.command.clientCommandId)) {
    return { ok: true, duplicate: true };
  }
  if (input.command.clientSeq <= input.lastClientSeq) {
    return { ok: false, reason: "atrasado" };
  }
  return { ok: true, duplicate: false };
}

export interface QueuedRemoteCommand extends RemoteCommandInput {
  id: string;
  deviceId: string;
  deviceName: string;
  serverSeq: number;
  createdAt: number;
  expiresAt: number;
}

/**
 * O operador principal aplica? Só comando dentro da validade e que
 * esta aba ainda não aplicou (defesa em profundidade além do
 * servidor: heartbeat repetido não avança duas vezes).
 */
export function shouldApplyCommand(input: {
  command: Pick<QueuedRemoteCommand, "id" | "expiresAt"> &
    Partial<Pick<QueuedRemoteCommand, "deviceId" | "type">>;
  appliedIds: ReadonlySet<string>;
  now: number;
  /**
   * Saneamento P0-1: dispositivos revogados/recusados NESTA sessão do
   * operador. Comando em trânsito (despachado antes da revogação,
   * entregue num heartbeat que já estava a caminho) não é aplicado.
   */
  locallyRevokedDeviceIds?: ReadonlySet<string>;
  /**
   * Saneamento P0-1: visão atual dos dispositivos (mesma resposta do
   * heartbeat). Se o dispositivo não consta aprovado vigente com
   * papel que permite o comando, não aplica.
   */
  devices?: readonly RemoteDeviceView[];
}): boolean {
  if (input.appliedIds.has(input.command.id)) return false;
  if (input.now >= input.command.expiresAt) return false;
  if (input.command.deviceId && input.locallyRevokedDeviceIds?.has(input.command.deviceId)) return false;
  if (input.devices) {
    const device = input.devices.find((d) => d.id === input.command.deviceId);
    if (!device || device.status !== "approved") return false;
    if (input.command.type && !canRoleCommand(device.role, input.command.type)) return false;
  }
  return true;
}

/**
 * Saneamento P0-1 — decisão de despacho no servidor, revalidando o
 * dispositivo no momento de entregar a fila ao operador (não basta
 * ter sido válido no enqueue): revogado/recusado/expirado/ausente
 * cancela; papel que não permite mais rejeita; vencido expira.
 */
export type CommandDispatchDecision =
  | "despachar"
  | "cancelado"
  | "rejeitado"
  | "expirado";

export function commandDispatchDecision(input: {
  device: RemoteDeviceState | null | undefined;
  command: Pick<QueuedRemoteCommand, "type" | "expiresAt">;
  now: number;
}): CommandDispatchDecision {
  if (input.now >= input.command.expiresAt) return "expirado";
  if (!input.device || !canDeviceAct(input.device, input.now)) {
    return "cancelado";
  }
  if (!canRoleCommand(input.device.role, input.command.type)) {
    return "rejeitado";
  }
  return "despachar";
}

/**
 * Saneamento P0-1 — modo do canal remoto. Sem banco, o modo local
 * (sem autenticação de conta) só existe com opt-in explícito do
 * servidor da igreja (`LOUVORPRO_REMOTE_LOCAL=1`) ou em
 * desenvolvimento: implantação pública sem banco NÃO habilita
 * pareamento sem autenticação por acidente.
 */
export type RemoteMode = "nuvem" | "local" | "indisponivel";

export function resolveRemoteMode(input: {
  databaseConfigured: boolean;
  localOptIn: boolean;
  nodeEnv: string | undefined;
}): RemoteMode {
  if (input.databaseConfigured) return "nuvem";
  if (input.localOptIn || input.nodeEnv === "development" || input.nodeEnv === "test") {
    return "local";
  }
  return "indisponivel";
}

export function commandExpiry(now: number): number {
  return now + REMOTE_LIMITS.commandTtlMs;
}

/** Rótulo de auditoria: o quê + quem (ex.: "Avançar (Celular do ministro)"). */
export function auditLabel(command: {
  type: RemoteCommandType;
  deviceName: string;
  payload?: RemoteCommandPayload;
}): string {
  const base = REMOTE_COMMAND_LABELS[command.type];
  const detail =
    command.type === "stageMessage" && command.payload?.text
      ? `: “${command.payload.text.slice(0, 60)}”`
      : "";
  return `${base}${detail} (${command.deviceName})`;
}

// ---------------------------------------------------------- rate limiting

export interface RateLimitState {
  count: number;
  windowStartedAt: number;
}

export interface RateLimitDecision {
  allowed: boolean;
  state: RateLimitState;
  /** Ms até poder tentar de novo (0 quando permitido). */
  retryAfterMs: number;
}

/**
 * Janela fixa pura: o servidor guarda o estado por chave (IP no
 * pareamento, dispositivo nos comandos) e decide aqui. Tentativa
 * recusada não prorroga a janela.
 */
export function checkRateLimit(
  state: RateLimitState | undefined,
  now: number,
  limit: { max: number; windowMs: number },
): RateLimitDecision {
  if (!state || now - state.windowStartedAt >= limit.windowMs) {
    return {
      allowed: true,
      state: { count: 1, windowStartedAt: now },
      retryAfterMs: 0,
    };
  }
  if (state.count >= limit.max) {
    return {
      allowed: false,
      state,
      retryAfterMs: state.windowStartedAt + limit.windowMs - now,
    };
  }
  return {
    allowed: true,
    state: { count: state.count + 1, windowStartedAt: state.windowStartedAt },
    retryAfterMs: 0,
  };
}

// --------------------------------------------------------------- schemas

const optionalTrimmed = (max: number) =>
  z
    .string()
    .max(max)
    .optional()
    .transform((value) => {
      const cleaned = value?.trim();
      return cleaned ? cleaned : undefined;
    });

/** Pedido de pareamento do dispositivo remoto (corpo público). */
export const remotePairRequestSchema = z.object({
  code: z
    .string()
    .max(20)
    .transform((value) => normalizePairingCode(value))
    .refine(isValidPairingCode, "Código de pareamento inválido."),
  deviceName: optionalTrimmed(REMOTE_LIMITS.deviceNameMaxLength),
});

/** Comando do dispositivo remoto: validado inteiro antes de enfileirar. */
export const remoteCommandSchema = z
  .object({
    clientCommandId: z.string().min(8).max(120),
    clientSeq: z.number().int().min(1).max(1_000_000_000),
    type: z.enum([
      "next",
      "prev",
      "planItem",
      "emergency",
      "black",
      "logo",
      "hidden",
      "sendLive",
      "stageMessage",
      "clearStageMessage",
    ]),
    payload: z
      .object({
        itemId: optionalTrimmed(120),
        text: optionalTrimmed(REMOTE_LIMITS.stageMessageMaxLength),
      })
      .optional()
      .transform(
        (value): RemoteCommandPayload => ({
          itemId: value?.itemId,
          text: value?.text,
        }),
      ),
  })
  .superRefine((command, ctx) => {
    if (command.type === "planItem" && !command.payload.itemId) {
      ctx.addIssue({
        code: "custom",
        message: "Item do plano não informado.",
        path: ["payload", "itemId"],
      });
    }
    if (command.type === "stageMessage" && !command.payload.text) {
      ctx.addIssue({
        code: "custom",
        message: "Mensagem do palco vazia.",
        path: ["payload", "text"],
      });
    }
  });

/** Ação do operador sobre um dispositivo (aprovar/recusar/revogar/papel). */
export const remoteDeviceActionSchema = z.object({
  action: z.enum(["approve", "refuse", "revoke", "setRole"]),
  role: z.enum(["completo", "avancar", "mensagens", "leitura"]).optional(),
  sessionHours: z
    .number()
    .int()
    .min(REMOTE_LIMITS.sessionHours.min)
    .max(REMOTE_LIMITS.sessionHours.max)
    .optional(),
});

/** Estado refletido publicado pelo operador principal (saneado). */
export const remoteStateSnapshotSchema = z.object({
  phrase: z.string().max(2000),
  nextPhrase: z.string().max(2000),
  title: z.string().max(500),
  section: optionalTrimmed(200),
  displayMode: z.enum(["content", "black", "logo", "hidden"]),
  emergency: z.boolean(),
  frozen: z.boolean(),
  operatorMode: z.enum(["direct", "preview"]),
  pendingPreview: z.boolean(),
  planItems: z
    .array(
      z.object({
        id: z.string().min(1).max(120),
        title: z.string().max(500),
        kind: z.string().max(80),
        current: z.boolean(),
      }),
    )
    .max(REMOTE_LIMITS.planItemsMax),
  stageMessageText: optionalTrimmed(REMOTE_LIMITS.stageMessageMaxLength),
  updatedAt: z.number().finite().min(0),
});

/** Heartbeat do operador principal: estado + confirmações aplicadas. */
export const remoteOperatorHeartbeatSchema = z.object({
  instanceId: z.string().min(8).max(120),
  /** Assumir o posto de principal à força (decisão do operador). */
  forcePrincipal: z
    .boolean()
    .optional()
    .transform((value) => value === true),
  state: remoteStateSnapshotSchema,
  applied: z
    .array(
      z.object({
        id: z.string().min(1).max(120),
        result: z.enum(["applied", "expired", "ignored", "cancelled"]),
      }),
    )
    .max(100)
    .optional()
    .transform((value) => value ?? []),
});

/**
 * Recorta o estado refletido pelo papel antes de entregar ao remoto:
 * leitura só frase atual/próxima; aviso do palco só para quem pode
 * mandar mensagem. Menor privilégio também na leitura.
 */
export function snapshotForRole(
  snapshot: RemoteStateSnapshot,
  role: RemoteRole,
): RemoteStateSnapshot {
  return {
    ...snapshot,
    planItems: roleSeesPlanItems(role) ? snapshot.planItems : [],
    stageMessageText: roleSeesStageMessage(role)
      ? snapshot.stageMessageText
      : undefined,
  };
}

// ------------------------------------------- resumo na projeção (v9)

/** Resumo do remoto saneado para o ProjectionState v9. */
export function normalizeRemoteProjection(value: unknown): RemoteProjection {
  const raw =
    value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const count = (candidate: unknown): number =>
    typeof candidate === "number" && Number.isFinite(candidate) && candidate > 0
      ? Math.min(100, Math.floor(candidate))
      : 0;
  const summary: RemoteProjection = {
    connectedDevices: count(raw.connectedDevices),
    pendingDevices: count(raw.pendingDevices),
  };
  if (
    typeof raw.lastCommandAt === "number" &&
    Number.isFinite(raw.lastCommandAt) &&
    raw.lastCommandAt > 0
  ) {
    summary.lastCommandAt = raw.lastCommandAt;
  }
  if (typeof raw.lastCommandLabel === "string" && raw.lastCommandLabel.trim()) {
    summary.lastCommandLabel = raw.lastCommandLabel.trim().slice(0, 200);
  }
  return summary;
}

/** Nome do dispositivo saneado; vazio ganha nome genérico legível. */
export function normalizeDeviceName(value: unknown): string {
  if (typeof value === "string" && value.trim()) {
    return value.trim().slice(0, REMOTE_LIMITS.deviceNameMaxLength);
  }
  return "Celular";
}

// ------------------------------------------------- visões da interface

/** Dispositivo como o operador vê (sem token/hash, nunca). */
export interface RemoteDeviceView {
  id: string;
  name: string;
  role: RemoteRole;
  status: RemoteDeviceStatus;
  connected: boolean;
  createdAt: number;
  approvedAt?: number;
  expiresAt?: number;
  lastSeenAt?: number;
}

/** Linha da auditoria de comandos remotos (quem/quando/o quê). */
export interface RemoteAuditView {
  id: string;
  deviceName: string;
  type: RemoteCommandType;
  label: string;
  status: "queued" | "applied" | "expired" | "ignored" | "rejected" | "cancelled";
  createdAt: number;
  appliedAt?: number;
}

/** Comando entregue ao operador principal para aplicar. */
export interface RemoteQueuedCommand {
  id: string;
  deviceId: string;
  deviceName: string;
  clientCommandId: string;
  clientSeq: number;
  type: RemoteCommandType;
  payload: RemoteCommandPayload;
  serverSeq: number;
  createdAt: number;
  expiresAt: number;
}
