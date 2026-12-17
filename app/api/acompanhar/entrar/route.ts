import { NextResponse } from "next/server";
import { databaseErrorResponse, jsonError, readJson } from "@/lib/server/http";
import {
  followMode,
  isFollowCodeCorrect,
  resolveFollowRoomForRead,
  setFollowSessionCookie,
} from "@/lib/server/follow-along";
import { checkRateLimit, RATE_LIMIT_ERROR } from "@/lib/server/rate-limit";
import { clientIp, isHttpsRequest, isSameOrigin } from "@/lib/server/remote";
import { firstZodError, followEnterSchema } from "@/lib/server/validation";

/**
 * Entrada do público com o código curto (D31): confere os 6 dígitos
 * com rate limit distribuído (por IP e por sala) e entrega a sessão
 * pública em cookie httpOnly revogável. Sem código correto, nada —
 * e a resposta não revela se a sala existe ou está ligada.
 */
export async function POST(request: Request) {
  try {
    if (!isSameOrigin(request)) return jsonError(403, "Origem não permitida.");
    if (followMode() === "indisponivel") {
      return jsonError(503, "Acompanhamento indisponível neste servidor.");
    }
    const parsed = followEnterSchema.safeParse(await readJson(request));
    if (!parsed.success) return jsonError(400, firstZodError(parsed.error));

    const room = await resolveFollowRoomForRead(parsed.data.sala ?? null);
    const roomKey = room?.roomKey ?? "sem-sala";
    const [byIp, byRoom] = await Promise.all([
      checkRateLimit(
        `acompanhar-codigo-ip:${clientIp(request)}`,
        "acompanharCodigoIp",
      ),
      checkRateLimit(
        `acompanhar-codigo-sala:${roomKey}`,
        "acompanharCodigoSala",
      ),
    ]);
    if (byIp.limited || byRoom.limited) {
      return jsonError(429, RATE_LIMIT_ERROR);
    }

    if (
      !room ||
      !room.enabled ||
      !isFollowCodeCorrect({
        roomKey: room.roomKey,
        codeVersion: room.codeVersion,
        code: parsed.data.code,
      })
    ) {
      return jsonError(
        401,
        "Código não confere. Confira os 6 dígitos com o operador e tente de novo.",
      );
    }

    await setFollowSessionCookie(
      room.roomKey,
      room.codeVersion,
      isHttpsRequest(request),
    );
    return NextResponse.json({ ok: true });
  } catch (error) {
    return databaseErrorResponse(error);
  }
}
