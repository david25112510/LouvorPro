import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import {
  activeReaders,
  createReaderRegistry,
  evaluateFollowRead,
  followStateFingerprint,
  isFollowOperatorOnline,
  isValidPublicToken,
  publicTokenFromBytes,
  registerReader,
  resolveFollowMode,
  type FollowMode,
  type FollowPublicState,
  type FollowReaderRegistry,
  type FollowReadStatus,
} from "../follow-along";
import { canBecomePrincipal } from "../remote";
import { resolveEmailLinkBase } from "../security";
import { currentUser } from "./auth";
import { getDb, isDatabaseConfigured, type Db, type DbDelegate } from "./db";
import { remoteRateLimited } from "./remote";

/**
 * Servidor da letra no celular (decisão D31).
 *
 * Dois modos, mesma lógica e mesmas rotas (desenho do remoto, D21):
 * - **nuvem** (`DATABASE_URL` configurada): sala por conta na tabela
 *   `FollowRoom` (estado público + versão), operador logado publica,
 *   congregação lê pelo endereço com token da sala (`?sala=…`);
 * - **local** (sem banco, opt-in explícito do servidor da igreja):
 *   sala única em memória do processo, posse do operador por cookie
 *   httpOnly reivindicada ao ligar — reiniciar o servidor desliga e
 *   revoga tudo (declarado).
 *
 * Segurança/privacidade: o público só lê o estado público (lista
 * branca validada por schema); código curto opcional é derivado no
 * servidor (nunca guardado em claro) e a sessão do celular é um
 * cookie httpOnly revogável por `codeVersion` — desligar, girar o
 * código ou alternar a exigência corta a leitura na hora. Nenhum
 * dado pessoal do público é guardado: leitores são contagem
 * efêmera em memória por id de aba, sem IP em log nem analytics.
 * Um snapshot, muitos leitores: a resposta é serializada uma vez
 * por versão e o polling usa ETag/304.
 */

export const FOLLOW_COOKIE = "louvorpro_acompanhar";
export const FOLLOW_OPERATOR_COOKIE = "louvorpro_operador_acompanhar";
/** Sala única do modo local (uma igreja, um servidor, um operador). */
export const FOLLOW_LOCAL_ROOM_KEY = "local";
const OPERATOR_CLAIM_TTL_MS = 6 * 3_600_000;

export type { FollowMode };

export function followMode(): FollowMode {
  return resolveFollowMode({
    databaseConfigured: isDatabaseConfigured(),
    // Mesmo opt-in do servidor local do remoto, ou o próprio da
    // letra no celular — quem já roda o servidor da igreja não
    // precisa de uma segunda variável para o mesmo servidor.
    localOptIn:
      process.env.LOUVORPRO_ACOMPANHAR_LOCAL === "1" ||
      process.env.LOUVORPRO_REMOTE_LOCAL === "1",
    nodeEnv: process.env.NODE_ENV,
  });
}

export const FOLLOW_UNAVAILABLE_ERROR =
  "Letra no celular indisponível neste servidor: sem banco configurado, o modo local só liga com LOUVORPRO_ACOMPANHAR_LOCAL=1 (ou LOUVORPRO_REMOTE_LOCAL=1) no servidor da igreja — nunca numa implantação pública por acidente.";

// ------------------------------------------------------------- segredos/hash

let ephemeralSecret: string | null = null;

function hashSecret(): string {
  const configured = process.env.SESSION_SECRET ?? "";
  if (configured.length >= 32) return configured;
  // Modo local sem segredo configurado: segredo do processo. Código
  // e sessões morrem com o servidor de qualquer forma (memória).
  ephemeralSecret ??= randomBytes(32).toString("hex");
  return ephemeralSecret;
}

function hashValue(value: string): string {
  return createHash("sha256").update(`${hashSecret()}:${value}`).digest("hex");
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
}

/**
 * Código curto vigente da sala, derivado deterministicamente do
 * segredo + sala + versão: o operador pode vê-lo no painel a
 * qualquer momento sem o servidor guardar o código em claro, e
 * girar a versão troca o código e revoga as sessões de uma vez.
 */
export function deriveFollowCode(roomKey: string, codeVersion: number): string {
  const digest = createHmac("sha256", hashSecret())
    .update(`louvorpro-acompanhar-codigo:${roomKey}:${codeVersion}`)
    .digest();
  const value = digest.readUInt32BE(0) % 1_000_000;
  return String(value).padStart(6, "0");
}

