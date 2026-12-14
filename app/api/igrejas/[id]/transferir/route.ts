import { NextResponse } from "next/server";
import { currentUser } from "@/lib/server/auth";
import { checkRateLimit } from "@/lib/server/rate-limit";
import {
  requireChurchPermission,
  transferAdmin,
} from "@/lib/server/churches";
import {
  databaseErrorResponse, databaseUnavailable, jsonError, readJson } from "@/lib/server/http";
import { firstZodError, transferAdminSchema } from "@/lib/server/validation";

/**
 * Transfere a administração para outro membro; quem transfere
 * vira operador. Transação única: a igreja nunca fica sem
 * administração no meio do caminho.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const unavailable = databaseUnavailable();
    if (unavailable) return unavailable;
    const user = await currentUser();
    if (!user) return jsonError(401, "Faça login para transferir a administração.");
    if ((await checkRateLimit(`escrita:${user.id}`, "escrita")).limited) {
      return jsonError(429, "Muitas alterações em pouco tempo. Aguarde um instante e tente de novo.");
    }
    const { id } = await params;
    const access = await requireChurchPermission(user, id, "equipe.gerenciar");
    if (!access.ok) return jsonError(access.status, access.error);
    const parsed = transferAdminSchema.safeParse(await readJson(request));
    if (!parsed.success) return jsonError(400, firstZodError(parsed.error));
    const result = await transferAdmin({
      churchId: id,
      actor: user,
      targetUserId: parsed.data.userId,
    });
    if (!result.ok) return jsonError(result.status, result.error);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return databaseErrorResponse(error);
  }
}
