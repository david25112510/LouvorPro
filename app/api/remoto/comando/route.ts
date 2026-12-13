import { NextResponse } from "next/server";
import { COMMAND_RATE_LIMIT } from "@/lib/remote";
import { databaseErrorResponse, jsonError, readJson } from "@/lib/server/http";
import {
  isSameOrigin,
  remoteRateLimited,
  remoteStore,
  resolveRemoteDevice,
} from "@/lib/server/remote";
import { firstZodError, remoteCommandSchema } from "@/lib/server/validation";

const REASON_MESSAGES = {
  "sessao-invalida":
    "Sessão remota inválida, expirada ou revogada. Pareie de novo com o operador.",
  "sem-permissao": "Seu papel neste culto não permite este comando.",
  atrasado: "Comando atrasado recusado para não avançar duas vezes.",
} as const;

/**
 * Comando do dispositivo remoto: validado por schema, conferido
 * contra sessão aprovada vigente e papel, deduplicado pela chave de
 * idempotência e enfileirado para o operador principal aplicar.
 * A resposta confirma o enfileiramento; a confirmação de aplicação
 * vem no estado refletido (GET /api/remoto/sessao).
 */
export async function POST(request: Request) {
  try {
    if (!isSameOrigin(request)) return jsonError(403, "Origem não permitida.");
    const now = Date.now();
    const device = await resolveRemoteDevice(now);
    if (!device) {
      return jsonError(401, "Este aparelho não está pareado. Peça o código ao operador.");
    }
    const limit = remoteRateLimited(
      `comando:${device.id}`,
      COMMAND_RATE_LIMIT,
      now,
    );
    if (limit.limited) {
      return jsonError(429, "Comandos demais em pouco tempo. Aguarde um instante.");
    }
    const parsed = remoteCommandSchema.safeParse(await readJson(request));
    if (!parsed.success) return jsonError(400, firstZodError(parsed.error));

    const store = await remoteStore();
    const result = await store.enqueueCommand(device, parsed.data, now);
    if (!result.ok) {
      const status = result.reason === "sem-permissao" ? 403 : 409;
      return jsonError(status, REASON_MESSAGES[result.reason]);
    }
    return NextResponse.json({
      ok: true,
      duplicate: result.duplicate,
      commandId: result.command.id,
      serverSeq: result.command.serverSeq,
      status: result.command.status,
      expiresAt: result.command.expiresAt,
      serverTime: now,
    });
  } catch (error) {
    return databaseErrorResponse(error);
  }
}
