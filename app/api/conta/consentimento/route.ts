import { NextResponse } from "next/server";
import { acceptPrivacySchema } from "@/lib/privacy";
import { currentUser } from "@/lib/server/auth";
import {
  databaseErrorResponse,
  databaseUnavailable,
  jsonError,
  readJson,
} from "@/lib/server/http";
import { acceptPrivacyPolicy } from "@/lib/server/privacy";
import { checkRateLimit } from "@/lib/server/rate-limit";
import { firstZodError } from "@/lib/server/validation";

/**
 * Registra o aceite da versão vigente da política de privacidade
 * (conta antiga ou política atualizada). Não travar o uso: quem
 * não aceitou continua operando, a tela só pede o aceite.
 */
export async function POST(request: Request) {
  try {
    const unavailable = databaseUnavailable();
    if (unavailable) return unavailable;
    const user = await currentUser();
    if (!user) return jsonError(401, "Faça login para registrar o aceite.");
    if (
      (await checkRateLimit(`consentimento:${user.id}`, "escrita")).limited
    ) {
      return jsonError(429, "Muitas tentativas. Aguarde um pouco e tente de novo.");
    }
    const parsed = acceptPrivacySchema.safeParse(await readJson(request));
    if (!parsed.success) return jsonError(400, firstZodError(parsed.error));
    const result = await acceptPrivacyPolicy(user.id, parsed.data.version);
    if (!result.ok) return jsonError(409, result.error);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return databaseErrorResponse(error);
  }
}
