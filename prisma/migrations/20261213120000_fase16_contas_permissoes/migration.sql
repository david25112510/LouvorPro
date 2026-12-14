-- Fase 16 da evolução (autenticação, contas e permissões, decisão D25).
--
-- Migration aditiva escrita à mão (padrão das fases anteriores;
-- nuvem desligada, validar com `prisma migrate deploy` +
-- `npm run db:check` ao ligar o Neon — docs/DATABASE.md). Nada é
-- apagado e nenhum dado existente muda de significado:
--
-- 1. Conta completa: confirmação de e-mail, troca de e-mail com
--    reverificação (pendingEmail), bloqueio progressivo de login
--    e data da última troca de senha. MIGRAÇÃO DAS CONTAS
--    EXISTENTES: quem já tinha conta antes da Fase 16 nasce
--    VERIFICADO (emailVerifiedAt = createdAt) — ninguém fica
--    trancado fora por uma regra que não existia quando se
--    cadastrou; só cadastros novos confirmam pelo link (e só é
--    exigido quando há provedor de e-mail configurado).
-- 2. Sessões por aparelho: rótulo grosseiro + último uso, para
--    listar e revogar aparelho a aparelho.
-- 3. AccountToken: token de uso único com expiração (confirmar
--    e-mail / recuperar senha / trocar e-mail), só como hash.
-- 4. ChurchInvite: convite de equipe de uso único com papel,
--    expiração e e-mail opcional, só como hash do código.
--    Church/ChurchMember/churchId já existem desde a Fase 15;
--    aqui eles ganham uso de verdade (papéis/permissões no
--    servidor), sem mudar o sync/snapshot pessoal.

-- 1) Conta ------------------------------------------------------------
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "emailVerifiedAt" TIMESTAMP(3);
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "pendingEmail" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "failedLoginCount" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "lockedUntil" TIMESTAMP(3);
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "passwordChangedAt" TIMESTAMP(3);

-- Contas existentes seguem verificadas (decisão D25).
UPDATE "User" SET "emailVerifiedAt" = "createdAt"
    WHERE "emailVerifiedAt" IS NULL;

CREATE INDEX IF NOT EXISTS "User_pendingEmail_idx"
    ON "User"("pendingEmail");

-- 2) Sessões por aparelho ----------------------------------------------
ALTER TABLE "Session" ADD COLUMN IF NOT EXISTS "deviceLabel" TEXT;
ALTER TABLE "Session" ADD COLUMN IF NOT EXISTS "lastSeenAt" TIMESTAMP(3);

-- 3) Tokens de conta ----------------------------------------------------
CREATE TABLE IF NOT EXISTS "AccountToken" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "email" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AccountToken_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "AccountToken_tokenHash_key"
    ON "AccountToken"("tokenHash");
CREATE INDEX IF NOT EXISTS "AccountToken_userId_purpose_idx"
    ON "AccountToken"("userId", "purpose");
CREATE INDEX IF NOT EXISTS "AccountToken_expiresAt_idx"
    ON "AccountToken"("expiresAt");

DO $$ BEGIN
    ALTER TABLE "AccountToken" ADD CONSTRAINT "AccountToken_userId_fkey"
        FOREIGN KEY ("userId") REFERENCES "User"("id")
        ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- 4) Convites de equipe --------------------------------------------------
CREATE TABLE IF NOT EXISTS "ChurchInvite" (
    "id" TEXT NOT NULL,
    "churchId" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'leitura',
    "codeHash" TEXT NOT NULL,
    "email" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "usedByUserId" TEXT,
    "revokedAt" TIMESTAMP(3),
    "createdByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChurchInvite_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "ChurchInvite_codeHash_key"
    ON "ChurchInvite"("codeHash");
CREATE INDEX IF NOT EXISTS "ChurchInvite_churchId_createdAt_idx"
    ON "ChurchInvite"("churchId", "createdAt");
CREATE INDEX IF NOT EXISTS "ChurchInvite_expiresAt_idx"
    ON "ChurchInvite"("expiresAt");

DO $$ BEGIN
    ALTER TABLE "ChurchInvite" ADD CONSTRAINT "ChurchInvite_churchId_fkey"
        FOREIGN KEY ("churchId") REFERENCES "Church"("id")
        ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    ALTER TABLE "ChurchInvite" ADD CONSTRAINT "ChurchInvite_usedByUserId_fkey"
        FOREIGN KEY ("usedByUserId") REFERENCES "User"("id")
        ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    ALTER TABLE "ChurchInvite" ADD CONSTRAINT "ChurchInvite_createdByUserId_fkey"
        FOREIGN KEY ("createdByUserId") REFERENCES "User"("id")
        ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
