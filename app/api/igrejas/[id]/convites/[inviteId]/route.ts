import { NextResponse } from "next/server";
import { currentUser } from "@/lib/server/auth";
import { checkRateLimit } from "@/lib/server/rate-limit";
import {
  requireChurchPermission,
  revokeInvite,
} from "@/lib/server/churches";
import {
  databaseErrorResponse, databaseUnavailable, jsonError } from "@/lib/server/http";

/** Revoga um convite ainda ativo (administrador). */
export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string; inviteId: string }> },
) {
  try {
    const unavailable = databaseUnavailable();
    if (unavailable) return unavailable;
    const user = await currentUser();
    if (!user) return jsonError(401, "Faça login para revogar convites.");
    if ((await checkRateLimit(`escrita:${user.id}`, "escrita")).limited) {
      return jsonError(429, "Muitas alterações em pouco tempo. Aguarde um instante e tente de novo.");
    }
    const { id, inviteId } = await params;
    const access = await requireChurchPermission(user, id, "equipe.convidar");
    if (!access.ok) return jsonError(access.status, access.error);
    const result = await revokeInvite({ churchId: id, actor: user, inviteId });
    if (!result.ok) return jsonError(result.status, result.error);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return databaseErrorResponse(error);
  }
}
