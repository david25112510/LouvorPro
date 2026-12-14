import { NextResponse } from "next/server";
import { permissionsOf } from "@/lib/accounts";
import { recordAudit } from "@/lib/server/audit";
import { currentUser } from "@/lib/server/auth";
import { checkRateLimit } from "@/lib/server/rate-limit";
import {
  listChurchMembers,
  requireChurchPermission,
} from "@/lib/server/churches";
import { getDb } from "@/lib/server/db";
import {
  databaseErrorResponse, databaseUnavailable, jsonError, readJson } from "@/lib/server/http";
import { firstZodError, renameChurchSchema } from "@/lib/server/validation";

/** Detalhe da igreja e equipe (só para membros). */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const unavailable = databaseUnavailable();
    if (unavailable) return unavailable;
    const user = await currentUser();
    if (!user) return jsonError(401, "Faça login para ver a igreja.");
    const { id } = await params;
    const access = await requireChurchPermission(user, id, "igreja.ver");
    if (!access.ok) return jsonError(access.status, access.error);
    const db = await getDb();
    const church = (await db.church.findUnique({
      where: { id },
      select: { id: true, name: true, slug: true, createdAt: true },
    })) as { id: string; name: string; slug: string; createdAt: Date } | null;
    if (!church) return jsonError(404, "Igreja não encontrada.");
    return NextResponse.json({
      church: {
        ...church,
        createdAt: church.createdAt.toISOString(),
        role: access.role,
        permissions: permissionsOf(access.role),
      },
      members: await listChurchMembers(id, user.id),
    });
  } catch (error) {
    return databaseErrorResponse(error);
  }
}

/** Renomeia a igreja (administrador). */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const unavailable = databaseUnavailable();
    if (unavailable) return unavailable;
    const user = await currentUser();
    if (!user) return jsonError(401, "Faça login para editar a igreja.");
    if ((await checkRateLimit(`escrita:${user.id}`, "escrita")).limited) {
      return jsonError(429, "Muitas alterações em pouco tempo. Aguarde um instante e tente de novo.");
    }
    const { id } = await params;
    const access = await requireChurchPermission(user, id, "igreja.editar");
    if (!access.ok) return jsonError(access.status, access.error);
    const parsed = renameChurchSchema.safeParse(await readJson(request));
    if (!parsed.success) return jsonError(400, firstZodError(parsed.error));
    const db = await getDb();
    await db.church.updateMany({
      where: { id },
      data: { name: parsed.data.name },
    });
    await recordAudit({
      userId: user.id,
      churchId: id,
      action: "igreja.renomear",
      entity: "Church",
      entityId: id,
      metadata: { nome: parsed.data.name },
    });
    return NextResponse.json({ ok: true, name: parsed.data.name });
  } catch (error) {
    return databaseErrorResponse(error);
  }
}
