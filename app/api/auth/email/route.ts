import { NextResponse } from "next/server";
import {
  clientIp,
  createAccountToken,
  currentUser,
  findUserByEmail,
  findUserById,
  verifyPassword,
} from "@/lib/server/auth";
import { checkRateLimit } from "@/lib/server/rate-limit";
import { recordAudit } from "@/lib/server/audit";
import { getDb } from "@/lib/server/db";
import {
  appBaseUrl,
  emailChangeEmail,
  EMAIL_LINK_NOT_CONFIGURED,
  isEmailConfigured,
  sendAccountEmail,
} from "@/lib/server/email";
import {
  databaseErrorResponse, databaseUnavailable, jsonError, readJson } from "@/lib/server/http";
import { changeEmailSchema, firstZodError } from "@/lib/server/validation";

/**
 * Troca de e-mail com reverificação: exige a senha atual e manda
 * o link para o NOVO endereço; o login só muda depois da
 * confirmação. Sem provedor de e-mail, a troca é recusada com o
 * limite declarado (trocar sem reverificar seria tomar a conta
 * de quem lê o endereço novo sem prova nenhuma).
 */
export async function POST(request: Request) {
  try {
    const unavailable = databaseUnavailable();
    if (unavailable) return unavailable;
    const sessionUser = await currentUser();
    if (!sessionUser) return jsonError(401, "Faça login para trocar o e-mail.");
    const parsed = changeEmailSchema.safeParse(await readJson(request));
    if (!parsed.success) return jsonError(400, firstZodError(parsed.error));
    if ((await checkRateLimit(`trocar-email:${clientIp(request)}:${sessionUser.id}`, "trocaEmail")).limited) {
      return jsonError(429, "Muitas tentativas. Aguarde alguns minutos e tente de novo.");
    }
    const base = appBaseUrl(request);
    if (isEmailConfigured() && !base) {
      return jsonError(503, EMAIL_LINK_NOT_CONFIGURED);
    }
    if (!isEmailConfigured() || !base) {
      return jsonError(
        503,
        "O envio de e-mail ainda não foi configurado neste servidor, então não dá para reverificar um endereço novo. O e-mail atual continua valendo normalmente.",
      );
    }
    const { newEmail, currentPassword } = parsed.data;
    if (newEmail === sessionUser.email) {
      return jsonError(400, "Este já é o e-mail da conta.");
    }
    const user = await findUserById(sessionUser.id);
    if (!user || !(await verifyPassword(currentPassword, user.passwordHash))) {
      return jsonError(401, "A senha atual não confere.");
    }
    const owner = await findUserByEmail(newEmail);
    if (owner && owner.id !== user.id) {
      return jsonError(409, "Já existe uma conta com este e-mail.");
    }
    const db = await getDb();
    await db.user.updateMany({
      where: { id: user.id },
      data: { pendingEmail: newEmail },
    });
    const token = await createAccountToken(user.id, "trocar-email", newEmail);
    const link = `${base}/conta/confirmar?token=${token}`;
    const result = await sendAccountEmail({
      to: newEmail,
      ...emailChangeEmail(link),
    });
    if (!result.enviado) {
      return jsonError(
        502,
        "O provedor de e-mail não aceitou o envio agora. O e-mail atual continua valendo; tente de novo daqui a pouco.",
      );
    }
    await recordAudit({
      userId: user.id,
      action: "conta.email-troca-pedida",
      entity: "User",
      entityId: user.id,
    });
    return NextResponse.json({ ok: true, pendingEmail: newEmail });
  } catch (error) {
    return databaseErrorResponse(error);
  }
}
