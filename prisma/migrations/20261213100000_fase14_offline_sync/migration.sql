-- Fase 14 da evolução (offline-first e sincronização profissional):
-- preferência de sincronização em JSON na preferência do usuário e
-- metadados de idempotência/conflito no estado de sync (última
-- operação aplicada, aparelho que escreveu, versão monotônica),
-- com padrões seguros — contas existentes migram sem perda e a
-- sincronização nasce automática. Fila pendente, histórico de sync,
-- metadados locais e modo culto são do aparelho do operador e nunca
-- sobem para a nuvem.
-- Migration escrita à mão (nuvem desligada; validação pendente com
-- `prisma migrate deploy` quando o banco for ligado).

ALTER TABLE "UserSettings"
  ADD COLUMN IF NOT EXISTS "sync" JSONB NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE "SyncState"
  ADD COLUMN IF NOT EXISTS "lastOperationId" TEXT,
  ADD COLUMN IF NOT EXISTS "deviceId" TEXT,
  ADD COLUMN IF NOT EXISTS "version" INTEGER NOT NULL DEFAULT 0;
