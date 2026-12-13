-- Fase 4 da evolução: preferências do painel profissional do operador.
-- Colunas novas com padrão seguro: contas existentes seguem no modo
-- direto (fluxo do voluntário), sem modo simplificado e com atalhos
-- padrão ({} é normalizado para os padrões na leitura).
ALTER TABLE "UserSettings" ADD COLUMN "operatorMode" TEXT NOT NULL DEFAULT 'direct';
ALTER TABLE "UserSettings" ADD COLUMN "simpleMode" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "UserSettings" ADD COLUMN "transitionType" TEXT NOT NULL DEFAULT 'slide';
ALTER TABLE "UserSettings" ADD COLUMN "transitionMs" INTEGER NOT NULL DEFAULT 500;
ALTER TABLE "UserSettings" ADD COLUMN "shortcuts" JSONB NOT NULL DEFAULT '{}';
