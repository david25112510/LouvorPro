-- Fase 6 da evolução: plano do culto profissional.
-- Cultos nomeados/datados, modelos, histórico de realizados e itens
-- além de música (versículo, aviso, mídia por referência, contagem,
-- relógio, tela preta, logotipo, personalizado).
-- Tabelas novas + coluna nova com padrão seguro: contas existentes
-- migram sem perda; o Setlist antigo continua como espelho legado do
-- culto ativo e, na leitura, vira um culto sem data se ainda não
-- houver cultos (lib/service-plan.ts).
-- Escrita à mão (nuvem desligada): validar com `prisma migrate deploy`
-- quando o banco for ligado.

CREATE TABLE "Service" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "date" TEXT,
    "time" TEXT,
    "type" TEXT NOT NULL DEFAULT 'personalizado',
    "leader" TEXT,
    "notes" TEXT,
    "isTemplate" BOOLEAN NOT NULL DEFAULT false,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Service_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ServiceItem" (
    "id" TEXT NOT NULL,
    "serviceId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "notes" TEXT,
    "responsible" TEXT,
    "durationSec" INTEGER,
    "themeIndex" INTEGER,
    "transitionType" TEXT,
    "transitionMs" INTEGER,
    "groupName" TEXT,
    "songClientId" TEXT,
    "bibleReference" TEXT,
    "body" TEXT,
    "mediaRef" TEXT,
    "countdownSec" INTEGER,
    "position" INTEGER NOT NULL,

    CONSTRAINT "ServiceItem_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Service_userId_clientId_key" ON "Service"("userId", "clientId");
CREATE INDEX "Service_userId_idx" ON "Service"("userId");
CREATE INDEX "ServiceItem_serviceId_position_idx" ON "ServiceItem"("serviceId", "position");

ALTER TABLE "Service" ADD CONSTRAINT "Service_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ServiceItem" ADD CONSTRAINT "ServiceItem_serviceId_fkey"
    FOREIGN KEY ("serviceId") REFERENCES "Service"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "UserSettings" ADD COLUMN "activeServiceClientId" TEXT;
