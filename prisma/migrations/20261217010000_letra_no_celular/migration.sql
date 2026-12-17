-- D31: letra no celular (acompanhamento pelo celular da congregação).
-- Aditiva: preferência nova com padrão seguro + tabela da sala pública.
-- Ninguém é ligado por acidente (enabled nasce false) e nenhum dado
-- pessoal do público é guardado.
ALTER TABLE "UserSettings" ADD COLUMN IF NOT EXISTS "followAlong" JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE TABLE IF NOT EXISTS "FollowRoom" (
    "userId" TEXT NOT NULL,
    "publicToken" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "requireCode" BOOLEAN NOT NULL DEFAULT false,
    "codeVersion" INTEGER NOT NULL DEFAULT 1,
    "principalInstanceId" TEXT,
    "principalSeenAt" TIMESTAMP(3),
    "state" JSONB NOT NULL DEFAULT '{}'::jsonb,
    "stateVersion" INTEGER NOT NULL DEFAULT 0,
    "stateUpdatedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FollowRoom_pkey" PRIMARY KEY ("userId")
);

CREATE UNIQUE INDEX IF NOT EXISTS "FollowRoom_publicToken_key" ON "FollowRoom"("publicToken");

ALTER TABLE "FollowRoom" ADD CONSTRAINT "FollowRoom_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