export function isFollowCodeCorrect(input: {
  roomKey: string;
  codeVersion: number;
  code: string;
}): boolean {
  return safeEqual(
    input.code,
    deriveFollowCode(input.roomKey, input.codeVersion),
  );
}

/** Valor da sessão pública (cookie httpOnly) para esta versão. */
export function followSessionValue(roomKey: string, codeVersion: number): string {
  return hashValue(`louvorpro-acompanhar-sessao:${roomKey}:${codeVersion}`);
}

export function isFollowSessionValid(input: {
  roomKey: string;
  codeVersion: number;
  presented: string | undefined;
}): boolean {
  if (!input.presented) return false;
  return safeEqual(
    input.presented,
    followSessionValue(input.roomKey, input.codeVersion),
  );
}

// ------------------------------------------------------------------- sala

export interface FollowRoomRecord {
  roomKey: string;
  publicToken: string;
  enabled: boolean;
  requireCode: boolean;
  codeVersion: number;
  principalInstanceId?: string;
  principalSeenAt?: number;
  state?: FollowPublicState;
  stateFingerprint?: string;
  stateVersion: number;
  stateUpdatedAt?: number;
  /** Modo local: hash do token de posse do operador (memória). */
  operatorTokenHash?: string;
  operatorClaimedAt?: number;
}

function emptyRoom(roomKey: string): FollowRoomRecord {
  return {
    roomKey,
    publicToken: publicTokenFromBytes(randomBytes(16)),
    enabled: false,
    requireCode: false,
    codeVersion: 1,
    stateVersion: 0,
  };
}

interface FollowStore {
  getRoom(roomKey: string): Promise<FollowRoomRecord>;
  saveRoom(room: FollowRoomRecord): Promise<void>;
  roomByToken(token: string): Promise<FollowRoomRecord | null>;
}

// ---- memória (servidor local na rede da igreja) ----

const globalForFollow = globalThis as typeof globalThis & {
  __louvorproFollowMemory?: Map<string, FollowRoomRecord>;
  __louvorproFollowReaders?: Map<string, FollowReaderRegistry>;
  __louvorproFollowBodyCache?: Map<string, { etag: string; body: string }>;
};

function memoryRooms(): Map<string, FollowRoomRecord> {
  globalForFollow.__louvorproFollowMemory ??= new Map();
  return globalForFollow.__louvorproFollowMemory;
}

const memoryStore: FollowStore = {
  async getRoom(roomKey) {
    const rooms = memoryRooms();
    let room = rooms.get(roomKey);
    if (!room) {
      room = emptyRoom(roomKey);
      rooms.set(roomKey, room);
    }
    return room;
  },
  async saveRoom(room) {
    memoryRooms().set(room.roomKey, room);
  },
  async roomByToken(token) {
    for (const room of memoryRooms().values()) {
      if (safeEqual(room.publicToken, token)) return room;
    }
    return null;
  },
};

// ---- PostgreSQL/Prisma (nuvem) ----

interface FollowRoomRow {
  userId: string;
  publicToken: string;
  enabled: boolean;
  requireCode: boolean;
  codeVersion: number;
  principalInstanceId: string | null;
  principalSeenAt: Date | null;
  state: unknown;
  stateVersion: number;
  stateUpdatedAt: Date | null;
}

function toRoom(row: FollowRoomRow): FollowRoomRecord {
  const state =
    row.state && typeof row.state === "object" && "kind" in row.state
      ? (row.state as FollowPublicState)
      : undefined;
  return {
    roomKey: row.userId,
    publicToken: row.publicToken,
    enabled: row.enabled,
    requireCode: row.requireCode,
    codeVersion: row.codeVersion,
    principalInstanceId: row.principalInstanceId ?? undefined,
    principalSeenAt: row.principalSeenAt?.getTime(),
    state,
    stateFingerprint: state ? followStateFingerprint(state) : undefined,
    stateVersion: row.stateVersion,
    stateUpdatedAt: row.stateUpdatedAt?.getTime(),
  };
}

