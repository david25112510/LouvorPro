import { NextResponse } from "next/server";
import { z } from "zod";
import { currentUser, findUserById, verifyPassword } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";
import { recordAudit } from "@/lib/server/audit";
import { checkRateLimit } from "@/lib/server/rate-limit";
import {
  decryptMfaSecret,
  encryptMfaSecret,
  hashRecoveryCode,
  mfaAccountWhere,
  mfaFactorProof,
  newMfaSecret,
  newRecoveryCodes,
  otpauthUri,
  verifyTotp,
} from "@/lib/server/mfa";
import {
  databaseErrorResponse,
  databaseUnavailable,
  jsonError,
  readJson,
} from "@/lib/server/http";
import { firstZodError } from "@/lib/server/validation";

/**
 * MFA TOTP opt-in (Saneamento P1-6), pensado primeiro para
 * administradores: preparar (gera segredo, exige senha), ativar
 * (confirma código, devolve códigos de recuperação uma única vez) e
 * desativar (senha + código). Ninguém é obrigado nem trancado:
 * recuperação por código de uso único e, em último caso, o fluxo de
 * recuperação de senha + suporte do responsável pelo servidor.
 */
const bodySchema = z.object({
  action: z.enum(["preparar", "ativar", "desativar"]),
  password: z.string().min(1).max(72).optional(),
  code: z.string().trim().max(20).optional(),
});

export async function POST(request: Request) {
  try {
    const unavailable = databaseUnavailable();
    if (unavailable) return unavailable;
    const user = await currentUser();
    if (!user) return jsonError(401, "Faça login para gerenciar o MFA.");
    if ((await checkRateLimit(`mfa:${user.id}`, "login")).limited) {
      return jsonError(429, "Muitas tentativas. Aguarde alguns minutos.");
    }
    const parsed = bodySchema.safeParse(await readJson(request));
    if (!parsed.success) return jsonError(400, firstZodError(parsed.error));
    const { action, password, code } = parsed.data;
    const row = await findUserById(user.id);
    if (!row) return jsonError(401, "Faça login para gerenciar o MFA.");
    const db = await getDb();

    if (action === "preparar") {
      if (!password || !(await verifyPassword(password, row.passwordHash))) {
        return jsonError(401, "Senha incorreta.");
      }
      // Somente a configuração ainda desativada pode ser preparada. O
      // predicado impede que uma ativação concorrente seja desfeita.
      if (row.mfaEnabledAt) return jsonError(409, "Desative o MFA com senha e código antes de configurar novamente.");
      const secret = newMfaSecret();
      const result = (await db.user.updateMany({
        where: { id: user.id, ...mfaAccountWhere(row) },
        data: { mfaSecretEnc: encryptMfaSecret(secret), mfaEnabledAt: null, mfaLastUsedStep: null, mfaRecoveryHashes: [] },
      })) as { count: number };
      if (result.count !== 1) return jsonError(409, "A configuração mudou. Atualize e tente novamente.");
      return NextResponse.json({
        secret,
        otpauthUri: otpauthUri({ secretBase32: secret, account: user.email }),
      });
    }

    if (action === "ativar") {
      if (row.mfaEnabledAt) return jsonError(409, "O MFA já está ativado.");
      if (!row.mfaSecretEnc || !code) {
        return jsonError(400, "Prepare o MFA e informe o código do autenticador.");
      }
      const secret = decryptMfaSecret(row.mfaSecretEnc);
      const step = secret
        ? verifyTotp({ secretBase32: secret, code, nowMs: Date.now() })
        : null;
      if (step === null) return jsonError(401, "Código inválido. Confira o autenticador.");
      const recoveryCodes = newRecoveryCodes();
      const result = (await db.user.updateMany({
        where: { id: user.id, ...mfaAccountWhere(row) },
        data: {
          mfaEnabledAt: new Date(),
          mfaLastUsedStep: step,
          mfaRecoveryHashes: recoveryCodes.map(hashRecoveryCode),
        },
      })) as { count: number };
      if (result.count !== 1) return jsonError(409, "A configuração mudou. Atualize e tente novamente.");
      await recordAudit({
        userId: user.id,
        action: "conta.mfa-ativado",
        entity: "User",
        entityId: user.id,
      });
      return NextResponse.json({ ok: true, recoveryCodes });
    }

    // desativar: senha + (TOTP ou código de recuperação)
    if (!password || !(await verifyPassword(password, row.passwordHash))) {
      return jsonError(401, "Senha incorreta.");
    }
    if (!row.mfaEnabledAt) return jsonError(409, "O MFA já está desativado.");
    const proof = code ? mfaFactorProof(row, code) : null;
    if (!proof) return jsonError(401, "Código de verificação inválido.");
    // Desativar consome a prova e remove o MFA na mesma gravação.
    const result = (await db.user.updateMany({
      where: { id: user.id, ...proof.where },
      data: {
        mfaSecretEnc: null,
        mfaEnabledAt: null,
        mfaRecoveryHashes: [],
        mfaLastUsedStep: null,
      },
    })) as { count: number };
    if (result.count !== 1) return jsonError(409, "A configuração ou o código mudou. Atualize e tente novamente.");
    await recordAudit({
      userId: user.id,
      action: "conta.mfa-desativado",
      entity: "User",
      entityId: user.id,
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return databaseErrorResponse(error);
  }
}
