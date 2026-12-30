import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import {
  deviceLabelFromUserAgent,
  evaluateToken,
  lockoutMinutes,
  tokenExpiry,
  type AccountTokenPurpose,
} from "../accounts";
import {
  clientIpFromHeaders,
  isSessionIdleExpired,
  memoryRateLimit,
} from "../security";
import { getDb } from "./db";

/**
 * Autenticação por e-mail e senha (Fase 3; conta completa na
 * Fase 16, decisão D25). Senha com bcrypt (12 rounds); sessão com
 * token aleatório de 32 bytes em cookie httpOnly, guardado no
 * banco só como SHA-256 com segredo. Tokens de confirmação,
 * recuperação e troca de e-mail seguem o mesmo padrão: uso
 * único, expiração curta e só o hash no banco. Sessões são
 * listáveis e revogáveis por aparelho, morrem por inatividade
 * longa (Fase 17) e o login tem bloqueio progressivo além do
 * rate limit distribuído (lib/server/rate-limit.ts).
 */

export const SESSION_COOKIE = "louvorpro_session";
const SESSION_DAYS = 30;

export interface AuthUser {
  id: string;
  name: string | null;
  email: string;
  /** Fase 16: e-mail confirmado (contas antigas nascem confirmadas). */
  emailVerified: boolean;
  /** Fase 16: novo e-mail aguardando confirmação, se houver. */
  pendingEmail: string | null;
  /** Fase 17: aceite da política de privacidade registrado. */
  privacyAcceptedAt: string | null;
  privacyVersion: string | null;
  /** Fase 17: exclusão agendada (prazo de graça), se houver. */
  deletionScheduledFor: string | null;
  /** Saneamento P1-6: segundo fator TOTP ativado. */
  mfaEnabled: boolean;
}

interface UserRow extends AuthUser {
  passwordHash: string;
  mfaSecretEnc?: string | null;
  mfaEnabledAt?: Date | null;
  mfaRecoveryHashes?: unknown;
  mfaLastUsedStep?: number | null;
  emailVerifiedAt: Date | null;
  failedLoginCount: number;
  lockedUntil: Date | null;
  deletionRequestedAt: Date | null;
  /** Datas cruas do banco (AuthUser expõe ISO). */
  privacyAcceptedAtRaw: Date | null;
  deletionScheduledForRaw: Date | null;
}

function toAuthUser(row: {
  id: string;
  name: string | null;
  email: string;
  emailVerifiedAt?: Date | null;
  pendingEmail?: string | null;
  privacyAcceptedAt?: Date | null;
  privacyVersion?: string | null;
  deletionScheduledFor?: Date | null;
  mfaEnabledAt?: Date | null;
}): AuthUser {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    emailVerified: Boolean(row.emailVerifiedAt),
    pendingEmail: row.pendingEmail ?? null,
    privacyAcceptedAt: row.privacyAcceptedAt?.toISOString() ?? null,
    privacyVersion: row.privacyVersion ?? null,
    deletionScheduledFor: row.deletionScheduledFor?.toISOString() ?? null,
    mfaEnabled: Boolean(row.mfaEnabledAt),
  };
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 12);
}

export async function verifyPassword(
  password: string,
  hash: string,
): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

function sessionSecret(): string {
  const secret = process.env.SESSION_SECRET ?? "";
  if (secret.length < 32) {
    throw new Error(
      "SESSION_SECRET ausente ou curta demais (mínimo 32 caracteres). Veja .env.example.",
    );
  }
  return secret;
}

/** Hash de qualquer segredo guardado (sessão, token de conta, convite). */
export function hashSecretValue(value: string): string {
  return createHash("sha256")
    .update(`${sessionSecret()}:${value}`)
    .digest("hex");
}

function sessionCookieOptions(expiresAt: Date) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    // Secure sob HTTPS em produção; em desenvolvimento local
    // (http://localhost) o cookie precisa viajar sem TLS.
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  };
}

export async function createSession(
  userId: string,
  request?: Request,
  loginProof?: { where: Record<string, unknown>; data: Record<string, unknown> },
): Promise<boolean> {
  const db = await getDb();
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  const session = {
    data: {
      userId,
      tokenHash: hashSecretValue(token),
      expiresAt,
      deviceLabel: deviceLabelFromUserAgent(
        request?.headers.get("user-agent"),
      ),
      lastSeenAt: new Date(),
    },
  };
  if (loginProof) {
    // Consumir MFA, zerar tentativas e criar sessão é uma única transação.
    // Sem prova atual (senha alterada, novo MFA, bloqueio, replay), nenhuma
    // sessão é criada ou cookie enviado.
    const created = await db.$transaction(async (tx) => {
      const changed = (await tx.user.updateMany({
        where: {
          id: userId,
          AND: [loginProof.where, { OR: [{ lockedUntil: null }, { lockedUntil: { lte: new Date() } }] }],
        },
        data: { ...loginProof.data, failedLoginCount: 0, lockedUntil: null },
      })) as { count: number };
      if (changed.count !== 1) return false;
      await tx.session.create(session);
      return true;
    });
    if (!created) return false;
  } else {
    await db.session.create(session);
  }
  // Limpeza oportunista das sessões vencidas desta conta (Fase 15):
  // a tabela não cresce sem fim e nenhum acesso vigente é cortado.
  await db.session
    .deleteMany({ where: { userId, expiresAt: { lt: new Date() } } })
    .catch(() => undefined);
  // Retenção definida (Fase 17): auditoria/tokens/convites velhos
  // da conta são limpos de forma oportunista, sem travar o login.
  // Import dinâmico: lib/server/privacy.ts depende de igrejas,
  // que depende daqui — sem ciclo em tempo de carga.
  void import("./privacy")
    .then((privacy) => privacy.purgeExpiredRetention(userId))
    .catch(() => undefined);
  const store = await cookies();
  store.set(SESSION_COOKIE, token, sessionCookieOptions(expiresAt));
  return true;
}

