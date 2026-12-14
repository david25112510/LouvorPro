import { NextResponse } from "next/server";
import {
  currentSession,
  destroySession,
  revokeSessions,
} from "@/lib/server/auth";
import { recordAudit } from "@/lib/server/audit";
import {
  databaseErrorResponse, databaseUnavailable, jsonError, readJson } from "@/lib/server/http";

/**
 * Sair de todos os aparelhos. Por padrão mantém este aparelho
 * logado (o uso comum depois de trocar a senha); com
 * `{"incluirEste": true}` encerra também esta sessão.
 */
export async function POST(request: Request) {
  try {
    const unavailable = databaseUnavailable();
    if (unavailable) return unavailable;
    const session = await currentSession();
    if (!session) return jsonError(401, "Faça login para encerrar sessões.");
    const body = (await readJson(request)) as { incluirEste?: unknown } | null;
    const incluirEste = body?.incluirEste === true;
    const revoked = await revokeSessions(
      session.user.id,
      incluirEste ? undefined : session.sessionId,
    );
    await recordAudit({
      userId: session.user.id,
      action: "conta.sessoes-revogadas",
      entity: "Session",
      metadata: { revogadas: revoked, incluiuEste: incluirEste },
    });
    if (incluirEste) await destroySession();
    return NextResponse.json({ ok: true, revoked });
  } catch (error) {
    return databaseErrorResponse(error);
  }
}
