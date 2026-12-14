-- Fase 19 da evolução (backup, exportação e recuperação):
-- preferência de lembrete/retenção de backup em JSON na preferência
-- do usuário, com padrão seguro — contas existentes migram sem
-- perda e o lembrete nasce mensal. Último backup exportado, pontos
-- de restauração locais e sessão do operador interrompida são do
-- aparelho do operador e nunca sobem para a nuvem; o arquivo de
-- backup completo (v11, com soma de verificação) é gerado e
-- guardado pelo próprio usuário, sem serviço externo.
-- Migration escrita à mão (nuvem desligada; validação pendente com
-- `prisma migrate deploy` quando o banco for ligado).

ALTER TABLE "UserSettings"
  ADD COLUMN IF NOT EXISTS "backup" JSONB NOT NULL DEFAULT '{}'::jsonb;
