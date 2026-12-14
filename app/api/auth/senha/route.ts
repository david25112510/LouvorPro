import { NextResponse } from "next/server";
import {
  clientIp,
  createSession,
  currentSession,
  findUserById,
  hashPassword,
  revokeSessions,
  verifyPassword,
} from "@/lib/server/auth";
import { checkRateLimit } from "@/lib/server/rate-limit";
import { recordAudit } from "@/lib/server/audit";
import { getDb } from "@/lib/server/db";
import {
  databaseErrorResponse, databaseUnavailable, jsonError, readJson } from "@/lib/server/http";
import { changePasswordSchema, firstZodError } from "@/lib/server/validation";

/**
 * Troca de senha logado: exige a senha atual, aplica a política
 * nova e encerra as sessões dos outros aparelhos (esta sessão é
 * renovada com token novo).
 */
export async function POST(request: Request) {
  try {
    const unavailable = databaseUnavailable();
    if (unavailable) return unavailable;
    const session = await currentSession();
    if (!session) return jsonError(401, "Faça login para trocar a senha.");
    const parsed = changePasswordSchema.safeParse(await readJson(request));
    if (!parsed.success) return jsonError(400, firstZodError(parsed.error));
    if ((await checkRateLimit(`trocar-senha:${clientIp(request)}:${session.user.id}`, "trocaSenha")).limited) {
      return jsonError(429, "Muitas tentativas. Aguarde alguns minutos e tente de novo.");
    }
    const user = await findUserById(session.user.id);
    if (!user || !(await verifyPassword(parsed.data.currentPassword, user.passwordHash))) {
      return jsonError(401, "A senha atual não confere.");
    }
    if (parsed.data.newPassword === parsed.data.currentPassword) {
      return jsonError(400, "A senha nova precisa ser diferente da atual.");
    }
    const db = await getDb();
    await db.user.updateMany({
      where: { id: user.id },
      data: {
        passwordHash: await hashPassword(parsed.data.newPassword),
        passwordChangedAt: new Date(),
        failedLoginCount: 0,
        lockedUntil: null,
      },
    });
    await revokeSessions(user.id);
    await createSession(user.id, request);
    await recordAudit({
      userId: user.id,
      action: "conta.senha-trocada",
      entity: "User",
      entityId: user.id,
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return databaseErrorResponse(error);
  }
}