async function prismaStore(): Promise<FollowStore> {
  const db: Db & Record<string, DbDelegate> = (await getDb()) as Db &
    Record<string, DbDelegate>;
  const createRoom = async (roomKey: string): Promise<FollowRoomRecord> => {
    // Token público único: colisão (raríssima) tenta outro token.
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        const room = emptyRoom(roomKey);
        const row = (await db.followRoom.create({
          data: {
            userId: roomKey,
            publicToken: room.publicToken,
            enabled: false,
            requireCode: false,
            codeVersion: 1,
            state: {},
            stateVersion: 0,
          },
        })) as FollowRoomRow;
        return toRoom(row);
      } catch (error) {
        const message = error instanceof Error ? error.message : "";
        if (!/unique/i.test(message) || attempt === 2) throw error;
        const existing = (await db.followRoom.findUnique({
          where: { userId: roomKey },
        })) as FollowRoomRow | null;
        if (existing) return toRoom(existing);
      }
    }
    throw new Error("Não foi possível criar a sala de acompanhamento.");
  };
  return {
    async getRoom(roomKey) {
      const row = (await db.followRoom.findUnique({
        where: { userId: roomKey },
      })) as FollowRoomRow | null;
      return row ? toRoom(row) : createRoom(roomKey);
    },
    async saveRoom(room) {
      const data = {
        publicToken: room.publicToken,
        enabled: room.enabled,
        requireCode: room.requireCode,
        codeVersion: room.codeVersion,
        principalInstanceId: room.principalInstanceId ?? null,
        principalSeenAt: room.principalSeenAt
          ? new Date(room.principalSeenAt)
          : null,
        state: room.state ?? {},
        stateVersion: room.stateVersion,
        stateUpdatedAt: room.stateUpdatedAt
          ? new Date(room.stateUpdatedAt)
          : null,
      };
      await db.followRoom.upsert({
        where: { userId: room.roomKey },
        create: { userId: room.roomKey, ...data },
        update: data,
      });
    },
    async roomByToken(token) {
      const row = (await db.followRoom.findUnique({
        where: { publicToken: token },
      })) as FollowRoomRow | null;
      return row ? toRoom(row) : null;
    },
  };
}

/** Só para testes: zera memória (salas, leitores e cache de corpo). */
export function resetFollowMemoryForTests(): void {
  globalForFollow.__louvorproFollowMemory = undefined;
  globalForFollow.__louvorproFollowReaders = undefined;
  globalForFollow.__louvorproFollowBodyCache = undefined;
}

export async function followStore(): Promise<FollowStore> {
  return followMode() === "nuvem" ? prismaStore() : memoryStore;
}

// ------------------------------------------------------- quem está chamando

export type FollowOperatorResolution =
  | { ok: true; mode: FollowMode; roomKey: string }
  | { ok: false; status: number; error: string; needsLogin?: boolean };

/**
 * Resolve o operador da requisição (mesmo desenho do remoto):
 * nuvem = sessão da conta; local = posse por cookie httpOnly
 * reivindicada ao ligar (`claim: true`), expirável e liberada ao
 * desligar. Outro navegador sem a posse não publica nem desliga.
 */
export async function resolveFollowOperator(input: {
  claim?: boolean;
  now?: number;
  secure?: boolean;
}): Promise<FollowOperatorResolution> {
  const now = input.now ?? Date.now();
  if (followMode() === "indisponivel") {
    return { ok: false, status: 503, error: FOLLOW_UNAVAILABLE_ERROR };
  }
  if (followMode() === "nuvem") {
    const user = await currentUser();
    if (!user) {
      return {
        ok: false,
        status: 401,
        needsLogin: true,
        error:
          "Faça login na conta da igreja para usar a letra no celular na nuvem.",
      };
    }
    return { ok: true, mode: "nuvem", roomKey: user.id };
  }

  const room = await memoryStore.getRoom(FOLLOW_LOCAL_ROOM_KEY);
  const jar = await cookies();
  const presented = jar.get(FOLLOW_OPERATOR_COOKIE)?.value;
  const presentedHash = presented ? hashValue(presented) : undefined;
  const claimValid =
    room.operatorTokenHash !== undefined &&
    room.operatorClaimedAt !== undefined &&
    now - room.operatorClaimedAt <= OPERATOR_CLAIM_TTL_MS;

  if (
    claimValid &&
    presentedHash &&
    safeEqual(presentedHash, room.operatorTokenHash!)
  ) {
    return { ok: true, mode: "local", roomKey: FOLLOW_LOCAL_ROOM_KEY };
  }
  if (!input.claim) {
    return {
      ok: false,
      status: claimValid ? 409 : 401,
      error: claimValid
        ? "Outro navegador é o operador da letra no celular neste servidor local. Desligue lá ou aguarde a posse expirar."
        : "Ligue a letra no celular neste operador para assumir o posto principal.",
    };
  }
  if (claimValid) {
    return {
      ok: false,
      status: 409,
      error:
        "Outro navegador é o operador da letra no celular neste servidor local. Desligue lá ou reinicie o servidor local.",
    };
  }
  const token = randomBytes(32).toString("base64url");
  await memoryStore.saveRoom({
    ...room,
    operatorTokenHash: hashValue(token),
    operatorClaimedAt: now,
  });
  jar.set(FOLLOW_OPERATOR_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: input.secure === true,
    path: "/api/acompanhar",
    maxAge: Math.floor(OPERATOR_CLAIM_TTL_MS / 1000),
  });
  return { ok: true, mode: "local", roomKey: FOLLOW_LOCAL_ROOM_KEY };
}

