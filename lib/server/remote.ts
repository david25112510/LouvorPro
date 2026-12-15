import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import {
  auditLabel,
  canBecomePrincipal,
  canRoleCommand,
  commandDispatchDecision,
  checkRateLimit,
  commandExpiry,
  effectiveDeviceStatus,
  evaluateCommandAcceptance,
  evaluatePairingClaim,
  isDeviceConnected,
  normalizeDeviceName,
  pairingCodeFromBytes,
  REMOTE_LIMITS,
  resolveRemoteMode,
  type RemoteMode,
  transitionDevice,
  type DeviceTransition,
  type QueuedRemoteCommand,
  type RateLimitState,
  type RemoteAuditView,
  type RemoteDeviceView,
  type RemoteCommandInput,
} from "../remote";
import type {
  RemoteCommandPayload,
  RemoteCommandType,
  RemoteDeviceStatus,
  RemoteRole,
  RemoteStateSnapshot,
} from "../types";
import { currentUser } from "./auth";
import { getDb, isDatabaseConfigured, type Db, type DbDelegate } from "./db";

/**
 * Servidor do controle remoto (Fase 12, decisão D21).
 *
 * Dois modos, mesma lógica e mesmas rotas:
 * - **nuvem** (`DATABASE_URL` configurada): dispositivos/códigos/
 *   comandos/estado refletido no PostgreSQL via Prisma, isolados por
 *   conta do operador (login obrigatório para comandar o pareamento);
 * - **local** (sem banco): servidor rodando na rede da igreja guarda
 *   tudo em memória do processo — pareamento funciona sem internet e
 *   sem conta, e reiniciar o servidor revoga tudo (declarado).
 *
 * Sem servidor acessível não há remoto: o modo local em arquivo/
 * navegador continua operando na mesma máquina, como sempre.
 *
 * Segurança: token do dispositivo e código de pareamento só existem
 * aqui como SHA-256 com segredo (como a sessão da Fase 3); o token
 * puro vai em cookie httpOnly do celular; revogar/expirar corta na
 * próxima requisição; auditoria é a própria tabela de comandos, com
 * retenção curta e limpeza oportunista (LGPD: dado mínimo — sem IP,
 * sem user-agent, só o nome que o voluntário informou).
 */

export const REMOTE_COOKIE = "louvorpro_remoto";
export const OPERATOR_COOKIE = "louvorpro_operador_remoto";
/** Sala única do modo local (uma igreja, um servidor, um operador). */
export const LOCAL_ROOM_KEY = "local";
/** Posse do operador no servidor local: expira e pode ser retomada. */
const OPERATOR_CLAIM_TTL_MS = 6 * 3_600_000;

export type { RemoteMode };

export function remoteMode(): RemoteMode {
  return resolveRemoteMode({
    databaseConfigured: isDatabaseConfigured(),
    localOptIn: process.env.LOUVORPRO_REMOTE_LOCAL === "1",
    nodeEnv: process.env.NODE_ENV,
  });
}

export const REMOTE_UNAVAILABLE_ERROR =
  "Controle remoto indisponível neste servidor: sem banco configurado, o modo local sem autenticação só liga com LOUVORPRO_REMOTE_LOCAL=1 no servidor da igreja (nunca numa implantação pública).";

// ------------------------------------------------------------- segredos/hash

let ephemeralSecret: string | null = null;

function hashSecret(): string {
  const configured = process.env.SESSION_SECRET ?? "";
  if (configured.length >= 32) return configured;
  // Modo local sem segredo configurado: segredo do processo. Tokens
  // morrem com o servidor de qualquer forma (memória), então nada
  // utilizável vaza de um eventual dump.
  ephemeralSecret ??= randomBytes(32).toString("hex");
  return ephemeralSecret;
}

export function hashRemoteSecret(value: string): string {
  return createHash("sha256").update(`${hashSecret()}:${value}`).digest("hex");
}

export function newRemoteToken(): string {
  return randomBytes(32).toString("base64url");
}

export function newPairingCode(): string {
  return pairingCodeFromBytes(randomBytes(16));
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
}

// ---------------------------------------------------------------- registros

export interface RemoteDeviceRecord {
  id: string;
  roomKey: string;
  name: string;
  tokenHash: string;
  role: RemoteRole;
  status: RemoteDeviceStatus;
  expiresAt?: number;
  lastSeenAt?: number;
  lastClientSeq: number;
  createdAt: number;
  approvedAt?: number;
}

export type RemoteCommandStatus =
  | "queued"
  | "applied"
  | "expired"
  | "ignored"
  | "rejected"
  | "cancelled";

export type { RemoteAuditView, RemoteDeviceView };

export interface RemoteCommandRecord extends QueuedRemoteCommand {
  roomKey: string;
  status: RemoteCommandStatus;
  appliedAt?: number;
}

export interface RemoteRoomRecord {
  roomKey: string;
  principalInstanceId?: string;
  principalSeenAt?: number;
  state?: RemoteStateSnapshot;
  stateUpdatedAt?: number;
  /** Modo local: hash do token de posse do operador (memória). */
  operatorTokenHash?: string;
  operatorClaimedAt?: number;
}