export async function destroySession(): Promise<void> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) {
    try {
      const db = await getDb();
      await db.session.deleteMany({ where: { tokenHash: hashSecretValue(token) } });
    } catch {
      // Banco fora do ar não pode impedir o logout no navegador.
    }
  }
  store.delete(SESSION_COOKIE);
}

export interface CurrentSession {
  user: AuthUser;
  sessionId: string;
}

/**
 * Sessão atual (usuário + id da sessão), ou null. Nunca lança
 * para cookie inválido. Atualiza o "último uso" no máximo uma
 * vez por hora, para a lista de aparelhos ser útil sem virar
 * uma escrita a cada requisição.
 */
export async function currentSession(): Promise<CurrentSession | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token || !process.env.DATABASE_URL) return null;
  try {
    const db = await getDb();
    const session = (await db.session.findUnique({
      where: { tokenHash: hashSecretValue(token) },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            emailVerifiedAt: true,
            pendingEmail: true,
            privacyAcceptedAt: true,
            privacyVersion: true,
            deletionRequestedAt: true,
            deletionScheduledFor: true,
            mfaEnabledAt: true,
          },
        },
      },
    })) as {
      id: string;
      expiresAt: Date;
      createdAt: Date;
      lastSeenAt: Date | null;
      user: Parameters<typeof toAuthUser>[0] & {
        deletionRequestedAt?: Date | null;
      };
    } | null;
    if (!session || session.expiresAt.getTime() < Date.now()) return null;
    // Inatividade longa encerra a sessão (Fase 17), mesmo dentro
    // da validade de 30 dias.
    if (
      isSessionIdleExpired({
        createdAt: session.createdAt,
        lastSeenAt: session.lastSeenAt,
      })
    ) {
      await db.session
        .deleteMany({ where: { id: session.id } })
        .catch(() => undefined);
      return null;
    }
    // Exclusão com prazo de graça vencido: purga preguiçosa.
    const { purgeIfDeletionDue } = await import("./privacy");
    if (
      await purgeIfDeletionDue({
        id: session.user.id,
        deletionRequestedAt: session.user.deletionRequestedAt,
        deletionScheduledFor: session.user.deletionScheduledFor,
      })
    ) {
      return null;
    }
    const lastSeen = session.lastSeenAt?.getTime() ?? 0;
    if (Date.now() - lastSeen > 60 * 60 * 1000) {
      await db.session
        .updateMany({
          where: { id: session.id },
          data: { lastSeenAt: new Date() },
        })
        .catch(() => undefined);
    }
    return { user: toAuthUser(session.user), sessionId: session.id };
  } catch {
    return null;
  }
}

/** Usuário da sessão atual, ou null. */
export async function currentUser(): Promise<AuthUser | null> {
  return (await currentSession())?.user ?? null;
}

export async function findUserByEmail(email: string): Promise<UserRow | null> {
  const db = await getDb();
  const row = (await db.user.findUnique({
    where: { email: email.toLowerCase() },
  })) as (Omit<
    UserRow,
    "emailVerified" | "privacyAcceptedAt" | "deletionScheduledFor"
  > & {
    emailVerifiedAt: Date | null;
    privacyAcceptedAt: Date | null;
    deletionScheduledFor: Date | null;
  }) | null;
  if (!row) return null;
  return {
    ...row,
    privacyAcceptedAtRaw: row.privacyAcceptedAt,
    deletionScheduledForRaw: row.deletionScheduledFor,
    ...toAuthUser(row),
  };
}

export async function findUserById(userId: string): Promise<UserRow | null> {
  const db = await getDb();
  const row = (await db.user.findUnique({
    where: { id: userId },
  })) as (Omit<
    UserRow,
    "emailVerified" | "privacyAcceptedAt" | "deletionScheduledFor"
  > & {
    emailVerifiedAt: Date | null;
    privacyAcceptedAt: Date | null;
    deletionScheduledFor: Date | null;
  }) | null;
  if (!row) return null;
  return {
    ...row,
    privacyAcceptedAtRaw: row.privacyAcceptedAt,
    deletionScheduledForRaw: row.deletionScheduledFor,
    ...toAuthUser(row),
  };
}

