import { NextResponse } from "next/server";
import { databaseErrorResponse, jsonError, readJson } from "@/lib/server/http";
import {
  clientIp,
  REMOTE_UNAVAILABLE_ERROR,
  remoteMode,
  hashRemoteSecret,
  isHttpsRequest,
  isSameOrigin,
  newRemoteToken,
  remoteStore,
  setRemoteCookie,
} from "@/lib/server/remote";
import { checkRateLimit } from "@/lib/server/rate-limit";
import { firstZodError, remotePairRequestSchema } from "@/lib/server/validation";

/**
 * Dispositivo remoto apresenta o código de pareamento. O código é
 * consumido (uso único) e o dispositivo nasce AGUARDANDO aprovação
 * do operador principal — sem aprovação, nenhum comando é aceito.
 * O token da sessão remota vai em cookie httpOnly; no servidor, só
 * o hash. Tentativas são limitadas por IP e a resposta de erro é a
 * mesma para código errado, expirado ou já usado.
 */
export async function POST(request: Request) {
  try {
    if (!isSameOrigin(request)) return jsonError(403, "Origem não permitida.");
    if (remoteMode() === "indisponivel") return jsonError(503, REMOTE_UNAVAILABLE_ERROR);
    const now = Date.now();
    // Limite distribuído quando há nuvem; reserva em memória no
    // servidor local da igreja (Fase 17).
    const limit = await checkRateLimit(
      `parear:${clientIp(request)}`,
      "pareamento",
      now,
    );
    if (limit.limited) {
      return jsonError(
        429,
        "Muitas tentativas de pareamento. Aguarde alguns minutos e tente de novo.",
      );
    }
    const parsed = remotePairRequestSchema.safeParse(await readJson(request));
    if (!parsed.success) return jsonError(400, firstZodError(parsed.error));

    const store = await remoteStore();
    await store.cleanup(now);
    const claimed = await store.claimPairingCode(
      hashRemoteSecret(parsed.data.code),
      now,
    );
    if (!claimed) {
      return jsonError(
        401,
        "Código inválido, expirado ou já usado. Peça um código novo ao operador.",
      );
    }
    const token = newRemoteToken();
    const device = await store.createDevice({
      roomKey: claimed.roomKey,
      name: parsed.data.deviceName ?? "Celular",
      tokenHash: hashRemoteSecret(token),
      // Papel inicial é o de menor privilégio; o operador define o
      // papel de verdade na aprovação.
      role: "avancar",
      now,
    });
    await setRemoteCookie(token, isHttpsRequest(request));
    return NextResponse.json({
      status: "pending",
      deviceId: device.id,
      deviceName: device.name,
      serverTime: now,
    });
  } catch (error) {
    return databaseErrorResponse(error);
  }
}
