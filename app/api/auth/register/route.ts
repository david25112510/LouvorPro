import { NextResponse } from "next/server";
import { verificationRequired } from "@/lib/accounts";
import {
  clientIp,
  createAccountToken,
  createSession,
  findUserByEmail,
  hashPassword,
  rateLimited,
} from "@/lib/server/auth";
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
    const { name, email, password } = parsed.data;
    if (
      rateLimited(`register:${clientIp(request)}:${email}`) ||
      rateLimited(`register-email:${email}`)
    ) {
      return jsonError(429, "Muitas tentativas. Aguarde alguns minutos e tente de novo.");
    }
    if (await findUserByEmail(email)) {
      return jsonError(409, "Já existe uma conta com este e-mail. Faça login.");
    }
    const db = await getDb();
    const user = (await db.user.create({
      data: { name: name || null, email, passwordHash: await hashPassword(password) },
      select: { id: true, name: true, email: true },
    })) as { id: string; name: string | null; email: string };
    await recordAudit({
      userId: user.id,
      action: "conta.criar",
      entity: "User",
      entityId: user.id,
    });
    let confirmationSent = false;
    if (isEmailConfigured()) {
      const token = await createAccountToken(user.id, "confirmar-email");
      const link = `${appBaseUrl(request)}/conta/confirmar?token=${token}`;
      const result = await sendAccountEmail({
        to: email,
        ...confirmationEmail(link),
      });
      confirmationSent = result.enviado;
    }
    await createSession(user.id, request);
    return NextResponse.json(
      {
        user: { ...user, emailVerified: false, pendingEmail: null },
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
