import { NextResponse } from "next/server";
import { verificationRequired } from "@/lib/accounts";
import { PRIVACY_POLICY_VERSION } from "@/lib/privacy";
import {
  clientIp,
  createAccountToken,
  createSession,
  findUserByEmail,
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
 * único, 48h) — mas já entra e sincroniza; a confirmação só é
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
    if (await findUserByEmail(email)) {
      // Saneamento P1-6 (enumeração): resposta genérica idêntica em
      // espírito à de sucesso, sem confirmar que o e-mail tem conta;
      // o hash iguala o tempo de resposta.
      await hashPassword(password);
      return NextResponse.json(
        {
          ok: true,
          message:
            "Se este e-mail estiver livre, a conta foi criada e você já pode entrar. Se já houver conta, faça login ou recupere a senha.",
        },
        { status: 202 },
      );
    }
    const db = await getDb();
    const user = (await db.user.create({
      data: {
        name: name || null,
        email,
        passwordHash: await hashPassword(password),
        // Aceite da política registrado quando a tela envia
        // (cliente antigo sem o campo não quebra; a tela pede depois).
        ...(aceitePrivacidade
          ? {
              privacyAcceptedAt: new Date(),
              privacyVersion: PRIVACY_POLICY_VERSION,
            }
          : {}),
      },
      select: { id: true, name: true, email: true },
    })) as { id: string; name: string | null; email: string };
    await recordAudit({
      userId: user.id,
      action: "conta.criar",
      entity: "User",
      entityId: user.id,
    });
    let confirmationSent = false;
    const base = appBaseUrl(request);
    if (isEmailConfigured() && base) {
      const token = await createAccountToken(user.id, "confirmar-email");
      const link = `${base}/conta/confirmar?token=${token}`;
      const result = await sendAccountEmail({
        to: email,
        ...confirmationEmail(link),
      });
      confirmationSent = result.enviado;
    }
    await createSession(user.id, request);
    return NextResponse.json(
      {
        user: {
          ...user,
          emailVerified: false,
          pendingEmail: null,
          privacyAcceptedAt: aceitePrivacidade ? new Date().toISOString() : null,
          privacyVersion: aceitePrivacidade ? PRIVACY_POLICY_VERSION : null,
          deletionScheduledFor: null,
        },
        emailConfigured: isEmailConfigured(),
        verificationRequired: verificationRequired(process.env),
        confirmationSent,
      },
      { status: 201 },
    );
  } catch (error) {
    return databaseErrorResponse(error);
  }
}
