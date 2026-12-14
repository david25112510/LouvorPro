import { NextResponse } from "next/server";
import { ACCOUNT_DELETION_GRACE_DAYS, deleteAccountSchema } from "@/lib/privacy";
import {
  clientIp,
  currentSession,
  findUserById,
  verifyPassword,
} from "@/lib/server/auth";
import {
  databaseErrorResponse,
  databaseUnavailable,
  jsonError,
  readJson,
} from "@/lib/server/http";
import { scheduleAccountDeletion } from "@/lib/server/privacy";
import { checkRateLimit } from "@/lib/server/rate-limit";
import { firstZodError } from "@/lib/server/validation";

/**
 * Pedido de exclusão da conta (LGPD art. 18, Fase 17): confirmação
 * forte (senha + digitar EXCLUIR) e prazo de graça de 30 dias
 * cancelável — nada é apagado na hora nem sem recuperação. Os
 * outros aparelhos são encerrados; este fica para cancelar.
 * Única administração de igreja com equipe precisa transferir a
 * administração antes (a igreja não fica trancada).
 */
export async function POST(request: Request) {
  try {
    const unavailable = databaseUnavailable();
    if (unavailable) return unavailable;
    const session = await currentSession();
    if (!session) return jsonError(401, "Faça login para excluir a conta.");
    const parsed = deleteAccountSchema.safeParse(await readJson(request));
    if (!parsed.success) return jsonError(400, firstZodError(parsed.error));
    if (
      (
        await checkRateLimit(
          `excluir-conta:${clientIp(request)}:${session.user.id}`,
          "exclusaoConta",
        )
      ).limited
    ) {
      return jsonError(429, "Muitas tentativas. Aguarde um pouco e tente de novo.");
    }
    const user = await findUserById(session.user.id);
    if (!user || !(await verifyPassword(parsed.data.password, user.passwordHash))) {
      return jsonError(401, "A senha não confere.");
    }
    const result = await scheduleAccountDeletion(user.id, session.sessionId);
    if (!result.ok) return jsonError(result.status, result.error);
    return NextResponse.json({
      ok: true,
      deletionScheduledFor: result.scheduledFor,
      graceDays: ACCOUNT_DELETION_GRACE_DAYS,
      message: `Exclusão agendada para daqui a ${ACCOUNT_DELETION_GRACE_DAYS} dias. Até lá, entrar na conta e cancelar desfaz o pedido — nada foi apagado ainda.`,
    });
  } catch (error) {
    return databaseErrorResponse(error);
  }
}
