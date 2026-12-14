import { createHash } from "node:crypto";
import {
  evaluateRateLimitCount,
  memoryRateLimit,
  RATE_LIMIT_POLICIES,
  rateLimitWindowStart,
  type RateLimitAction,
  type RateLimitDecision,
} from "../security";
import { getDb, isDatabaseConfigured } from "./db";

/**
 * Rate limit distribuído (Fase 17, decisão D26): com banco, a
 * contagem vive no PostgreSQL (`RateLimitBucket`) com incremento
 * atômico — vale entre instâncias serverless, sem serviço pago.
 * Sem banco (modo local/servidor da igreja) ou com o banco
 * indisponível, cai para a reserva em memória do processo com a
 * mesma semântica de janela fixa: o culto nunca trava por causa
 * do limitador, e o limite por conta/e-mail continua existindo.
 *
 * A chave lógica (ação + IP/e-mail/id) é hasheada com SHA-256
 * antes de ir ao banco — nenhum IP nem e-mail em claro é gravado
 * (minimização LGPD). Baldes vencidos são limpos
 * oportunisticamente.
 */

export function rateLimitKeyHash(key: string): string {
  return createHash("sha256").update(`louvorpro-rate:${key}`).digest("hex");
}

async function distributedRateLimit(
  key: string,
  action: RateLimitAction,
  now: number,
): Promise<RateLimitDecision> {
  const policy = RATE_LIMIT_POLICIES[action];
  const windowStart = rateLimitWindowStart(now, policy.windowMs);
  const expiresAt = new Date(windowStart + policy.windowMs);
  const db = await getDb();
  // Incremento atômico: janela vencida reinicia a contagem na
  // mesma instrução — duas instâncias simultâneas não perdem
  // contagem nem contam em dobro.
  const rows = (await db.$queryRaw`
    INSERT INTO "RateLimitBucket" ("keyHash", "count", "windowStartedAt", "expiresAt", "updatedAt")
    VALUES (${rateLimitKeyHash(key)}, 1, ${new Date(windowStart)}, ${expiresAt}, ${new Date(now)})
    ON CONFLICT ("keyHash") DO UPDATE SET
      "count" = CASE
        WHEN "RateLimitBucket"."expiresAt" <= ${new Date(now)} THEN 1
        ELSE "RateLimitBucket"."count" + 1
      END,
      "windowStartedAt" = CASE
        WHEN "RateLimitBucket"."expiresAt" <= ${new Date(now)} THEN ${new Date(windowStart)}
        ELSE "RateLimitBucket"."windowStartedAt"
      END,
      "expiresAt" = CASE
        WHEN "RateLimitBucket"."expiresAt" <= ${new Date(now)} THEN ${expiresAt}
        ELSE "RateLimitBucket"."expiresAt"
      END,
      "updatedAt" = ${new Date(now)}
    RETURNING "count"
  `) as { count: number }[];
  const count = Number(rows?.[0]?.count ?? 1);
  // Limpeza oportunista (~1/16 das janelas novas): baldes vencidos
  // há mais de um dia somem sem processo agendado.
  if (count === 1 && rateLimitKeyHash(key).startsWith("0")) {
    await db.rateLimitBucket
      .deleteMany({
        where: { expiresAt: { lt: new Date(now - 24 * 60 * 60 * 1000) } },
      })
      .catch(() => undefined);
  }
  return evaluateRateLimitCount(count, policy, now);
}

/**
 * Registra uma tentativa e diz se estourou o limite da ação.
 * Nunca lança: limitador quebrado não pode derrubar login nem
 * culto — nesse caso a reserva em memória assume.
 */
export async function checkRateLimit(
  key: string,
  action: RateLimitAction,
  now: number = Date.now(),
): Promise<RateLimitDecision> {
  const policy = RATE_LIMIT_POLICIES[action];
  if (!isDatabaseConfigured()) {
    return memoryRateLimit(key, policy, now);
  }
  try {
    return await distributedRateLimit(key, action, now);
  } catch {
    return memoryRateLimit(key, policy, now);
  }
}

export const RATE_LIMIT_ERROR =
  "Muitas tentativas. Aguarde alguns minutos e tente de novo.";
