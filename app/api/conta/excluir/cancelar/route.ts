import { NextResponse } from "next/server";
import { currentUser } from "@/lib/server/auth";
import {
  databaseErrorResponse,
  databaseUnavailable,
  jsonError,
} from "@/lib/server/http";
import { cancelAccountDeletion } from "@/lib/server/privacy";
import { checkRateLimit } from "@/lib/server/rate-limit";

/** Cancela a exclusão agendada durante o prazo de graça. */
export async function POST() {
  try {
    const unavailable = databaseUnavailable();
    if (unavailable) return unavailable;
    const user = await currentUser();
    if (!user) return jsonError(401, "Faça login para cancelar a exclusão.");
    if (
      (await checkRateLimit(`excluir-cancelar:${user.id}`, "exclusaoConta"))
        .limited
    ) {
      return jsonError(429, "Muitas tentativas. Aguarde um pouco e tente de novo.");
    }
    await cancelAccountDeletion(user.id);
    return NextResponse.json({
      ok: true,
      message: "Exclusão cancelada. Sua conta continua como estava.",
    });
  } catch (error) {
    return databaseErrorResponse(error);
  }
}