/** Comparação em tempo constante para não vazar existência de conta no login. */
export function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
}

// ---------------------------------------------------------- rate limiting
// Fase 17: o limite distribuído vive em lib/server/rate-limit.ts
// (PostgreSQL entre instâncias, reserva em memória sem banco).
// `rateLimited` fica como compatibilidade síncrona sobre a mesma
// reserva em memória; rotas novas usam checkRateLimit.

export function rateLimited(key: string, max = 10, windowMs = 15 * 60 * 1000): boolean {
  return memoryRateLimit(key, { max, windowMs }).limited;
}

/**
 * IP do cliente para a chave do rate limit, validado como IP
 * (lib/security.ts). Fora de proxy confiável o x-forwarded-for
 * pode ser forjado — os limites por e-mail/conta não dependem
 * dele e continuam valendo.
 */
export function clientIp(request: Request): string {
  return clientIpFromHeaders({
    forwardedFor: request.headers.get("x-forwarded-for"),
    realIp: request.headers.get("x-real-ip"),
  });
}

// ------------------------------------------------- bloqueio progressivo

/** Registra uma falha de login e aplica o bloqueio progressivo. */
export async function registerFailedLogin(user: UserRow): Promise<number> {
  const db = await getDb();
  return db.$transaction(async (tx) => {
    // A primeira escrita obtém o lock da linha até o commit. Todas as
    // tentativas concorrentes incrementam o contador real, não o snapshot.
    const changed = (await tx.user.updateMany({
      where: { id: user.id, passwordHash: user.passwordHash },
      data: { failedLoginCount: { increment: 1 } },
    })) as { count: number };
    if (changed.count !== 1) return 0;
    const row = (await tx.user.findUnique({
      where: { id: user.id },
      select: { failedLoginCount: true, lockedUntil: true },
    })) as { failedLoginCount: number; lockedUntil: Date | null };
    const minutes = lockoutMinutes(row.failedLoginCount);
    if (minutes > 0) {
      const deadline = new Date(Date.now() + minutes * 60 * 1000);
      await tx.user.updateMany({
        where: { id: user.id },
        data: { lockedUntil: row.lockedUntil && row.lockedUntil > deadline ? row.lockedUntil : deadline },
      });
    }
    return minutes;
  });
}

// ------------------------------------------------------- tokens de conta

/**
 * Cria um token de uso único e devolve o valor puro (para o link
 * do e-mail). Tokens anteriores ainda válidos do mesmo tipo são
 * invalidados: só o link mais recente funciona.
 */
export async function createAccountToken(
  userId: string,
  purpose: AccountTokenPurpose,
  email?: string | null,
): Promise<string> {
  const db = await getDb();
  await db.accountToken.updateMany({
    where: { userId, purpose, usedAt: null },
    data: { usedAt: new Date() },
  });
  const token = randomBytes(32).toString("base64url");
  await db.accountToken.create({
    data: {
      userId,
      purpose,
      tokenHash: hashSecretValue(token),
      email: email ?? null,
      expiresAt: tokenExpiry(purpose),
    },
  });
  // Limpeza oportunista de tokens vencidos/usados antigos da conta.
  await db.accountToken
    .deleteMany({
      where: {
        userId,
        expiresAt: { lt: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) },
      },
    })
    .catch(() => undefined);
  return token;
}

export interface ConsumedToken {
  userId: string;
  purpose: AccountTokenPurpose;
  email: string | null;
}

/**
 * Consome um token: válido uma única vez, dentro da validade e
 * do tipo esperado. Qualquer outro caso devolve null — a
 * resposta ao usuário não distingue usado/expirado/inexistente.
 */
export async function consumeAccountToken(
  token: string,
  purposes: readonly AccountTokenPurpose[],
): Promise<ConsumedToken | null> {
  const db = await getDb();
  const row = (await db.accountToken.findUnique({
    where: { tokenHash: hashSecretValue(token) },
  })) as {
    id: string;
    userId: string;
    purpose: string;
    email: string | null;
    expiresAt: Date;
    usedAt: Date | null;
  } | null;
  if (!row) return null;
  if (!(purposes as readonly string[]).includes(row.purpose)) return null;
  if (evaluateToken(row).status !== "valido") return null;
  // Marca como usado só se ainda estiver livre (corrida entre
  // dois cliques no mesmo link: um ganha, o outro recebe null).
  const marked = (await db.accountToken.updateMany({
    where: { id: row.id, usedAt: null },
    data: { usedAt: new Date() },
  })) as { count: number };
  if (!marked || marked.count !== 1) return null;
  return {
    userId: row.userId,
    purpose: row.purpose as AccountTokenPurpose,
    email: row.email,
  };
}

/** Revoga sessões da conta (todas, ou todas menos a atual). */
export async function revokeSessions(
  userId: string,
  keepSessionId?: string,
): Promise<number> {
  const db = await getDb();
  const result = (await db.session.deleteMany({
    where: {
      userId,
      ...(keepSessionId ? { id: { not: keepSessionId } } : {}),
    },
  })) as { count: number };
  return result?.count ?? 0;
}
