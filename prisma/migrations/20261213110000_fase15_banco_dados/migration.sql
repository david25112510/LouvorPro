-- Fase 15 da evolução (banco de dados profissional, decisão D24).
--
-- Auditoria completa schema × migrations (docs/DATABASE.md): o
-- histórico das Fases 3–14 já sobe um banco vazio do zero sem
-- divergência de tabelas/colunas; esta migration só acrescenta o
-- que a auditoria apontou, sem reescrever histórico publicado e
-- sem apagar dado nenhum:
--
-- 1. Preparação multi-igreja SEM cobrança: tabelas Church e
--    ChurchMember + churchId anulável em Song/Service (nulo =
--    conta pessoal; isolamento continua por userId; sync/snapshot
--    inalterados). Papéis/convites são da Fase 16.
-- 2. Auditoria: tabela AuditLog (SetNull preserva o histórico se a
--    conta/igreja for excluída).
-- 3. Unicidade que faltava: frase dentro da música e item dentro do
--    culto não repetem clientId. Pressuposto declarado: a nuvem
--    ainda não foi ligada, então não há dado real duplicado; se um
--    dia houver, `npm run db:check` aponta as duplicidades antes.
-- 4. Índices das consultas reais: listagem ordenada por criação
--    (userId, createdAt) no lugar do índice só-userId redundante,
--    limpeza de sessões/códigos expirados, retenção da auditoria
--    remota e último comando por dispositivo.
--
-- Migration escrita à mão (nuvem desligada; `prisma generate`/
-- `migrate` bloqueados por rede neste ambiente): validar com
-- `prisma migrate deploy` + `npm run db:check` ao ligar o Neon
-- (docs/DATABASE.md). Um banco vazio sobe do zero aplicando as
-- migrations em ordem, da Fase 3 até esta.

-- 1) Igrejas/equipes (preparação; nenhuma consulta usa ainda) ------
CREATE TABLE IF NOT EXISTS "Church" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Church_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "ChurchMember" (
    "id" TEXT NOT NULL,
    "churchId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'operador',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ChurchMember_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "Church_slug_key"
    ON "Church"("slug");
CREATE UNIQUE INDEX IF NOT EXISTS "ChurchMember_churchId_userId_key"
    ON "ChurchMember"("churchId", "userId");
CREATE INDEX IF NOT EXISTS "ChurchMember_userId_idx"
    ON "ChurchMember"("userId");

DO $$ BEGIN
    ALTER TABLE "ChurchMember" ADD CONSTRAINT "ChurchMember_churchId_fkey"
        FOREIGN KEY ("churchId") REFERENCES "Church"("id")
        ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    ALTER TABLE "ChurchMember" ADD CONSTRAINT "ChurchMember_userId_fkey"
        FOREIGN KEY ("userId") REFERENCES "User"("id")
        ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- churchId anulável: contas e dados existentes seguem como estão.
ALTER TABLE "Song" ADD COLUMN IF NOT EXISTS "churchId" TEXT;
ALTER TABLE "Service" ADD COLUMN IF NOT EXISTS "churchId" TEXT;

DO $$ BEGIN
    ALTER TABLE "Song" ADD CONSTRAINT "Song_churchId_fkey"
        FOREIGN KEY ("churchId") REFERENCES "Church"("id")
        ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    ALTER TABLE "Service" ADD CONSTRAINT "Service_churchId_fkey"
        FOREIGN KEY ("churchId") REFERENCES "Church"("id")
        ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS "Song_churchId_idx" ON "Song"("churchId");
CREATE INDEX IF NOT EXISTS "Service_churchId_idx" ON "Service"("churchId");

-- 2) Auditoria ------------------------------------------------------
CREATE TABLE IF NOT EXISTS "AuditLog" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "churchId" TEXT,
    "action" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "entityId" TEXT,
    "metadata" JSONB NOT NULL DEFAULT '{}'::jsonb,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "AuditLog_userId_createdAt_idx"
    ON "AuditLog"("userId", "createdAt");
CREATE INDEX IF NOT EXISTS "AuditLog_churchId_createdAt_idx"
    ON "AuditLog"("churchId", "createdAt");
CREATE INDEX IF NOT EXISTS "AuditLog_action_createdAt_idx"
    ON "AuditLog"("action", "createdAt");

DO $$ BEGIN
    ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_userId_fkey"
        FOREIGN KEY ("userId") REFERENCES "User"("id")
        ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_churchId_fkey"
        FOREIGN KEY ("churchId") REFERENCES "Church"("id")
        ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- 3) Unicidade de clientId dentro do pai ----------------------------
CREATE UNIQUE INDEX IF NOT EXISTS "Phrase_songId_clientId_key"
    ON "Phrase"("songId", "clientId");
CREATE UNIQUE INDEX IF NOT EXISTS "ServiceItem_serviceId_clientId_key"
    ON "ServiceItem"("serviceId", "clientId");

-- 4) Índices das consultas reais ------------------------------------
-- Listagens do snapshot ordenam por createdAt dentro do usuário; o
-- índice antigo só-userId é prefixo redundante do novo.
CREATE INDEX IF NOT EXISTS "Song_userId_createdAt_idx"
    ON "Song"("userId", "createdAt");
DROP INDEX IF EXISTS "Song_userId_idx";
CREATE INDEX IF NOT EXISTS "Service_userId_createdAt_idx"
    ON "Service"("userId", "createdAt");
DROP INDEX IF EXISTS "Service_userId_idx";

-- Limpeza de expirados (sessões e códigos de pareamento).
CREATE INDEX IF NOT EXISTS "Session_expiresAt_idx"
    ON "Session"("expiresAt");
CREATE INDEX IF NOT EXISTS "RemotePairingCode_expiresAt_idx"
    ON "RemotePairingCode"("expiresAt");

-- Remoto: limpeza de pendentes antigos, retenção da auditoria de
-- comandos e último comando de cada dispositivo.
CREATE INDEX IF NOT EXISTS "RemoteDevice_status_createdAt_idx"
    ON "RemoteDevice"("status", "createdAt");
CREATE INDEX IF NOT EXISTS "RemoteCommand_deviceId_serverSeq_idx"
    ON "RemoteCommand"("deviceId", "serverSeq");
CREATE INDEX IF NOT EXISTS "RemoteCommand_createdAt_idx"
    ON "RemoteCommand"("createdAt");