function deviceView(device: RemoteDeviceRecord, now: number): RemoteDeviceView {
  return {
    id: device.id,
    name: device.name,
    role: device.role,
    status: effectiveDeviceStatus(device, now),
    connected: isDeviceConnected(device, now),
    createdAt: device.createdAt,
    approvedAt: device.approvedAt,
    expiresAt: device.expiresAt,
    lastSeenAt: device.lastSeenAt,
  };
}

function auditView(command: RemoteCommandRecord): RemoteAuditView {
  return {
    id: command.id,
    deviceName: command.deviceName,
    type: command.type,
    label: auditLabel(command),
    status: command.status,
    createdAt: command.createdAt,
    appliedAt: command.appliedAt,
  };
}

// ------------------------------------------------------------- rate limiting

const rateLimitStore = new Map<string, RateLimitState>();

/** Rate limit em memória do processo (mesmo limite declarado do login). */
export function remoteRateLimited(
  key: string,
  limit: { max: number; windowMs: number },
  now: number = Date.now(),
): { limited: boolean; retryAfterMs: number } {
  const decision = checkRateLimit(rateLimitStore.get(key), now, limit);
  rateLimitStore.set(key, decision.state);
  // Limpeza oportunista para o mapa não crescer sem fim.
  if (rateLimitStore.size > 5000) {
    for (const [candidate, state] of rateLimitStore) {
      if (now - state.windowStartedAt >= limit.windowMs) {
        rateLimitStore.delete(candidate);
      }
    }
  }
  return { limited: !decision.allowed, retryAfterMs: decision.retryAfterMs };
}

/**
 * Cookie seguro só sob HTTPS: na nuvem (Vercel) é sempre HTTPS e o
 * cookie vai `secure`; no servidor local da igreja o endereço costuma
 * ser http://IP-da-rede, onde cookie `secure` seria descartado pelo
 * navegador e o pareamento quebraria. Rede local confiável é o
 * pressuposto declarado desse modo — nunca exponha o servidor local
 * direto na internet.
 */
export function isHttpsRequest(request: Request): boolean {
  const forwarded = request.headers.get("x-forwarded-proto");
  if (forwarded) return forwarded.split(",")[0]?.trim() === "https";
  try {
    return new URL(request.url).protocol === "https:";
  } catch {
    return false;
  }
}

export function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim() || "desconhecido";
  return request.headers.get("x-real-ip") ?? "local";
}

/**
 * Defesa em profundidade contra CSRF: requisição de navegador com
 * Origin de outro host é recusada (cookies já são sameSite=lax e o
 * corpo é JSON, o que força preflight cross-origin).
 */
export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).host === request.headers.get("host");
  } catch {
    return false;
  }
}

// ------------------------------------------------------------ armazenamento

interface PairingCodeStoreRecord {
  id: string;
  roomKey: string;
  codeHash: string;
  expiresAt: number;
  usedAt?: number;
  createdAt: number;
}

export interface RemoteStore {
  createPairingCode(
    roomKey: string,
    codeHash: string,
    expiresAt: number,
    now: number,
  ): Promise<void>;
  claimPairingCode(
    codeHash: string,
    now: number,
  ): Promise<{ roomKey: string } | null>;
  cancelPairingCodes(roomKey: string): Promise<void>;
  createDevice(input: {
    roomKey: string;
    name: string;
    tokenHash: string;
    role: RemoteRole;
    now: number;
  }): Promise<RemoteDeviceRecord>;
  deviceByTokenHash(tokenHash: string): Promise<RemoteDeviceRecord | null>;
  touchDevice(id: string, now: number): Promise<void>;
  listDevices(roomKey: string, now: number): Promise<RemoteDeviceView[]>;
  transitionDevice(
    roomKey: string,
    deviceId: string,
    transition: DeviceTransition,
    now: number,
  ): Promise<{ ok: true; device: RemoteDeviceView } | { ok: false; error: string }>;
  revokeAllDevices(roomKey: string, now: number): Promise<void>;
  enqueueCommand(
    device: RemoteDeviceRecord,
    command: RemoteCommandInput,
    now: number,
  ): Promise<
    | { ok: true; duplicate: boolean; command: RemoteCommandRecord }
    | { ok: false; reason: "sem-permissao" | "atrasado" | "sessao-invalida" }
  >;
  pendingCommands(roomKey: string, now: number): Promise<RemoteCommandRecord[]>;
  confirmCommands(
    roomKey: string,
    applied: { id: string; result: "applied" | "expired" | "ignored" | "cancelled" }[],
    now: number,
  ): Promise<void>;
  audit(roomKey: string, limit: number): Promise<RemoteAuditView[]>;
  lastCommandForDevice(
    deviceId: string,
  ): Promise<{ clientCommandId: string; status: RemoteCommandStatus; type: RemoteCommandType } | null>;
  getRoom(roomKey: string): Promise<RemoteRoomRecord>;
  saveRoom(room: RemoteRoomRecord): Promise<void>;
  cleanup(now: number): Promise<void>;
}

