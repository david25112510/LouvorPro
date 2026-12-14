import { NextResponse } from "next/server";
import {
  clientIp,
  consumeAccountToken,
  hashPassword,
  revokeSessions,
} from "@/lib/server/auth";
import { checkRateLimit } from "@/lib/server/rate-limit";
import { recordAudit } from "@/lib/server/audit";
import { getDb } from "@/lib/server/db";
import {
  databaseErrorResponse, databaseUnavailable, jsonError, readJson } from "@/lib/server/http";
import { firstZodError, resetPasswordSchema } from "@/lib/server/validation";

/**
 * Redefine a senha pelo link de recuperação (uso único, 1h).
 * Ao redefinir, TODAS as sessões são encerradas e o bloqueio de
 * tentativas é zerado — quem tinha a senha antiga perde o acesso.
 */
export async function POST(request: Request) {
  try {
    const unavailable = databaseUnavailable();
    if (unavailable) return unavailable;
    const parsed = resetPasswordSchema.safeParse(await readJson(request));
    if (!parsed.success) return jsonError(400, firstZodError(parsed.error));
    if ((await checkRateLimit(`redefinir:${clientIp(request)}`, "redefinicao")).limited) {
      return jsonError(429, "Muitas tentativas. Aguarde alguns minutos e tente de novo.");
    }
    const consumed = await consumeAccountToken(parsed.data.token, [
      "recuperar-senha",
    ]);
    if (!consumed) {
      return jsonError(
        400,
        "Este link não vale mais (já usado ou expirado). Peça um novo link de recuperação.",
      );
    }
    const db = await getDb();
    await db.user.updateMany({
      where: { id: consumed.userId },
      data: {
        passwordHash: await hashPassword(parsed.data.password),
        passwordChangedAt: new Date(),
        failedLoginCount: 0,
        lockedUntil: null,
        // Quem abriu o link provou que lê o e-mail da conta.
        emailVerifiedAt: new Date(),
      },
    });
    await revokeSessions(consumed.userId);
    await recordAudit({
      userId: consumed.userId,
      action: "conta.senha-redefinida",
      entity: "User",
      entityId: consumed.userId,
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return databaseErrorResponse(error);
  }
}
