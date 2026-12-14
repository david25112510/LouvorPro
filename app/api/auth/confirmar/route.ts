import { NextResponse } from "next/server";
import { clientIp, consumeAccountToken, findUserByEmail } from "@/lib/server/auth";
import { checkRateLimit } from "@/lib/server/rate-limit";
import { recordAudit } from "@/lib/server/audit";
import { getDb } from "@/lib/server/db";
import {
  databaseErrorResponse, databaseUnavailable, jsonError, readJson } from "@/lib/server/http";
import { confirmTokenSchema, firstZodError } from "@/lib/server/validation";

/**
 * Confirma o e-mail (cadastro) ou a troca de e-mail pelo link
 * recebido: token de uso único com expiração. Na troca, o novo
 * endereço só vira login agora — e se outra conta pegou o
 * endereço no meio do caminho, nada muda e o erro é explicado.
 */
export async function POST(request: Request) {
  try {
    const unavailable = databaseUnavailable();
    if (unavailable) return unavailable;
    const parsed = confirmTokenSchema.safeParse(await readJson(request));
    if (!parsed.success) return jsonError(400, firstZodError(parsed.error));
    if (
      (await checkRateLimit(`confirmar:${clientIp(request)}`, "confirmacao"))
        .limited
    ) {
      return jsonError(429, "Muitas tentativas. Aguarde alguns minutos e tente de novo.");
    }
    const consumed = await consumeAccountToken(parsed.data.token, [
      "confirmar-email",
      "trocar-email",
    ]);
    if (!consumed) {
      return jsonError(
        400,
        "Este link não vale mais (já usado ou expirado). Entre na conta e peça um novo link de confirmação.",
      );
    }
    const db = await getDb();
    if (consumed.purpose === "trocar-email") {
      const newEmail = consumed.email?.toLowerCase();
      if (!newEmail) return jsonError(400, "Este link não vale mais. Peça um novo.");
      const owner = await findUserByEmail(newEmail);
      if (owner && owner.id !== consumed.userId) {
        return jsonError(
          409,
          "Este e-mail já pertence a outra conta, então a troca não foi feita. O login continua no e-mail anterior.",
        );
      }
      await db.user.updateMany({
        where: { id: consumed.userId, pendingEmail: newEmail },
        data: {
          email: newEmail,
          pendingEmail: null,
          emailVerifiedAt: new Date(),
        },
      });
      await recordAudit({
        userId: consumed.userId,
        action: "conta.email-trocado",
        entity: "User",
        entityId: consumed.userId,
      });
      return NextResponse.json({ ok: true, email: newEmail });
    }
    await db.user.updateMany({
      where: { id: consumed.userId },
      data: { emailVerifiedAt: new Date() },
    });
    await recordAudit({
      userId: consumed.userId,
      action: "conta.email-confirmado",
      entity: "User",
      entityId: consumed.userId,
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return databaseErrorResponse(error);
  }
}
