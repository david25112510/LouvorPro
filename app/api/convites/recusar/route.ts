import { NextResponse } from "next/server";
import {
  clientIp,
  currentUser,
} from "@/lib/server/auth";
import { checkRateLimit } from "@/lib/server/rate-limit";
import { refuseInvite } from "@/lib/server/churches";
import {
  databaseErrorResponse, databaseUnavailable, jsonError, readJson } from "@/lib/server/http";
import { acceptInviteSchema, firstZodError } from "@/lib/server/validation";

/** Recusa um convite de equipe: o código deixa de valer. */
export async function POST(request: Request) {
  try {
    const unavailable = databaseUnavailable();
    if (unavailable) return unavailable;
    const user = await currentUser();
    if (!user) return jsonError(401, "Entre na sua conta para recusar o convite.");
    if ((await checkRateLimit(`convite-recusar:${clientIp(request)}:${user.id}`, "conviteAceitar")).limited) {
      return jsonError(429, "Muitas tentativas. Aguarde alguns minutos.");
    }
    const parsed = acceptInviteSchema.safeParse(await readJson(request));
    if (!parsed.success) return jsonError(400, firstZodError(parsed.error));
    const result = await refuseInvite(user, parsed.data.code);
    if (!result.ok) return jsonError(result.status, result.error);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return databaseErrorResponse(error);
  }
}