// ---- implementação em memória (servidor local na rede da igreja) ----

interface MemoryState {
  codes: PairingCodeStoreRecord[];
  devices: RemoteDeviceRecord[];
  commands: RemoteCommandRecord[];
  rooms: Map<string, RemoteRoomRecord>;
  nextServerSeq: number;
  nextId: number;
}

const globalForRemote = globalThis as typeof globalThis & {
  __louvorproRemoteMemory?: MemoryState;
};

function memoryState(): MemoryState {
  globalForRemote.__louvorproRemoteMemory ??= {
    codes: [],
    devices: [],
    commands: [],
    rooms: new Map(),
    nextServerSeq: 1,
    nextId: 1,
  };
  return globalForRemote.__louvorproRemoteMemory;
}

function memoryId(prefix: string): string {
  const state = memoryState();
  const id = `${prefix}-${state.nextId}`;
  state.nextId += 1;
  return id;
}


/** Cancela comandos ainda na fila (auditoria preserva o registro). */
function cancelQueuedMemory(
  matches: (command: RemoteCommandRecord) => boolean,
  status: "cancelled" | "rejected",
): number {
  let count = 0;
  for (const command of memoryState().commands) {
    if (command.status === "queued" && matches(command)) {
      command.status = status;
      count += 1;
    }
  }
  return count;
}