// ------------------------------------------------------------ publicação

export interface FollowPublishResult {
  principal: boolean;
  room: FollowRoomRecord;
}

/**
 * Heartbeat do operador principal: publica o estado público e a
 * exigência de código. Só o principal publica (outra aba acompanha
 * sem sobrescrever); alternar a exigência de código gira a versão
 * e revoga as sessões públicas anteriores.
 */
export async function publishFollowState(input: {
  roomKey: string;
  instanceId: string;
  forcePrincipal: boolean;
  requireCode: boolean;
  state: FollowPublicState;
  now: number;
}): Promise<FollowPublishResult> {
  const store = await followStore();
  const room = await store.getRoom(input.roomKey);
  const principal = canBecomePrincipal({
    currentPrincipalId: room.principalInstanceId,
    principalSeenAt: room.principalSeenAt,
    candidateId: input.instanceId,
    now: input.now,
    force: input.forcePrincipal,
  });
  if (!principal) return { principal: false, room };

  const fingerprint = followStateFingerprint(input.state);
  const changed = fingerprint !== room.stateFingerprint;
  const next: FollowRoomRecord = {
    ...room,
    enabled: true,
    requireCode: input.requireCode,
    codeVersion:
      input.requireCode !== room.requireCode
        ? room.codeVersion + 1
        : room.codeVersion,
    principalInstanceId: input.instanceId,
    principalSeenAt: input.now,
    state: input.state,
    stateFingerprint: fingerprint,
    stateVersion: changed ? room.stateVersion + 1 : room.stateVersion,
    stateUpdatedAt: input.now,
  };
  await store.saveRoom(next);
  return { principal: true, room: next };
}

/**
 * Desligar corta na hora: leitura pública bloqueada, sessões
 * revogadas (versão gira), estado limpo e posto liberado.
 */
export async function disableFollow(roomKey: string): Promise<FollowRoomRecord> {
  const store = await followStore();
  const room = await store.getRoom(roomKey);
  const next: FollowRoomRecord = {
    ...room,
    enabled: false,
    codeVersion: room.codeVersion + 1,
    principalInstanceId: undefined,
    principalSeenAt: undefined,
    state: undefined,
    stateFingerprint: undefined,
    stateVersion: room.stateVersion + 1,
    stateUpdatedAt: undefined,
    operatorTokenHash: undefined,
    operatorClaimedAt: undefined,
  };
  await store.saveRoom(next);
  clearFollowBodyCache(roomKey);
  if (followMode() === "local") {
    try {
      const jar = await cookies();
      jar.delete({ name: FOLLOW_OPERATOR_COOKIE, path: "/api/acompanhar" });
    } catch {
      // Fora de uma requisição (testes): a posse já caiu no registro.
    }
  }
  return next;
}

/** Girar o código (revoga sessões) ou o endereço público da sala. */
export async function rotateFollow(
  roomKey: string,
  action: "novo-codigo" | "novo-endereco",
): Promise<FollowRoomRecord> {
  const store = await followStore();
  const room = await store.getRoom(roomKey);
  const next: FollowRoomRecord =
    action === "novo-codigo"
      ? { ...room, codeVersion: room.codeVersion + 1 }
      : {
          ...room,
          publicToken: publicTokenFromBytes(randomBytes(16)),
          codeVersion: room.codeVersion + 1,
        };
  await store.saveRoom(next);
  clearFollowBodyCache(roomKey);
  return next;
}

// ------------------------------------------------------------ leitura pública

/** Sala da leitura pública: local = sala única; nuvem = token do QR. */
export async function resolveFollowRoomForRead(
  sala: string | null | undefined,
): Promise<FollowRoomRecord | null> {
  if (followMode() === "indisponivel") return null;
  if (followMode() === "local") {
    return memoryStore.getRoom(FOLLOW_LOCAL_ROOM_KEY);
  }
  if (!isValidPublicToken(sala)) return null;
  const store = await followStore();
  return store.roomByToken(sala);
}

