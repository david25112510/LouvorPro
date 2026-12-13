-- Fase 12 da evolução (controle remoto): pareamento seguro do
-- celular do voluntário/ministro pelo servidor do próprio app.
-- Tabelas novas + coluna de preferência com padrão seguro: contas
-- existentes migram sem perda e o remoto nasce desligado.
-- Segurança: código de pareamento e token do dispositivo só como
-- SHA-256; comando com unicidade (deviceId, clientCommandId) para
-- idempotência; auditoria na própria tabela de comandos, com
-- retenção curta aplicada pela aplicação (limpeza oportunista).
-- Migration escrita à mão (nuvem desligada; validação pendente com
-- `prisma migrate deploy` quando o banco for ligado).

ALTER TABLE "UserSettings"
  ADD COLUMN IF NOT EXISTS "remote" JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE TABLE IF NOT EXISTS "RemotePairingCode" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RemotePairingCode_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "RemoteDevice" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'avancar',
    "status" TEXT NOT NULL DEFAULT 'pending',
    "expiresAt" TIMESTAMP(3),
    "lastSeenAt" TIMESTAMP(3),
    "lastClientSeq" INTEGER NOT NULL DEFAULT 0,
    "approvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RemoteDevice_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "RemoteCommand" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "deviceId" TEXT NOT NULL,
    "deviceName" TEXT NOT NULL,
    "clientCommandId" TEXT NOT NULL,
    "clientSeq" INTEGER NOT NULL,
    "type" TEXT NOT NULL,
    "payload" JSONB NOT NULL DEFAULT '{}'::jsonb,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "serverSeq" SERIAL NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "appliedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RemoteCommand_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "RemoteRoom" (
    "userId" TEXT NOT NULL,
    "principalInstanceId" TEXT,
    "principalSeenAt" TIMESTAMP(3),
    "state" JSONB NOT NULL DEFAULT '{}'::jsonb,
    "stateUpdatedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RemoteRoom_pkey" PRIMARY KEY ("userId")
);

CREATE UNIQUE INDEX IF NOT EXISTS "RemotePairingCode_codeHash_key"
    ON "RemotePairingCode"("codeHash");
CREATE INDEX IF NOT EXISTS "RemotePairingCode_userId_idx"
    ON "RemotePairingCode"("userId");
CREATE UNIQUE INDEX IF NOT EXISTS "RemoteDevice_tokenHash_key"
    ON "RemoteDevice"("tokenHash");
CREATE INDEX IF NOT EXISTS "RemoteDevice_userId_status_idx"
    ON "RemoteDevice"("userId", "status");
CREATE UNIQUE INDEX IF NOT EXISTS "RemoteCommand_deviceId_clientCommandId_key"
    ON "RemoteCommand"("deviceId", "clientCommandId");
CREATE INDEX IF NOT EXISTS "RemoteCommand_userId_status_serverSeq_idx"
    ON "RemoteCommand"("userId", "status", "serverSeq");

ALTER TABLE "RemotePairingCode" ADD CONSTRAINT "RemotePairingCode_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RemoteDevice" ADD CONSTRAINT "RemoteDevice_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RemoteCommand" ADD CONSTRAINT "RemoteCommand_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RemoteCommand" ADD CONSTRAINT "RemoteCommand_deviceId_fkey"
    FOREIGN KEY ("deviceId") REFERENCES "RemoteDevice"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RemoteRoom" ADD CONSTRAINT "RemoteRoom_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
