import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { getDb } from "./db";

/**
 * Autenticação por e-mail e senha (Fase 3).
 * Senha com bcrypt (12 rounds, igual ao FinanceOps); sessão com token
 * aleatório de 32 bytes em cookie httpOnly, guardado no banco só como
 * SHA-256. Sem confirmação de e-mail nesta etapa (declarado no PR).
 */

export const SESSION_COOKIE = "louvorpro_session";
const SESSION_DAYS = 30;

export interface AuthUser {
  id: string;
  name: string | null;
  email: string;
}

interface UserRow extends AuthUser {
  passwordHash: string;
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

function hashToken(token: string): string {
  return createHash("sha256")
    .update(`${sessionSecret()}:${token}`)
    .digest("hex");
}

export async function createSession(userId: string): Promise<void> {
  const db = await getDb();
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  await db.session.create({
    data: { userId, tokenHash: hashToken(token), expiresAt },
  });
  // Limpeza oportunista das sessões vencidas desta conta (Fase 15):
  // a tabela não cresce sem fim e nenhum acesso vigente é cortado.
  await db.session
    .deleteMany({ where: { userId, expiresAt: { lt: new Date() } } })
    .catch(() => undefined);
  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });
}

export async function destroySession(): Promise<void> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) {
    try {
      const db = await getDb();
      await db.session.deleteMany({ where: { tokenHash: hashToken(token) } });
    } catch {
      // Banco fora do ar não pode impedir o logout no navegador.
    }
  }
  store.delete(SESSION_COOKIE);
}

/** Usuário da sessão atual, ou null. Nunca lança para cookie inválido. */
export async function currentUser(): Promise<AuthUser | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token || !process.env.DATABASE_URL) return null;
  try {
    const db = await getDb();
    const session = (await db.session.findUnique({
      where: { tokenHash: hashToken(token) },
      include: { user: { select: { id: true, name: true, email: true } } },
    })) as { expiresAt: Date; user: AuthUser } | null;
    if (!session || session.expiresAt.getTime() < Date.now()) return null;
    return session.user;
  } catch {
    return null;
  }
}

export async function findUserByEmail(email: string): Promise<UserRow | null> {
  const db = await getDb();
  return (await db.user.findUnique({
    where: { email: email.toLowerCase() },
  })) as UserRow | null;
}

/** Comparação em tempo constante para não vazar existência de conta no login. */
export function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
}

// Limite simples de tentativas por IP+e-mail (memória do processo).
const attempts = new Map<string, { count: number; resetAt: number }>();

export function rateLimited(key: string, max = 10, windowMs = 15 * 60 * 1000): boolean {
  const now = Date.now();
  const entry = attempts.get(key);
  if (!entry || entry.resetAt < now) {
    attempts.set(key, { count: 1, resetAt: now + windowMs });
    return false;
  }
  entry.count += 1;
  return entry.count > max;
}
