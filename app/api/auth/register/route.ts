import { after, NextResponse } from "next/server";
import { PRIVACY_POLICY_VERSION } from "@/lib/privacy";
import {
  clientIp,
  createAccountToken,
  hashPassword,
} from "@/lib/server/auth";
import { checkRateLimit } from "@/lib/server/rate-limit";
import { recordAudit } from "@/lib/server/audit";
import { getDb } from "@/lib/server/db";
import {
  appBaseUrl,
  confirmationEmail,
  isEmailConfigured,
  sendAccountEmail,
} from "@/lib/server/email";
import {
  databaseErrorResponse, databaseUnavailable, jsonError, readJson } from "@/lib/server/http";
import { firstZodError, registerSchema } from "@/lib/server/validation";

/**
 * Cadastro (Fase 16): senha nova segue a política de
 * lib/accounts.ts. Com provedor de e-mail configurado, a conta
 * nasce não confirmada e recebe o link de confirmação (uso
 * único, 48h) — o usuário entra pela tela de login; a confirmação só é
 * exigida para criar igreja/convidar equipe. Sem provedor, o
 * limite é declarado na resposta e nada trava.
 */
export async function POST(request: Request) {
  try {
    const unavailable = databaseUnavailable();
    if (unavailable) return unavailable;
    const parsed = registerSchema.safeParse(await readJson(request));
    if (!parsed.success) return jsonError(400, firstZodError(parsed.error));
    const { name, email, password, aceitePrivacidade } = parsed.data;
    if (
      (await checkRateLimit(`register:${clientIp(request)}:${email}`, "cadastro")).limited ||
      (await checkRateLimit(`register-email:${email}`, "cadastro")).limited
    ) {
      return jsonError(429, "Muitas tentativas. Aguarde alguns minutos e tente de novo.");
    }
    const db = await getDb();
    // Hash mesmo em conta existente. O INSERT com skipDuplicates também
    // cobre dois cadastros concorrentes para o mesmo endereço.
    const inserted = (await db.user.createMany({
      data: {
        name: name || null,
        email,
        passwordHash: await hashPassword(password),
        ...(aceitePrivacidade
          ? {
              privacyAcceptedAt: new Date(),
              privacyVersion: PRIVACY_POLICY_VERSION,
            }
          : {}),
      },
      skipDuplicates: true,
    })) as { count: number };
    const response = () => NextResponse.json({
      ok: true,
      message: "Se este e-mail estiver livre, a conta foi criada e você já pode entrar. Se já houver conta, faça login ou recupere a senha.",
    }, { status: 202 });
    if (inserted.count) {
      const base = appBaseUrl(request);
      // Auditoria e confirmação de e-mail depois da resposta: não
      // há latência de provedor observável apenas no cadastro novo.
      after(async () => {
        try {
          const user = (await db.user.findUnique({ where: { email }, select: { id: true } })) as { id: string } | null;
          if (!user) return;
          await recordAudit({
            userId: user.id,
            action: "conta.criar",
            entity: "User",
            entityId: user.id,
          });
          if (isEmailConfigured() && base) {
            const token = await createAccountToken(user.id, "confirmar-email");
            const link = `${base}/conta/confirmar?token=${token}`;
            await sendAccountEmail({ to: email, ...confirmationEmail(link) });
          }
        } catch {
          // A conta foi criada; reenvio de confirmação continua
          // disponível após login. Não revelar o e-mail no log.
          console.error("[louvorpro] falha no pós-cadastro.");
        }
      });
    }
    return response();
  } catch (error) {
    return databaseErrorResponse(error);
  }
}
