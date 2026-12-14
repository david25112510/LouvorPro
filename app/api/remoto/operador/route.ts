import { NextResponse } from "next/server";
import { databaseErrorResponse, jsonError, readJson } from "@/lib/server/http";
import {
  isHttpsRequest,
  isSameOrigin,
  operatorHeartbeat,
  releaseOperator,
  remoteStore,
  resolveOperator,
} from "@/lib/server/remote";
import {
  firstZodError,
  remoteOperatorHeartbeatSchema,
} from "@/lib/server/validation";

/**
 * Heartbeat do operador principal (polling curto): confirma os
 * comandos aplicados, publica o estado refletido para os remotos e
 * recebe a fila de comandos + dispositivos + auditoria. Só o
 * principal recebe comandos — outra aba da mesma conta acompanha,
 * mas não aplica nada em dobro. O operador local sempre manda mais:
 * revogar, desligar e os comandos locais valem na hora.
 */
export async function POST(request: Request) {
  try {
    if (!isSameOrigin(request)) return jsonError(403, "Origem não permitida.");
    const operator = await resolveOperator({ claim: true, secure: isHttpsRequest(request) });
    if (!operator.ok) return jsonError(operator.status, operator.error);
    const parsed = remoteOperatorHeartbeatSchema.safeParse(
      await readJson(request),
    );
    if (!parsed.success) return jsonError(400, firstZodError(parsed.error));
    const now = Date.now();
    const result = await operatorHeartbeat({
      roomKey: operator.roomKey,
      instanceId: parsed.data.instanceId,
      forcePrincipal: parsed.data.forcePrincipal,
      state: parsed.data.state,
      applied: parsed.data.applied,
      now,
    });
    return NextResponse.json({
      principal: result.principal,
      mode: operator.mode,
      commands: result.commands.map((command) => ({
        id: command.id,
        deviceId: command.deviceId,
        deviceName: command.deviceName,
        clientCommandId: command.clientCommandId,
        clientSeq: command.clientSeq,
        type: command.type,
        payload: command.payload ?? {},
        serverSeq: command.serverSeq,
        createdAt: command.createdAt,
        expiresAt: command.expiresAt,
      })),
      devices: result.devices,
      audit: result.audit,
      serverTime: now,
    });
  } catch (error) {
    return databaseErrorResponse(error);
  }
}

/**
 * Desligar o controle remoto: revoga todas as sessões, cancela o
 * código ativo e libera o posto de principal — corte imediato.
 */
export async function DELETE(request: Request) {
  try {
    if (!isSameOrigin(request)) return jsonError(403, "Origem não permitida.");
    const operator = await resolveOperator({});
    if (!operator.ok) return jsonError(operator.status, operator.error);
    const store = await remoteStore();
    await store.revokeAllDevices(operator.roomKey, Date.now());
    await store.cancelPairingCodes(operator.roomKey);
    await releaseOperator(operator.roomKey);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return databaseErrorResponse(error);
  }
}
