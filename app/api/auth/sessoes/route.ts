import { NextResponse } from "next/server";
import { currentSession } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";
import {
  databaseErrorResponse, databaseUnavailable, jsonError } from "@/lib/server/http";

/** Sessões ativas da conta, aparelho a aparelho (Fase 16). */
export async function GET() {
  try {
    const unavailable = databaseUnavailable();
    if (unavailable) return unavailable;
    const session = await currentSession();
    if (!session) return jsonError(401, "Faça login para ver as sessões.");
    const db = await getDb();
    const rows = (await db.session.findMany({
      where: { userId: session.user.id, expiresAt: { gt: new Date() } },
      orderBy: [{ lastSeenAt: "desc" }, { createdAt: "desc" }],
      select: {
        id: true,
        deviceLabel: true,
        createdAt: true,
        lastSeenAt: true,
        expiresAt: true,
      },
    })) as {
      id: string;
      deviceLabel: string | null;
      createdAt: Date;
      lastSeenAt: Date | null;
      expiresAt: Date;
    }[];
    return NextResponse.json({
      sessions: rows.map((row) => ({
        id: row.id,
        deviceLabel: row.deviceLabel ?? "Aparelho sem nome",
        createdAt: row.createdAt.toISOString(),
        lastSeenAt: row.lastSeenAt?.toISOString() ?? null,
        expiresAt: row.expiresAt.toISOString(),
        current: row.id === session.sessionId,
      })),
    });
  } catch (error) {
    return databaseErrorResponse(error);
  }
}