const memoryStore: RemoteStore = {
  async createPairingCode(roomKey, codeHash, expiresAt, now) {
    const state = memoryState();
    // Um código ativo por vez: gerar outro invalida o anterior.
    state.codes = state.codes.filter((code) => code.roomKey !== roomKey);
    state.codes.push({
      id: memoryId("codigo"),
      roomKey,
      codeHash,
      expiresAt,
      createdAt: now,
    });
  },
  async claimPairingCode(codeHash, now) {
    const state = memoryState();
    const record = state.codes.find((code) => safeEqual(code.codeHash, codeHash));
    if (!record || !evaluatePairingClaim(record, now).ok) return null;
    record.usedAt = now;
    return { roomKey: record.roomKey };
  },
  async cancelPairingCodes(roomKey) {
    const state = memoryState();
    state.codes = state.codes.filter((code) => code.roomKey !== roomKey);
  },
  async createDevice(input) {
    const device: RemoteDeviceRecord = {
      id: memoryId("dispositivo"),
      roomKey: input.roomKey,
      name: normalizeDeviceName(input.name),
      tokenHash: input.tokenHash,
      role: input.role,
      status: "pending",
      lastClientSeq: 0,
      createdAt: input.now,
      lastSeenAt: input.now,
    };
    memoryState().devices.push(device);
    return device;
  },
  async deviceByTokenHash(tokenHash) {
    return (
      memoryState().devices.find((device) =>
        safeEqual(device.tokenHash, tokenHash),
      ) ?? null
    );
  },
  async touchDevice(id, now) {
    const device = memoryState().devices.find((candidate) => candidate.id === id);
    if (device && (device.lastSeenAt === undefined || now - device.lastSeenAt > 5000)) {
      device.lastSeenAt = now;
    }
  },
  async listDevices(roomKey, now) {
    return memoryState()
      .devices.filter((device) => device.roomKey === roomKey)
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((device) => deviceView(device, now));
  },
  async transitionDevice(roomKey, deviceId, transition, now) {
    const device = memoryState().devices.find(
      (candidate) => candidate.id === deviceId && candidate.roomKey === roomKey,
    );
    if (!device) return { ok: false, error: "Dispositivo não encontrado." };
    const result = transitionDevice(device, transition, now);
    if (!result.ok) return result;
    device.status = result.device.status;
    device.role = result.device.role;
    device.expiresAt = result.device.expiresAt;
    if (transition.action === "approve") device.approvedAt = now;
    // Saneamento P0-1: revogar/recusar cancela a fila pendente do
    // dispositivo na mesma seção síncrona (atômico em memória);
    // trocar papel cancela o que o novo papel não permite mais.
    if (transition.action === "revoke" || transition.action === "refuse") {
      cancelQueuedMemory((c) => c.deviceId === device.id, "cancelled");
    } else if (transition.action === "setRole") {
      cancelQueuedMemory(
        (c) => c.deviceId === device.id && !canRoleCommand(device.role, c.type),
        "rejected",
      );
    }
    return { ok: true, device: deviceView(device, now) };
  },
  async revokeAllDevices(roomKey) {
    // Saneamento P0-1: desligar/revogar todos cancela a fila inteira.
    cancelQueuedMemory((c) => c.roomKey === roomKey, "cancelled");
    for (const device of memoryState().devices) {
      if (
        device.roomKey === roomKey &&
        (device.status === "pending" || device.status === "approved")
      ) {
        device.status = "revoked";
        device.expiresAt = undefined;
      }
    }
  },
  async enqueueCommand(deviceInput, command, now) {
    const state = memoryState();
    // Saneamento P0-1: relê o registro vigente — o objeto que a rota
    // resolveu pode estar velho se a revogação chegou no meio.
    const device =
      state.devices.find((candidate) => candidate.id === deviceInput.id) ??
      deviceInput;
    const known = new Set(
      state.commands
        .filter((candidate) => candidate.deviceId === device.id)
        .map((candidate) => candidate.clientCommandId),
    );
    const acceptance = evaluateCommandAcceptance({
      device,
      command,
      knownClientCommandIds: known,
      lastClientSeq: device.lastClientSeq,
      now,
    });
    if (!acceptance.ok) return acceptance;
    if (acceptance.duplicate) {
      const existing = state.commands.find(
        (candidate) =>
          candidate.deviceId === device.id &&
          candidate.clientCommandId === command.clientCommandId,
      )!;
      return { ok: true, duplicate: true, command: existing };
    }
    const record: RemoteCommandRecord = {
      id: memoryId("comando"),
      roomKey: device.roomKey,
      deviceId: device.id,
      deviceName: device.name,
      clientCommandId: command.clientCommandId,
      clientSeq: command.clientSeq,
      type: command.type,
      payload: command.payload ?? {},
      status: "queued",
      serverSeq: state.nextServerSeq,
      createdAt: now,
      expiresAt: commandExpiry(now),
    };
    state.nextServerSeq += 1;
    state.commands.push(record);
    device.lastClientSeq = command.clientSeq;
    device.lastSeenAt = now;
    return { ok: true, duplicate: false, command: record };
  },
  async pendingCommands(roomKey, now) {
    const state = memoryState();
    // Saneamento P0-1: revalida cada comando contra o dispositivo
    // vigente antes de despachar — revogado/expirado cancela, papel
    // insuficiente rejeita, vencido expira. Nada pendente de
    // revogado é entregue ao operador.
    for (const command of state.commands) {
      if (command.roomKey !== roomKey || command.status !== "queued") continue;
      const device = state.devices.find((d) => d.id === command.deviceId);
      const decision = commandDispatchDecision({ device, command, now });
      if (decision === "expirado") command.status = "expired";
      else if (decision === "cancelado") command.status = "cancelled";
      else if (decision === "rejeitado") command.status = "rejected";
    }
    return state.commands
      .filter((command) => command.roomKey === roomKey && command.status === "queued")
      .sort((a, b) => a.serverSeq - b.serverSeq);
  },
  async confirmCommands(roomKey, applied, now) {
    for (const entry of applied) {
      const command = memoryState().commands.find(
        (candidate) => candidate.id === entry.id && candidate.roomKey === roomKey,
      );
      if (command && command.status === "queued") {
        command.status = entry.result;
        command.appliedAt = now;
      }
    }
  },
  async audit(roomKey, limit) {
    return memoryState()
      .commands.filter((command) => command.roomKey === roomKey)
      .sort((a, b) => b.serverSeq - a.serverSeq)
      .slice(0, limit)
      .map(auditView);
  },
  async lastCommandForDevice(deviceId) {
    const command = memoryState()
      .commands.filter((candidate) => candidate.deviceId === deviceId)
      .sort((a, b) => b.serverSeq - a.serverSeq)[0];
    return command
      ? {
          clientCommandId: command.clientCommandId,
          status: command.status,
          type: command.type,
        }
      : null;
  },
  async getRoom(roomKey) {
    return memoryState().rooms.get(roomKey) ?? { roomKey };
  },
  async saveRoom(room) {
    memoryState().rooms.set(room.roomKey, room);
  },
  async cleanup(now) {
    const state = memoryState();
    state.codes = state.codes.filter(
      (code) => code.usedAt === undefined && now < code.expiresAt,
    );
    state.devices = state.devices.filter((device) => {
      const status = effectiveDeviceStatus(device, now);
      if (status === "pending") {
        return now - device.createdAt <= REMOTE_LIMITS.pendingRequestTtlMs;
      }
      if (status === "approved") return true;
      return now - device.createdAt <= REMOTE_LIMITS.auditRetentionMs;
    });
    state.commands = state.commands.filter(
      (command) => now - command.createdAt <= REMOTE_LIMITS.auditRetentionMs,
    );
  },
};

// ---- implementação PostgreSQL/Prisma (nuvem) ----

interface DeviceRow {
  id: string;
  userId: string;
  name: string;
  tokenHash: string;
  role: string;
  status: string;
  expiresAt: Date | null;
  lastSeenAt: Date | null;
  lastClientSeq: number;
  createdAt: Date;
  approvedAt: Date | null;
}

interface CommandRow {
  id: string;
  userId: string;
  deviceId: string;
  deviceName: string;
  clientCommandId: string;
  clientSeq: number;
  type: string;
  payload: unknown;
  status: string;
  serverSeq: number;
  createdAt: Date;
  expiresAt: Date;
  appliedAt: Date | null;
}

