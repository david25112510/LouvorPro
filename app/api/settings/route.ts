import { NextResponse } from "next/server";
import { currentUser } from "@/lib/server/auth";
import { checkRateLimit } from "@/lib/server/rate-limit";
import { getSettings, saveSettings } from "@/lib/server/data";
import {
  databaseErrorResponse, databaseUnavailable, jsonError, readJson } from "@/lib/server/http";
import { firstZodError, settingsSchema } from "@/lib/server/validation";
import type { Settings } from "@/lib/types";

export async function GET() {
  try {
    const unavailable = databaseUnavailable();
    if (unavailable) return unavailable;
    const user = await currentUser();
    if (!user) return jsonError(401, "Faça login para acessar as preferências.");
    return NextResponse.json({ settings: await getSettings(user.id) });
  } catch (error) {
    return databaseErrorResponse(error);
  }
}

export async function PUT(request: Request) {
  try {
    const unavailable = databaseUnavailable();
    if (unavailable) return unavailable;
    const user = await currentUser();
    if (!user) return jsonError(401, "Faça login para salvar as preferências.");
    if ((await checkRateLimit(`escrita:${user.id}`, "escrita")).limited) {
      return jsonError(429, "Muitas alterações em pouco tempo. Aguarde um instante e tente de novo.");
    }
    const parsed = settingsSchema.safeParse(await readJson(request));
    if (!parsed.success) return jsonError(400, firstZodError(parsed.error));
    // Fase 8: cliente antigo não envia os campos de tema — o schema
    // entrega undefined e a gravação preserva os temas já na nuvem.
    return NextResponse.json({
      settings: await saveSettings(user.id, parsed.data as Settings),
    });
  } catch (error) {
    return databaseErrorResponse(error);
  }
}
