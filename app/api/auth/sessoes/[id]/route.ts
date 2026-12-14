import { NextResponse } from "next/server";
import { currentSession, destroySession } from "@/lib/server/auth";
import { recordAudit } from "@/lib/server/audit";
import { getDb } from "@/lib/server/db";
import {
  databaseErrorResponse, databaseUnavailable, jsonError } from "@/lib/server/http";

/**
 * Revoga uma sessão da própria conta (aparelho perdido, por
 * exemplo). O filtro repete o dono: sessão de outra conta é
 * "não encontrada", nunca revogável daqui.
 */
export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const unavailable = databaseUnavailable();
    if (unavailable) return unavailable;
    const session = await currentSession();
    if (!session) return jsonError(401, "Faça login para revogar sessões.");
    const { id } = await params;
    const db = await getDb();
    const removed = (await db.session.deleteMany({
      where: { id, userId: session.user.id },
    })) as { count: number };
    if (!removed || removed.count !== 1) {
      return jsonError(404, "Sessão não encontrada.");
    }
    await recordAudit({
      userId: session.user.id,
      action: "conta.sessao-revogada",
      entity: "Session",
      entityId: id,
    });
    if (id === session.sessionId) await destroySession();
    return NextResponse.json({ ok: true, current: id === session.sessionId });
  } catch (error) {
    return databaseErrorResponse(error);
  }
}
