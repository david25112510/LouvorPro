import { NextResponse } from "next/server";
import { databaseErrorResponse, jsonError, readJson } from "@/lib/server/http";
import {
  deriveFollowCode,
  disableFollow,
  followActiveReaders,
  followMode,
  publishFollowState,
  resolveFollowOperator,
  rotateFollow,
  suggestedFollowBaseUrl,
  type FollowRoomRecord,
} from "@/lib/server/follow-along";
import { isHttpsRequest, isSameOrigin } from "@/lib/server/remote";
import {
  firstZodError,
  followOperatorActionSchema,
  followOperatorHeartbeatSchema,
} from "@/lib/server/validation";

/**
 * Operador da letra no celular (D31): heartbeat curto publica o
 * estado público (lista branca validada) e recebe de volta modo,
 * endereço da sala, código vigente e quantos celulares leem.
 * Só o operador principal publica; outra aba acompanha.
 */

function operatorView(input: {
  request: Request;
  principal: boolean;
  room: FollowRoomRecord;
  now: number;
}) {
  const mode = followMode();
  return {
    principal: input.principal,
    mode,
    enabled: input.room.enabled,
    requireCode: input.room.requireCode,
    // Código só para o operador autenticado/possuidor — nunca público.
    code: input.room.requireCode
      ? deriveFollowCode(input.room.roomKey, input.room.codeVersion)
      : null,
    publicToken: mode === "nuvem" ? input.room.publicToken : null,
    baseUrl: suggestedFollowBaseUrl(input.request),
    readers: followActiveReaders(input.room.roomKey, input.now),
    version: input.room.stateVersion,
    serverTime: input.now,
  };
}

export async function POST(request: Request) {
  try {
    if (!isSameOrigin(request)) return jsonError(403, "Origem não permitida.");
    const operator = await resolveFollowOperator({
      claim: true,
      secure: isHttpsRequest(request),
    });
    if (!operator.ok) return jsonError(operator.status, operator.error);
    const parsed = followOperatorHeartbeatSchema.safeParse(
      await readJson(request),
    );
    if (!parsed.success) return jsonError(400, firstZodError(parsed.error));
    const now = Date.now();
    const result = await publishFollowState({
      roomKey: operator.roomKey,
      instanceId: parsed.data.instanceId,
      forcePrincipal: parsed.data.forcePrincipal,
      requireCode: parsed.data.requireCode,
      state: parsed.data.state,
      now,
    });
    return NextResponse.json(
      operatorView({ request, principal: result.principal, room: result.room, now }),
    );
  } catch (error) {
    return databaseErrorResponse(error);
  }
}

/** Girar código ou endereço público (revoga sessões/QR antigo). */
export async function PATCH(request: Request) {
  try {
    if (!isSameOrigin(request)) return jsonError(403, "Origem não permitida.");
    const operator = await resolveFollowOperator({
      secure: isHttpsRequest(request),
    });
    if (!operator.ok) return jsonError(operator.status, operator.error);
    const parsed = followOperatorActionSchema.safeParse(
      await readJson(request),
    );
    if (!parsed.success) return jsonError(400, firstZodError(parsed.error));
    const now = Date.now();
    const room = await rotateFollow(operator.roomKey, parsed.data.action);
    return NextResponse.json(
      operatorView({ request, principal: true, room, now }),
    );
  } catch (error) {
    return databaseErrorResponse(error);
  }
}

/** Desligar: corta a leitura pública e revoga sessões na hora. */
export async function DELETE(request: Request) {
  try {
    if (!isSameOrigin(request)) return jsonError(403, "Origem não permitida.");
    const operator = await resolveFollowOperator({});
    if (!operator.ok) return jsonError(operator.status, operator.error);
    await disableFollow(operator.roomKey);
    return NextResponse.json({ ok: true, enabled: false });
  } catch (error) {
    return databaseErrorResponse(error);
  }
}
