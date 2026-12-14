-- Fase 17 da evolução (segurança e privacidade, decisão D26).
--
-- Migration aditiva escrita à mão (padrão das fases anteriores;
-- nuvem desligada, validar com `prisma migrate deploy` +
-- `npm run db:check` ao ligar o Neon — docs/DATABASE.md). Nada é
-- apagado e nenhum dado existente muda de significado:
--
-- 1. RateLimitBucket: rate limit distribuído no PostgreSQL
--    (janela fixa, incremento atômico). A chave é SHA-256 da
--    chave lógica (ação + IP/e-mail/conta) — nenhum IP nem e-mail
--    em claro é gravado. Sem banco, vale a reserva em memória do
--    processo (lib/security.ts).
-- 2. User ganha o registro de aceite da política de privacidade
--    (quando + versão) e o agendamento de exclusão de conta com
--    prazo de graça de 30 dias, cancelável — exclusão nunca é
--    imediata nem sem recuperação (diretriz do David + LGPD).
--    Contas existentes nascem sem aceite registrado e sem
--    exclusão agendada; a tela pede o aceite sem travar o uso.

-- 1) Rate limit distribuído --------------------------------------------
CREATE TABLE IF NOT EXISTS "RateLimitBucket" (
    "keyHash" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    "windowStartedAt" TIMESTAMP(3) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RateLimitBucket_pkey" PRIMARY KEY ("keyHash")
);

CREATE INDEX IF NOT EXISTS "RateLimitBucket_expiresAt_idx"
    ON "RateLimitBucket"("expiresAt");

-- 2) Privacidade e exclusão agendada na conta ---------------------------
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "privacyAcceptedAt" TIMESTAMP(3);
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "privacyVersion" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "deletionRequestedAt" TIMESTAMP(3);
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "deletionScheduledFor" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "User_deletionScheduledFor_idx"
    ON "User"("deletionScheduledFor");