function toDevice(row: DeviceRow): RemoteDeviceRecord {
  return {
    id: row.id,
    roomKey: row.userId,
    name: row.name,
    tokenHash: row.tokenHash,
    role: (row.role as RemoteRole) ?? "avancar",
    status: (row.status as RemoteDeviceStatus) ?? "pending",
    expiresAt: row.expiresAt?.getTime(),
    lastSeenAt: row.lastSeenAt?.getTime(),
    lastClientSeq: row.lastClientSeq ?? 0,
    createdAt: row.createdAt.getTime(),
    approvedAt: row.approvedAt?.getTime(),
  };
}

function toCommand(row: CommandRow): RemoteCommandRecord {
  const payload =
    row.payload && typeof row.payload === "object"
      ? (row.payload as RemoteCommandPayload)
      : {};
  return {
    id: row.id,
    roomKey: row.userId,
    deviceId: row.deviceId,
    deviceName: row.deviceName,
    clientCommandId: row.clientCommandId,
    clientSeq: row.clientSeq,
    type: row.type as RemoteCommandType,
    payload,
    status: (row.status as RemoteCommandStatus) ?? "queued",
    serverSeq: row.serverSeq,
    createdAt: row.createdAt.getTime(),
    expiresAt: row.expiresAt.getTime(),
    appliedAt: row.appliedAt?.getTime(),
  };
}

