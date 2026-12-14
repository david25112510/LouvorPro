import { NextResponse } from "next/server";
import { appBaseUrl } from "@/lib/server/email";
import { clientIp, currentUser } from "@/lib/server/auth";
import { checkRateLimit } from "@/lib/server/rate-limit";
import {
  createInvite,
  listInvites,
  requireChurchPermission,
  verifiedEmailGate,
} from "@/lib/server/churches";
import {
  databaseErrorResponse, databaseUnavailable, jsonError, readJson } from "@/lib/server/http";
import { createInviteSchema, firstZodError } from "@/lib/server/validation";

/** Convites da igreja (administrador): metadados, nunca o código. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const unavailable = databaseUnavailable();
    if (unavailable) return unavailable;
    const user = await currentUser();
    if (!user) return jsonError(401, "Faça login para ver os convites.");
    const { id } = await params;
    const access = await requireChurchPermission(user, id, "equipe.convidar");
    if (!access.ok) return jsonError(access.status, access.error);
    return NextResponse.json({ invites: await listInvites(id) });
  } catch (error) {
    return databaseErrorResponse(error);
  }
}

/**
 * Cria convite com papel e expiração. O código/link aparece SÓ
 * nesta resposta (no banco fica o hash) para o administrador
 * compartilhar pelo canal que quiser.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const unavailable = databaseUnavailable();
    if (unavailable) return unavailable;
    const user = await currentUser();
    if (!user) return jsonError(401, "Faça login para convidar.");
    const gate = verifiedEmailGate(user);
    if (gate) return jsonError(403, gate);
    const { id } = await params;
    const access = await requireChurchPermission(user, id, "equipe.convidar");
    if (!access.ok) return jsonError(access.status, access.error);
    if ((await checkRateLimit(`convite:${clientIp(request)}:${user.id}`, "conviteCriar")).limited) {
      return jsonError(429, "Muitos convites criados. Aguarde um pouco.");
    }
    const parsed = createInviteSchema.safeParse(await readJson(request));
    if (!parsed.success) return jsonError(400, firstZodError(parsed.error));
    const { invite, code } = await createInvite({
      churchId: id,
      actor: user,
      role: parsed.data.role,
      email: parsed.data.email,
      expiresInDays: parsed.data.expiresInDays,
    });
    return NextResponse.json(
      {
        invite,
        code,
        link: `${appBaseUrl(request) ?? ""}/convite?codigo=${encodeURIComponent(code)}`,
      },
      { status: 201 },
    );
  } catch (error) {
    return databaseErrorResponse(error);
  }
}
