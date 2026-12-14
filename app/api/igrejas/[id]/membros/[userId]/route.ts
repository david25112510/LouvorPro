import { NextResponse } from "next/server";
import { currentUser } from "@/lib/server/auth";
import { checkRateLimit } from "@/lib/server/rate-limit";
import {
  changeMemberRole,
  membershipOf,
  removeMember,
  requireChurchPermission,
} from "@/lib/server/churches";
import {
  databaseErrorResponse, databaseUnavailable, jsonError, readJson } from "@/lib/server/http";
import { firstZodError, memberRoleSchema } from "@/lib/server/validation";

/** Muda o papel de um membro (administrador; última admin. protegida). */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string; userId: string }> },
) {
  try {
    const unavailable = databaseUnavailable();
    if (unavailable) return unavailable;
    const user = await currentUser();
    if (!user) return jsonError(401, "Faça login para gerenciar a equipe.");
    if ((await checkRateLimit(`escrita:${user.id}`, "escrita")).limited) {
      return jsonError(429, "Muitas alterações em pouco tempo. Aguarde um instante e tente de novo.");
    }
    const { id, userId } = await params;
    const access = await requireChurchPermission(user, id, "equipe.gerenciar");
    if (!access.ok) return jsonError(access.status, access.error);
    const parsed = memberRoleSchema.safeParse(await readJson(request));
    if (!parsed.success) return jsonError(400, firstZodError(parsed.error));
    const result = await changeMemberRole({
      churchId: id,
      actor: user,
      targetUserId: userId,
      role: parsed.data.role,
    });
    if (!result.ok) return jsonError(result.status, result.error);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return databaseErrorResponse(error);
  }
}

/**
 * Remove um membro (administrador) ou sai da igreja (a própria
 * pessoa). A única administração não pode ser removida nem sair
 * sem transferir antes.
 */
export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string; userId: string }> },
) {
  try {
    const unavailable = databaseUnavailable();
    if (unavailable) return unavailable;
    const user = await currentUser();
    if (!user) return jsonError(401, "Faça login para gerenciar a equipe.");
    if ((await checkRateLimit(`escrita:${user.id}`, "escrita")).limited) {
      return jsonError(429, "Muitas alterações em pouco tempo. Aguarde um instante e tente de novo.");
    }
    const { id, userId } = await params;
    if (userId === user.id) {
      const role = await membershipOf(user.id, id);
      if (!role) return jsonError(404, "Igreja não encontrada.");
    } else {
      const access = await requireChurchPermission(user, id, "equipe.gerenciar");
      if (!access.ok) return jsonError(access.status, access.error);
    }
    const result = await removeMember({
      churchId: id,
      actor: user,
      targetUserId: userId,
    });
    if (!result.ok) return jsonError(result.status, result.error);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return databaseErrorResponse(error);
  }
}
