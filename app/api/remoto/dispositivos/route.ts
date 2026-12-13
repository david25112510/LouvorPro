import { NextResponse } from "next/server";
import { REMOTE_LIMITS } from "@/lib/remote";
import { databaseErrorResponse, jsonError } from "@/lib/server/http";
import { remoteStore, resolveOperator } from "@/lib/server/remote";

/**
 * Dispositivos pareados/aguardando e auditoria recente de comandos
 * remotos (quem, quando, o quê), só para o operador principal.
 */
export async function GET() {
  try {
    const operator = await resolveOperator({});
    if (!operator.ok) return jsonError(operator.status, operator.error);
    const now = Date.now();
    const store = await remoteStore();
    await store.cleanup(now);
    const [devices, audit] = await Promise.all([
      store.listDevices(operator.roomKey, now),
      store.audit(operator.roomKey, REMOTE_LIMITS.auditMax),
    ]);
    return NextResponse.json({ devices, audit, serverTime: now });
  } catch (error) {
    return databaseErrorResponse(error);
  }
}