export function followReadStatus(input: {
  room: FollowRoomRecord;
  presentedSession: string | undefined;
  now: number;
}): FollowReadStatus {
  return evaluateFollowRead({
    enabled: input.room.enabled,
    requireCode: input.room.requireCode,
    codeSessionValid: isFollowSessionValid({
      roomKey: input.room.roomKey,
      codeVersion: input.room.codeVersion,
      presented: input.presentedSession,
    }),
    operatorOnline: isFollowOperatorOnline(input.room.stateUpdatedAt, input.now),
    hasState: input.room.state !== undefined,
  });
}

// Leitores: contagem efêmera em memória por sala (neste processo).
// Na nuvem com várias instâncias, o teto vale por instância —
// limite declarado; a sala continua protegida em cada uma.
function readerRegistry(roomKey: string): FollowReaderRegistry {
  globalForFollow.__louvorproFollowReaders ??= new Map();
  let registry = globalForFollow.__louvorproFollowReaders.get(roomKey);
  if (!registry) {
    registry = createReaderRegistry();
    globalForFollow.__louvorproFollowReaders.set(roomKey, registry);
  }
  return registry;
}

export function registerFollowReader(
  roomKey: string,
  readerId: string,
  now: number,
): { ok: boolean; activeReaders: number } {
  return registerReader(readerRegistry(roomKey), readerId, now);
}

export function followActiveReaders(roomKey: string, now: number): number {
  return activeReaders(readerRegistry(roomKey), now);
}

/** Rate limit em memória (leitura por leitor; código tem o distribuído). */
export function followRateLimited(
  key: string,
  limit: { max: number; windowMs: number },
  now: number = Date.now(),
): boolean {
  return remoteRateLimited(key, limit, now).limited;
}

// Corpo serializado uma vez por versão: dezenas de celulares leem a
// mesma string; só a troca de frase serializa de novo.
function bodyCache(): Map<string, { etag: string; body: string }> {
  globalForFollow.__louvorproFollowBodyCache ??= new Map();
  return globalForFollow.__louvorproFollowBodyCache;
}

export function cachedFollowBody(
  roomKey: string,
  etag: string,
  build: () => string,
): string {
  const cache = bodyCache();
  const hit = cache.get(roomKey);
  if (hit && hit.etag === etag) return hit.body;
  const body = build();
  cache.set(roomKey, { etag, body });
  return body;
}

function clearFollowBodyCache(roomKey: string): void {
  bodyCache().delete(roomKey);
}

// ------------------------------------------------------------- endereço

/**
 * Base pública sugerida pelo servidor: `APP_URL` válida vence
 * (mesma regra anti-Host-forjado dos links de e-mail); sem ela,
 * devolve null e o painel usa a origem onde o operador está aberto
 * (endereço da rede local no servidor da igreja).
 */
export function suggestedFollowBaseUrl(request: Request): string | null {
  // APP_URL é configuração do próprio operador (ambiente do
  // servidor): vale inclusive http na rede local da igreja, que a
  // regra dos links de e-mail rejeita. Sem APP_URL, a origem da
  // requisição só é sugerida se for local/rede da igreja (a mesma
  // regra anti-Host-forjado da casa); origem pública forjada não
  // vira endereço do QR.
  const configured = process.env.APP_URL?.trim();
  if (configured) {
    try {
      const url = new URL(configured);
      if (url.protocol === "https:" || url.protocol === "http:") {
        return url.origin;
      }
      return null;
    } catch {
      return null;
    }
  }
  let requestOrigin: string | null = null;
  try {
    requestOrigin = new URL(request.url).origin;
  } catch {
    requestOrigin = null;
  }
  return resolveEmailLinkBase({ appUrl: undefined, requestOrigin });
}

export async function setFollowSessionCookie(
  roomKey: string,
  codeVersion: number,
  secure: boolean,
): Promise<void> {
  const jar = await cookies();
  jar.set(FOLLOW_COOKIE, followSessionValue(roomKey, codeVersion), {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/api/acompanhar",
    // Teto do cookie; quem manda é a versão no servidor (revogável).
    maxAge: 12 * 3_600,
  });
}

export async function presentedFollowSession(): Promise<string | undefined> {
  const jar = await cookies();
  return jar.get(FOLLOW_COOKIE)?.value;
}