async function prismaStore(): Promise<RemoteStore> {
  const db: Db & Record<string, DbDelegate> = (await getDb()) as Db &
    Record<string, DbDelegate>;
  return {
    async createPairingCode(roomKey, codeHash, expiresAt) {
      await db.remotePairingCode.deleteMany({ where: { userId: roomKey } });
      await db.remotePairingCode.create({
        data: { userId: roomKey, codeHash, expiresAt: new Date(expiresAt) },
      });
    },
    async claimPairingCode(codeHash, now) {
      const row = (await db.remotePairingCode.findUnique({
        where: { codeHash },
      })) as { id: string; userId: string; expiresAt: Date; usedAt: Date | null } | null;
      if (!row) return null;
      const claim = evaluatePairingClaim(
        { expiresAt: row.expiresAt.getTime(), usedAt: row.usedAt?.getTime() },
        now,
      );
      if (!claim.ok) return null;
      // Uso único mesmo sob corrida: só quem grava usedAt primeiro leva.
      const updated = (await db.remotePairingCode.updateMany({
        where: { id: row.id, usedAt: null },
        data: { usedAt: new Date(now) },
      })) as { count: number };
      return updated.count === 1 ? { roomKey: row.userId } : null;
    },
    async cancelPairingCodes(roomKey) {
      await db.remotePairingCode.deleteMany({ where: { userId: roomKey } });
    },
    async createDevice(input) {
      const row = (await db.remoteDevice.create({
        data: {
          userId: input.roomKey,
          name: normalizeDeviceName(input.name),
          tokenHash: input.tokenHash,
          role: input.role,
          status: "pending",
          lastSeenAt: new Date(input.now),
        },
      })) as DeviceRow;
      return toDevice(row);
    },
    async deviceByTokenHash(tokenHash) {
      const row = (await db.remoteDevice.findUnique({
        where: { tokenHash },
      })) as DeviceRow | null;
      return row ? toDevice(row) : null;
    },
    async touchDevice(id, now) {
      await db.remoteDevice.updateMany({
        where: {
          id,
          OR: [{ lastSeenAt: null }, { lastSeenAt: { lt: new Date(now - 5000) } }],
        },
        data: { lastSeenAt: new Date(now) },
      });
    },
    async listDevices(roomKey, now) {
      const rows = (await db.remoteDevice.findMany({
        where: { userId: roomKey },
        orderBy: { createdAt: "desc" },
        take: 100,
      })) as DeviceRow[];
      return rows.map((row) => deviceView(toDevice(row), now));
    },
    async transitionDevice(roomKey, deviceId, transition, now) {
      // Saneamento P0-1: transição + cancelamento da fila na MESMA
      // transação — revogação confirmada nunca deixa comando pendente
      // despachável, nem sob corrida com o heartbeat do operador.
      return db.$transaction(async (tx) => {
        const row = (await tx.remoteDevice.findFirst({
          where: { id: deviceId, userId: roomKey },
        })) as DeviceRow | null;
        if (!row) return { ok: false as const, error: "Dispositivo não encontrado." };
        const device = toDevice(row);
        const result = transitionDevice(device, transition, now);
        if (!result.ok) return result;
        await tx.remoteDevice.updateMany({
          where: { id: deviceId, userId: roomKey },
          data: {
            status: result.device.status,
            role: result.device.role,
            expiresAt: result.device.expiresAt
              ? new Date(result.device.expiresAt)
              : null,
            ...(transition.action === "approve"
              ? { approvedAt: new Date(now) }
              : {}),
          },
        });
        if (transition.action === "revoke" || transition.action === "refuse") {
          await tx.remoteCommand.updateMany({
            where: { userId: roomKey, deviceId, status: "queued" },
            data: { status: "cancelled" },
          });
        } else if (transition.action === "setRole") {
          const queued = (await tx.remoteCommand.findMany({
            where: { userId: roomKey, deviceId, status: "queued" },
            select: { id: true, type: true },
          })) as { id: string; type: RemoteCommandType }[];
          const rejected = queued
            .filter((c) => !canRoleCommand(result.device.role, c.type))
            .map((c) => c.id);
          if (rejected.length > 0) {
            await tx.remoteCommand.updateMany({
              where: { id: { in: rejected }, userId: roomKey, status: "queued" },
              data: { status: "rejected" },
            });
          }
        }
        const updated = (await tx.remoteDevice.findFirst({
          where: { id: deviceId, userId: roomKey },
        })) as DeviceRow;
        return { ok: true as const, device: deviceView(toDevice(updated), now) };
      });
    },
    async revokeAllDevices(roomKey) {
      // Saneamento P0-1: revogar todos + cancelar a fila, atômico.
      await db.$transaction(async (tx) => {
        await tx.remoteCommand.updateMany({
          where: { userId: roomKey, status: "queued" },
          data: { status: "cancelled" },
        });
        await tx.remoteDevice.updateMany({
          where: { userId: roomKey, status: { in: ["pending", "approved"] } },
          data: { status: "revoked", expiresAt: null },
        });
      });
    },
    async enqueueCommand(deviceInput, command, now) {
      // Saneamento P0-1: autorização + enqueue na mesma transação,
      // relendo o dispositivo vigente — revogação que chega no meio
      // não deixa comando novo entrar na fila.
      try {
        return await db.$transaction(async (tx) => {
          const row = (await tx.remoteDevice.findFirst({
            where: { id: deviceInput.id, userId: deviceInput.roomKey },
          })) as DeviceRow | null;
          if (!row) return { ok: false as const, reason: "sessao-invalida" as const };
          const device = toDevice(row);
          const recent = (await tx.remoteCommand.findMany({
            where: { deviceId: device.id },
            select: { clientCommandId: true },
            orderBy: { serverSeq: "desc" },
            take: 200,
          })) as { clientCommandId: string }[];
          const acceptance = evaluateCommandAcceptance({
            device,
            command,
            knownClientCommandIds: new Set(recent.map((r) => r.clientCommandId)),
            lastClientSeq: device.lastClientSeq,
            now,
          });
          if (!acceptance.ok) return acceptance;
          if (acceptance.duplicate) {
            const existing = (await tx.remoteCommand.findFirst({
              where: { deviceId: device.id, clientCommandId: command.clientCommandId },
            })) as CommandRow;
            return { ok: true as const, duplicate: true, command: toCommand(existing) };
          }
          const created = (await tx.remoteCommand.create({
            data: {
              userId: device.roomKey,
              deviceId: device.id,
              deviceName: device.name,
              clientCommandId: command.clientCommandId,
              clientSeq: command.clientSeq,
              type: command.type,
              payload: command.payload ?? {},
              status: "queued",
              expiresAt: new Date(commandExpiry(now)),
            },
          })) as CommandRow;
          await tx.remoteDevice.updateMany({
            where: { id: device.id, userId: device.roomKey },
            data: { lastClientSeq: command.clientSeq, lastSeenAt: new Date(now) },
          });
          return { ok: true as const, duplicate: false, command: toCommand(created) };
        });
      } catch (error) {
        // Corrida de retry: a unicidade (dispositivo, chave) pegou o
        // duplicado — confirma o comando original sem enfileirar outro.
        const message = error instanceof Error ? error.message : "";
        if (!/unique/i.test(message)) throw error;
        const row = (await db.remoteCommand.findFirst({
          where: { deviceId: deviceInput.id, clientCommandId: command.clientCommandId },
        })) as CommandRow | null;
        if (!row) throw error;
        return { ok: true as const, duplicate: true, command: toCommand(row) };
      }
    },
    async pendingCommands(roomKey, now) {
      // Saneamento P0-1: despacho revalida o dispositivo vigente de
      // cada comando (revogado/expirado cancela, papel insuficiente
      // rejeita, vencido expira) antes de entregar ao operador.
      return db.$transaction(async (tx) => {
        const rows = (await tx.remoteCommand.findMany({
          where: { userId: roomKey, status: "queued" },
          orderBy: { serverSeq: "asc" },
          take: 100,
        })) as CommandRow[];
        if (rows.length === 0) return [];
        const deviceRows = (await tx.remoteDevice.findMany({
          where: { userId: roomKey, id: { in: [...new Set(rows.map((r) => r.deviceId))] } },
        })) as DeviceRow[];
        const devices = new Map(deviceRows.map((r) => [r.id, toDevice(r)]));
        const dispatch: RemoteCommandRecord[] = [];
        const byStatus = new Map<string, string[]>();
        for (const row of rows) {
          const command = toCommand(row);
          const decision = commandDispatchDecision({
            device: devices.get(row.deviceId),
            command,
            now,
          });
          if (decision === "despachar") dispatch.push(command);
          else {
            const status =
              decision === "expirado" ? "expired"
              : decision === "cancelado" ? "cancelled" : "rejected";
            byStatus.set(status, [...(byStatus.get(status) ?? []), row.id]);
          }
        }
        for (const [status, ids] of byStatus) {
          await tx.remoteCommand.updateMany({
            where: { id: { in: ids }, userId: roomKey, status: "queued" },
            data: { status },
          });
        }
        return dispatch;
      });
    },
    async confirmCommands(roomKey, applied, now) {
      for (const entry of applied) {
        await db.remoteCommand.updateMany({
          where: { id: entry.id, userId: roomKey, status: "queued" },
          data: { status: entry.result, appliedAt: new Date(now) },
        });
      }
    },
    async audit(roomKey, limit) {
      const rows = (await db.remoteCommand.findMany({
        where: { userId: roomKey },
        orderBy: { serverSeq: "desc" },
        take: limit,
      })) as CommandRow[];
      return rows.map((row) => auditView(toCommand(row)));
    },
    async lastCommandForDevice(deviceId) {
      const row = (await db.remoteCommand.findFirst({
        where: { deviceId },
        orderBy: { serverSeq: "desc" },
      })) as CommandRow | null;
      if (!row) return null;
      const command = toCommand(row);
      return {
        clientCommandId: command.clientCommandId,
        status: command.status,
        type: command.type,
      };
    },
    async getRoom(roomKey) {
      const row = (await db.remoteRoom.findUnique({
        where: { userId: roomKey },
      })) as {
        principalInstanceId: string | null;
        principalSeenAt: Date | null;
        state: unknown;
        stateUpdatedAt: Date | null;
      } | null;
      if (!row) return { roomKey };
      return {
        roomKey,
        principalInstanceId: row.principalInstanceId ?? undefined,
        principalSeenAt: row.principalSeenAt?.getTime(),
        state:
          row.state && typeof row.state === "object"
            ? (row.state as RemoteStateSnapshot)
            : undefined,
        stateUpdatedAt: row.stateUpdatedAt?.getTime(),
      };
    },
    async saveRoom(room) {
      const data = {
        principalInstanceId: room.principalInstanceId ?? null,
        principalSeenAt: room.principalSeenAt
          ? new Date(room.principalSeenAt)
          : null,
        state: room.state ?? {},
        stateUpdatedAt: room.stateUpdatedAt
          ? new Date(room.stateUpdatedAt)
          : null,
      };
      await db.remoteRoom.upsert({
        where: { userId: room.roomKey },
        create: { userId: room.roomKey, ...data },
        update: data,
      });
    },
    async cleanup(now) {
      // Limpeza global de retenção (sem userId de propósito): só
      // apaga código usado/expirado, pendente velho e comando fora
      // da retenção de auditoria — nenhum dado vigente é tocado.
      await db.remotePairingCode.deleteMany({
        where: {
          OR: [{ usedAt: { not: null } }, { expiresAt: { lte: new Date(now) } }],
        },
      });
      await db.remoteDevice.deleteMany({
        where: {
          status: "pending",
          createdAt: { lt: new Date(now - REMOTE_LIMITS.pendingRequestTtlMs) },
        },
      });
      await db.remoteCommand.deleteMany({
        where: {
          createdAt: { lt: new Date(now - REMOTE_LIMITS.auditRetentionMs) },
        },
      });
    },
  };
}

