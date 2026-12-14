import { NextResponse } from "next/server";
import {
  clientIp,
  createAccountToken,
  currentUser,
} from "@/lib/server/auth";
import { checkRateLimit } from "@/lib/server/rate-limit";
import { recordAudit } from "@/lib/server/audit";
import {
  appBaseUrl,
  confirmationEmail,
  EMAIL_LINK_NOT_CONFIGURED,
  emailChangeEmail,
  isEmailConfigured,
  sendAccountEmail,
} from "@/lib/server/email";
import {
  databaseErrorResponse, databaseUnavailable, jsonError } from "@/lib/server/http";

/** Reenvia o link de confirmação (ou o da troca de e-mail pendente). */
export async function POST(request: Request) {
  try {
    const unavailable = databaseUnavailable();
    if (unavailable) return unavailable;
    const user = await currentUser();
    if (!user) return jsonError(401, "Faça login para reenviar a confirmação.");
    const base = appBaseUrl(request);
    if (isEmailConfigured() && !base) {
      return jsonError(503, EMAIL_LINK_NOT_CONFIGURED);
    }
    if (!isEmailConfigured() || !base) {
      return jsonError(
        503,
        "O envio de e-mail ainda não foi configurado neste servidor, então não há link para reenviar. A conta continua funcionando normalmente.",
      );
    }
    if ((await checkRateLimit(`reenviar:${clientIp(request)}:${user.id}`, "reenvioConfirmacao")).limited) {
      return jsonError(429, "Muitos reenvios. Aguarde alguns minutos e tente de novo.");
    }
    if (user.pendingEmail) {
      const token = await createAccountToken(user.id, "trocar-email", user.pendingEmail);
      const link = `${base}/conta/confirmar?token=${token}`;
      const result = await sendAccountEmail({
        to: user.pendingEmail,
        ...emailChangeEmail(link),
      });
      if (!result.enviado) {
        return jsonError(502, "O provedor de e-mail não aceitou o envio agora. Tente de novo daqui a pouco.");
      }
      return NextResponse.json({ ok: true, sentTo: user.pendingEmail });
    }
    if (user.emailVerified) {
      return NextResponse.json({ ok: true, alreadyVerified: true });
    }
    const token = await createAccountToken(user.id, "confirmar-email");
    const link = `${base}/conta/confirmar?token=${token}`;
    const result = await sendAccountEmail({
      to: user.email,
      ...confirmationEmail(link),
    });
    if (!result.enviado) {
      return jsonError(502, "O provedor de e-mail não aceitou o envio agora. Tente de novo daqui a pouco.");
    }
    await recordAudit({
      userId: user.id,
      action: "conta.confirmacao-reenviada",
      entity: "User",
      entityId: user.id,
    });
    return NextResponse.json({ ok: true, sentTo: user.email });
  } catch (error) {
    return databaseErrorResponse(error);
  }
}
