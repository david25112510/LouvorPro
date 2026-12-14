import { emailProviderConfig } from "../accounts";
import { redactLogText, resolveEmailLinkBase } from "../security";

/**
 * Envio de e-mail da conta (Fase 16, decisão D25).
 *
 * Nenhum serviço é contratado nem conta criada pelo app: o David
 * configura um provedor por variáveis de ambiente quando quiser
 * (guia em `.env.example` e `docs/DATABASE.md`):
 *
 * - `EMAIL_PROVIDER=resend` + `RESEND_API_KEY` + `EMAIL_FROM`
 *   (API HTTP do Resend, sem dependência nova);
 * - `EMAIL_PROVIDER=webhook` + `EMAIL_WEBHOOK_URL` (+
 *   `EMAIL_WEBHOOK_TOKEN` opcional): POST JSON para um serviço
 *   próprio/ponte SMTP que ele já tenha.
 *
 * Sem provedor, `sendAccountEmail` devolve `enviado: false` com o
 * motivo e quem chamou declara o limite na tela — a conta e o
 * modo local continuam funcionando, ninguém fica trancado fora.
 * O conteúdo é texto simples em pt-BR, sem rastreamento, e o link
 * carrega o token de uso único (no banco fica só o hash).
 */

export interface AccountEmail {
  to: string;
  subject: string;
  text: string;
}

export type SendEmailResult =
  | { enviado: true; provedor: "resend" | "webhook" }
  | { enviado: false; motivo: "sem-provedor" | "falha-provedor" };

export function isEmailConfigured(): boolean {
  return emailProviderConfig(process.env).kind !== "nenhum";
}

/**
 * Base dos links do e-mail (Fase 17): `APP_URL` válida vence; a
 * origem da requisição só é aceita em rede local/desenvolvimento.
 * Em produção pública sem `APP_URL`, devolve `null` — link com
 * token nunca é montado sobre Host que pode ter sido forjado
 * (envenenamento de link). Quem chama declara o limite e não
 * envia; configurar `APP_URL` é passo do mantenedor.
 */
export function appBaseUrl(request?: Request): string | null {
  let requestOrigin: string | null = null;
  if (request) {
    try {
      requestOrigin = new URL(request.url).origin;
    } catch {
      requestOrigin = null;
    }
  }
  return resolveEmailLinkBase({
    appUrl: emailProviderConfig(process.env).appUrl,
    requestOrigin,
  });
}

export const EMAIL_LINK_NOT_CONFIGURED =
  "O endereço público do app (APP_URL) ainda não foi configurado neste servidor, então o link por e-mail está indisponível por segurança. Quem cuida do servidor pode configurar (docs/DATABASE.md). A conta e o modo local continuam funcionando.";

export async function sendAccountEmail(
  email: AccountEmail,
): Promise<SendEmailResult> {
  const config = emailProviderConfig(process.env);
  if (config.kind === "nenhum") return { enviado: false, motivo: "sem-provedor" };
  try {
    if (config.kind === "resend") {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: config.from,
          to: [email.to],
          subject: email.subject,
          text: email.text,
        }),
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) {
        console.error(
          `[louvorpro] provedor de e-mail recusou o envio (HTTP ${response.status}).`,
        );
        return { enviado: false, motivo: "falha-provedor" };
      }
      return { enviado: true, provedor: "resend" };
    }
    const token = process.env.EMAIL_WEBHOOK_TOKEN?.trim();
    const response = await fetch(process.env.EMAIL_WEBHOOK_URL as string, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        from: config.from,
        to: email.to,
        subject: email.subject,
        text: email.text,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      console.error(
        `[louvorpro] webhook de e-mail recusou o envio (HTTP ${response.status}).`,
      );
      return { enviado: false, motivo: "falha-provedor" };
    }
    return { enviado: true, provedor: "webhook" };
  } catch (error) {
    console.error(
      "[louvorpro] falha ao enviar e-mail da conta:",
      redactLogText(error instanceof Error ? error.message : String(error)),
    );
    return { enviado: false, motivo: "falha-provedor" };
  }
}

const ASSINATURA =
  "\n\n— LouvorPro\nSe você não pediu isto, ignore este e-mail: nada muda na sua conta.";

export function confirmationEmail(link: string): Omit<AccountEmail, "to"> {
  return {
    subject: "Confirme o e-mail da sua conta no LouvorPro",
    text:
      `Olá!\n\nConfirme o e-mail da sua conta no LouvorPro abrindo este link (vale por 48 horas e só pode ser usado uma vez):\n\n${link}` +
      ASSINATURA,
  };
}

export function passwordResetEmail(link: string): Omit<AccountEmail, "to"> {
  return {
    subject: "Recuperação de senha do LouvorPro",
    text:
      `Olá!\n\nAlguém pediu para redefinir a senha da sua conta no LouvorPro. Se foi você, abra este link (vale por 1 hora e só pode ser usado uma vez):\n\n${link}\n\nAo redefinir, todas as sessões abertas são encerradas.` +
      ASSINATURA,
  };
}

export function emailChangeEmail(link: string): Omit<AccountEmail, "to"> {
  return {
    subject: "Confirme o novo e-mail da sua conta no LouvorPro",
    text:
      `Olá!\n\nConfirme que este é o novo e-mail da sua conta no LouvorPro abrindo este link (vale por 48 horas e só pode ser usado uma vez):\n\n${link}\n\nAté a confirmação, o login continua no e-mail anterior.` +
      ASSINATURA,
  };
}
