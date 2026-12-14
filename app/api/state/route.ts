import { NextResponse } from "next/server";
import { currentUser } from "@/lib/server/auth";
import { checkRateLimit } from "@/lib/server/rate-limit";
import { getSnapshot, replaceSnapshot } from "@/lib/server/data";
import {
  databaseErrorResponse, databaseUnavailable, jsonError, readJson } from "@/lib/server/http";
import { firstZodError, snapshotSchema } from "@/lib/server/validation";
import type { SyncSnapshot } from "@/lib/sync";

export async function GET() {
  try {
    const unavailable = databaseUnavailable();
    if (unavailable) return unavailable;
    const user = await currentUser();
    if (!user) return jsonError(401, "Faça login para sincronizar.");
    return NextResponse.json({ snapshot: await getSnapshot(user.id) });
  } catch (error) {
    return databaseErrorResponse(error);
  }
}

export async function PUT(request: Request) {
  try {
    const unavailable = databaseUnavailable();
    if (unavailable) return unavailable;
    const user = await currentUser();
    if (!user) return jsonError(401, "Faça login para sincronizar.");
    if ((await checkRateLimit(`escrita:${user.id}`, "escritaPesada")).limited) {
      return jsonError(429, "Muitas alterações em pouco tempo. Aguarde um instante e tente de novo.");
    }
    const parsed = snapshotSchema.safeParse(await readJson(request));
    if (!parsed.success) return jsonError(400, firstZodError(parsed.error));
    // Fase 8: snapshot de cliente antigo vem sem os campos de tema
    // (undefined no schema) e a gravação preserva os temas da nuvem.
    // Fase 14: operação repetida confirma sem reaplicar; base
    // desatualizada de outro aparelho responde 409 com o snapshot
    // atual da nuvem, para o cliente mesclar/pedir decisão — nunca
    // sobrescreve silenciosamente a alteração do outro aparelho.
    const result = await replaceSnapshot(user.id, parsed.data as SyncSnapshot);
    if (result.conflict) {
      return NextResponse.json(
        {
          error:
            "Outro aparelho sincronizou alterações depois da última sincronização deste aparelho.",
          snapshot: result.snapshot,
          conflict: true,
        },
        { status: 409 },
      );
    }
    return NextResponse.json({
      snapshot: result.snapshot,
      deduplicated: result.deduplicated,
    });
  } catch (error) {
    return databaseErrorResponse(error);
  }
}
