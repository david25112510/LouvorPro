import { NextResponse } from "next/server";
import { z } from "zod";
import {
  CODE_RATE_LIMIT,
  formatPairingCode,
  pairingCodeExpiry,
  REMOTE_LIMITS,
} from "@/lib/remote";
import { databaseErrorResponse, jsonError, readJson } from "@/lib/server/http";
import {
  hashRemoteSecret,
  isHttpsRequest,
  isSameOrigin,
  newPairingCode,
  remoteRateLimited,
  remoteStore,
  resolveOperator,
} from "@/lib/server/remote";
import { firstZodError } from "@/lib/server/validation";

const bodySchema = z.object({
  /** Minutos de validade do código (1–30; padrão 5). */
  minutes: z
    .number()
    .int()
    .min(REMOTE_LIMITS.pairingCodeMinutes.min)
    .max(REMOTE_LIMITS.pairingCodeMinutes.max)
    .optional(),
});

/**
 * Operador principal gera o código temporário de pareamento (uso
 * único, expira, um ativo por vez — gerar outro invalida o anterior).
 * O código puro só aparece nesta resposta, para o operador ditar ou
 * mostrar; no servidor fica só o hash.
 */
export async function POST(request: Request) {
  try {
    if (!isSameOrigin(request)) return jsonError(403, "Origem não permitida.");
    const operator = await resolveOperator({ claim: true, secure: isHttpsRequest(request) });
    if (!operator.ok) return jsonError(operator.status, operator.error);
    const parsed = bodySchema.safeParse((await readJson(request)) ?? {});
    if (!parsed.success) return jsonError(400, firstZodError(parsed.error));
    const now = Date.now();
    const limit = remoteRateLimited(`codigo:${operator.roomKey}`, CODE_RATE_LIMIT, now);
    if (limit.limited) {
      return jsonError(429, "Muitos códigos gerados. Aguarde alguns minutos.");
    }
    const code = newPairingCode();
    const expiresAt = pairingCodeExpiry(now, parsed.data.minutes);
    const store = await remoteStore();
    await store.cleanup(now);
    await store.createPairingCode(
      operator.roomKey,
      hashRemoteSecret(code),
      expiresAt,
      now,
    );
    return NextResponse.json({
      code: formatPairingCode(code),
      expiresAt,
      serverTime: now,
    });
  } catch (error) {
    return databaseErrorResponse(error);
  }
}

/** Cancela o código ativo (o pareamento fecha na hora). */
export async function DELETE(request: Request) {
  try {
    if (!isSameOrigin(request)) return jsonError(403, "Origem não permitida.");
    const operator = await resolveOperator({});
    if (!operator.ok) return jsonError(operator.status, operator.error);
    const store = await remoteStore();
    await store.cancelPairingCodes(operator.roomKey);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return databaseErrorResponse(error);
  }
}