/** Só para testes: zera o estado em memória do modo local. */
export function resetRemoteMemoryForTests(): void {
  globalForRemote.__louvorproRemoteMemory = undefined;
}

export async function remoteStore(): Promise<RemoteStore> {
  return remoteMode() === "nuvem" ? prismaStore() : memoryStore;
}

// ------------------------------------------------------- quem está chamando

export type OperatorResolution =
  | { ok: true; mode: RemoteMode; roomKey: string }
  | {
      ok: false;
      status: number;
      error: string;
      needsLogin?: boolean;
      needsClaim?: boolean;
    };

/**
 * Resolve o operador principal da requisição.
 * - Nuvem: sessão da conta (login) manda; sala = usuário.
 * - Local: posse por cookie httpOnly reivindicada ao ligar o remoto
 *   (`claim: true`). Outro navegador sem a posse não gera código nem
 *   aprova dispositivo — presença física na cabine é a âncora, e a
 *   posse expira; reiniciar o servidor local também libera.
 */
export async function resolveOperator(input: {
  claim?: boolean;
  now?: number;
  /** Requisição sob HTTPS (cookie de posse vai `secure`). */
  secure?: boolean;
}): Promise<OperatorResolution> {
  const now = input.now ?? Date.now();
  if (remoteMode() === "indisponivel") {
    return { ok: false, status: 503, error: REMOTE_UNAVAILABLE_ERROR };
  }
  if (remoteMode() === "nuvem") {
    const user = await currentUser();
    if (!user) {
      return {
        ok: false,
        status: 401,
        needsLogin: true,
        error:
          "Faça login na conta da igreja para usar o controle remoto na nuvem.",
      };
    }
    return { ok: true, mode: "nuvem", roomKey: user.id };
  }

  const store = memoryStore;
  const room = await store.getRoom(LOCAL_ROOM_KEY);
  const jar = await cookies();
  const presented = jar.get(OPERATOR_COOKIE)?.value;
  const presentedHash = presented ? hashRemoteSecret(presented) : undefined;
  const claimValid =
    room.operatorTokenHash !== undefined &&
    room.operatorClaimedAt !== undefined &&
    now - room.operatorClaimedAt <= OPERATOR_CLAIM_TTL_MS;

  if (claimValid && presentedHash && safeEqual(presentedHash, room.operatorTokenHash!)) {
    return { ok: true, mode: "local", roomKey: LOCAL_ROOM_KEY };
  }
  if (!input.claim) {
    return {
      ok: false,
      status: claimValid ? 409 : 401,
      needsClaim: !claimValid,
      error: claimValid
        ? "Outro navegador é o operador principal do remoto neste servidor local. Desligue o remoto lá ou aguarde a posse expirar."
        : "Ligue o controle remoto neste operador para assumir o posto principal.",
    };
  }
  if (claimValid) {
    return {
      ok: false,
      status: 409,
      error:
        "Outro navegador é o operador principal do remoto neste servidor local. Desligue o remoto lá ou reinicie o servidor local.",
    };
  }
  const token = newRemoteToken();
  await store.saveRoom({
    ...room,
    operatorTokenHash: hashRemoteSecret(token),
    operatorClaimedAt: now,
  });
  jar.set(OPERATOR_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: input.secure === true,
    path: "/api/remoto",
    maxAge: Math.floor(OPERATOR_CLAIM_TTL_MS / 1000),
  });
  return { ok: true, mode: "local", roomKey: LOCAL_ROOM_KEY };
}

