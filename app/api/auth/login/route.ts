import { NextResponse } from "next/server";
import { isLocked } from "@/lib/accounts";
import {
  clearFailedLogins,
  clientIp,
  createSession,
  findUserByEmail,
  registerFailedLogin,
  verifyPassword,
} from "@/lib/server/auth";
import { checkRateLimit } from "@/lib/server/rate-limit";
import { recordAudit } from "@/lib/server/audit";
import { purgeIfDeletionDue } from "@/lib/server/privacy";
import {
  consumeRecoveryCode,
  decryptMfaSecret,
  verifyTotp,
} from "@/lib/server/mfa";
import { getDb } from "@/lib/server/db";
import {
  databaseErrorResponse, databaseUnavailable, jsonError, readJson } from "@/lib/server/http";
import { firstZodError, loginSchema } from "@/lib/server/validation";

// Hash descartável para o tempo de resposta não revelar se o e-mail existe.
const DUMMY_HASH = "$2b$12$abcdefghijklmnopqrstuuVzvGVvGVvGVvGVvGVvGVvGVvGVvGVvG";

/**
 * Login (Fase 16): rate limit por IP+e-mail e por e-mail
 * (processo), bloqueio progressivo por conta no banco (vale
 * entre instâncias) e auditoria de sucesso/falha/bloqueio. A
 * senha antiga continua aceita como ela é — a política nova só
 * vale para senha nova. Mensagem de erro idêntica para e-mail
 * inexistente e senha errada.
 */
export async function POST(request: Request) {
  try {
    const unavailable = databaseUnavailable();
    if (unavailable) return unavailable;
    const parsed = loginSchema.safeParse(await readJson(request));
    if (!parsed.success) return jsonError(400, firstZodError(parsed.error));
    const { email, password, mfaCode } = parsed.data;
    if (
      (await checkRateLimit(`login:${clientIp(request)}:${email}`, "login")).limited ||
      (await checkRateLimit(`login-email:${email}`, "login")).limited
    ) {
      return jsonError(429, "Muitas tentativas. Aguarde alguns minutos e tente de novo.");
    }
    const user = await findUserByEmail(email);
    // Exclusão com prazo de graça vencido apaga antes de qualquer
    // outra resposta (purga preguiçosa, Fase 17).
    if (user && (await purgeIfDeletionDue(user))) {
      return jsonError(401, "E-mail ou senha inválidos.");
    }
    if (user && isLocked(user.lockedUntil)) {
      await recordAudit({
        userId: user.id,
        action: "conta.login-bloqueado",
        entity: "User",
        entityId: user.id,
      });
      return jsonError(
        429,
        "Muitas tentativas erradas nesta conta. Aguarde alguns minutos e tente de novo — ou recupere a senha pelo e-mail.",
      );
    }
    const ok = await verifyPassword(password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !ok) {
      if (user) {
        const minutes = await registerFailedLogin(user);
        await recordAudit({
          userId: user.id,
          action: minutes > 0 ? "conta.bloqueada" : "conta.login-falha",
          entity: "User",
          entityId: user.id,
          metadata: minutes > 0 ? { bloqueioMinutos: minutes } : undefined,
        });
      }
      return jsonError(401, "E-mail ou senha inválidos.");
    }
    // Saneamento P1-6: segundo fator, quando ativado na conta.
    if (user.mfaEnabledAt && user.mfaSecretEnc) {
      if (!mfaCode) {
        return NextResponse.json(
          {
            error:
              "Informe o código do aplicativo autenticador (ou um código de recuperação).",
            mfaRequired: true,
          },
          { status: 401 },
        );
      }
      const secret = decryptMfaSecret(user.mfaSecretEnc);
      const step = secret
        ? verifyTotp({
            secretBase32: secret,
            code: mfaCode,
            nowMs: Date.now(),
            lastUsedStep: user.mfaLastUsedStep ?? null,
          })
        : null;
      const db = await getDb();
      if (step !== null) {
        await db.user.updateMany({
          where: { id: user.id },
          data: { mfaLastUsedStep: step },
        });
      } else {
        const hashes = Array.isArray(user.mfaRecoveryHashes)
          ? (user.mfaRecoveryHashes as string[])
          : [];
        const remaining = consumeRecoveryCode(hashes, mfaCode);
        if (!remaining) {
          await registerFailedLogin(user);
          await recordAudit({
            userId: user.id,
            action: "conta.mfa-falha",
            entity: "User",
            entityId: user.id,
          });
          return NextResponse.json(
            { error: "Código de verificação inválido.", mfaRequired: true },
            { status: 401 },
          );
        }
        await db.user.updateMany({
          where: { id: user.id },
          data: { mfaRecoveryHashes: remaining },
        });
        await recordAudit({
          userId: user.id,
          action: "conta.mfa-recuperacao-usada",
          entity: "User",
          entityId: user.id,
          metadata: { restantes: remaining.length },
        });
      }
    }
    await clearFailedLogins(user.id);
    await createSession(user.id, request);
    await recordAudit({
      userId: user.id,
      action: "conta.login",
      entity: "User",
      entityId: user.id,
    });
    return NextResponse.json({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        emailVerified: user.emailVerified,
        pendingEmail: user.pendingEmail,
        privacyAcceptedAt: user.privacyAcceptedAt,
        privacyVersion: user.privacyVersion,
        deletionScheduledFor: user.deletionScheduledFor,
        mfaEnabled: Boolean(user.mfaEnabledAt),
      },
    });
  } catch (error) {
    return databaseErrorResponse(error);
  }
}
