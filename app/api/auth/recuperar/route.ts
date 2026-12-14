import { NextResponse } from "next/server";
import {
  clientIp,
  createAccountToken,
  findUserByEmail,
} from "@/lib/server/auth";
import { checkRateLimit } from "@/lib/server/rate-limit";
import { recordAudit } from "@/lib/server/audit";
import {
  appBaseUrl,
  isEmailConfigured,
  passwordResetEmail,
  sendAccountEmail,
} from "@/lib/server/email";
import {
  databaseErrorResponse, databaseUnavailable, jsonError, readJson } from "@/lib/server/http";
import { firstZodError, forgotPasswordSchema } from "@/lib/server/validation";

/**
 * Recuperação de senha: a resposta é sempre a mesma, exista a
 * conta ou não (não enumera e-mails). Sem provedor de e-mail, a
 * resposta declara o limite — a recuperação por link depende da
 * configuração do servidor, e o modo local nunca é afetado.
 */
export async function POST(request: Request) {
  try {
    const unavailable = databaseUnavailable();
    if (unavailable) return unavailable;
    const parsed = forgotPasswordSchema.safeParse(await readJson(request));
    if (!parsed.success) return jsonError(400, firstZodError(parsed.error));
    const { email } = parsed.data;
    if (
      (await checkRateLimit(`recuperar:${clientIp(request)}:${email}`, "recuperacao")).limited ||
      (await checkRateLimit(`recuperar-email:${email}`, "recuperacao")).limited
    ) {
      return jsonError(429, "Muitas tentativas. Aguarde alguns minutos e tente de novo.");
    }
    const base = appBaseUrl(request);
    const emailConfigured = isEmailConfigured() && Boolean(base);
    if (emailConfigured && base) {
      const user = await findUserByEmail(email);
      if (user) {
        const token = await createAccountToken(user.id, "recuperar-senha");
        const link = `${base}/conta/redefinir?token=${token}`;
        await sendAccountEmail({ to: email, ...passwordResetEmail(link) });
        await recordAudit({
          userId: user.id,
          action: "conta.recuperacao-pedida",
          entity: "User",
          entityId: user.id,
        });
      }
    }
    return NextResponse.json({
      ok: true,
      emailConfigured,
      message: emailConfigured
        ? "Se existir uma conta com este e-mail, o link de recuperação chega em alguns minutos (vale por 1 hora)."
        : "O envio de e-mail ainda não foi configurado neste servidor, então a recuperação por link está indisponível. Quem cuida do servidor pode configurar o provedor (docs/DATABASE.md). O modo local continua funcionando.",
    });
  } catch (error) {
    return databaseErrorResponse(error);
  }
}
