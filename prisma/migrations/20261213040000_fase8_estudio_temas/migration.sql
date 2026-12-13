-- Fase 8 da evolução (estúdio de temas e fundos): tema padrão por id e
-- temas personalizados (JSON saneado na leitura, lib/theme-studio.ts)
-- nas preferências, e seleção de tema por música, culto e item do
-- plano. Padrões seguros: contas existentes ganham '[]'/NULL e a
-- leitura deriva o tema padrão do themeIndex legado — sem perda.
-- Arquivo de mídia local de tema nunca vai para a nuvem (só o nome).
-- Migration escrita à mão (nuvem desligada; validação pendente).
ALTER TABLE "UserSettings"
  ADD COLUMN IF NOT EXISTS "defaultThemeId" TEXT,
  ADD COLUMN IF NOT EXISTS "customThemes" JSONB NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE "Song"
  ADD COLUMN IF NOT EXISTS "themeId" TEXT;

ALTER TABLE "Service"
  ADD COLUMN IF NOT EXISTS "themeId" TEXT;

ALTER TABLE "ServiceItem"
  ADD COLUMN IF NOT EXISTS "themeId" TEXT;