/** Libera a posse local e o posto de principal (ao desligar o remoto). */
export async function releaseOperator(roomKey: string): Promise<void> {
  const store = await remoteStore();
  // Saneamento P0-1: desligar o remoto cancela a fila pendente
  // (revokeAllDevices já cancela; aqui é a rede de segurança para
  // qualquer caminho que libere o posto sem revogar antes).
  await store.revokeAllDevices(roomKey, Date.now());
  const room = await store.getRoom(roomKey);
  await store.saveRoom({
    ...room,
    principalInstanceId: undefined,
    principalSeenAt: undefined,
    operatorTokenHash: undefined,
    operatorClaimedAt: undefined,
  });
  const jar = await cookies();
  jar.delete({ name: OPERATOR_COOKIE, path: "/api/remoto" });
}

/** Dispositivo remoto da requisição (cookie httpOnly), ou null. */
export async function resolveRemoteDevice(
  now: number = Date.now(),
): Promise<RemoteDeviceRecord | null> {
  if (remoteMode() === "indisponivel") return null;
  const jar = await cookies();
  const token = jar.get(REMOTE_COOKIE)?.value;
  if (!token) return null;
  const store = await remoteStore();
  const device = await store.deviceByTokenHash(hashRemoteSecret(token));
  if (device) await store.touchDevice(device.id, now);
  return device;
}

export async function setRemoteCookie(
  token: string,
  secure: boolean,
): Promise<void> {
  const jar = await cookies();
  jar.set(REMOTE_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/api/remoto",
    // Teto do cookie; quem manda na validade é a sessão no servidor.
    maxAge: 24 * 3_600,
  });
}

export async function clearRemoteCookie(): Promise<void> {
  const jar = await cookies();
  jar.delete({ name: REMOTE_COOKIE, path: "/api/remoto" });
}

/**
 * Heartbeat do operador principal: confirma comandos aplicados,
 * publica o estado refletido e devolve a fila — só para quem é o
 * principal (outra aba da mesma conta não aplica comando em dobro).
 */
export async function operatorHeartbeat(input: {
  roomKey: string;
  instanceId: string;
  forcePrincipal: boolean;
  state: RemoteStateSnapshot;
  applied: { id: string; result: "applied" | "expired" | "ignored" | "cancelled" }[];
  now: number;
}): Promise<{
  principal: boolean;
  commands: RemoteCommandRecord[];
  devices: RemoteDeviceView[];
  audit: RemoteAuditView[];
}> {
  const store = await remoteStore();
  await store.cleanup(input.now);
  const room = await store.getRoom(input.roomKey);
  const principal = canBecomePrincipal({
    currentPrincipalId: room.principalInstanceId,
    principalSeenAt: room.principalSeenAt,
    candidateId: input.instanceId,
    now: input.now,
    force: input.forcePrincipal,
  });
  if (principal) {
    await store.confirmCommands(input.roomKey, input.applied, input.now);
    await store.saveRoom({
      ...room,
      principalInstanceId: input.instanceId,
      principalSeenAt: input.now,
      state: input.state,
      stateUpdatedAt: input.now,
    });
  }
  const [commands, devices, audit] = await Promise.all([
    principal ? store.pendingCommands(input.roomKey, input.now) : Promise.resolve([]),
    store.listDevices(input.roomKey, input.now),
    store.audit(input.roomKey, REMOTE_LIMITS.auditMax),
  ]);
  return { principal, commands, devices, audit };
}
