-- Saneamento P0-3: idempotência persistente e tombstones de sync.
-- Aditiva: nenhuma tabela/coluna existente é alterada ou apagada.
CREATE TABLE IF NOT EXISTS "SyncOperation" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "operationId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SyncOperation_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "SyncOperation_userId_operationId_key" ON "SyncOperation"("userId", "operationId");
CREATE INDEX IF NOT EXISTS "SyncOperation_userId_createdAt_idx" ON "SyncOperation"("userId", "createdAt");
ALTER TABLE "SyncOperation" ADD CONSTRAINT "SyncOperation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "SyncTombstone" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "deletedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SyncTombstone_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "SyncTombstone_userId_entityType_clientId_key" ON "SyncTombstone"("userId", "entityType", "clientId");
CREATE INDEX IF NOT EXISTS "SyncTombstone_userId_version_idx" ON "SyncTombstone"("userId", "version");
ALTER TABLE "SyncTombstone" ADD CONSTRAINT "SyncTombstone_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
