-- D37/D39: cifras por frase, item de oferta (Pix)/evento e dados da
-- igreja nas preferências. Aditiva: colunas novas anuláveis/com
-- padrão seguro; contas e cultos existentes migram sem perda e
-- cliente antigo ignora os campos novos.
ALTER TABLE "Phrase" ADD COLUMN IF NOT EXISTS "chords" TEXT;

ALTER TABLE "ServiceItem" ADD COLUMN IF NOT EXISTS "pixKey" TEXT;
ALTER TABLE "ServiceItem" ADD COLUMN IF NOT EXISTS "pixName" TEXT;
ALTER TABLE "ServiceItem" ADD COLUMN IF NOT EXISTS "pixCity" TEXT;
ALTER TABLE "ServiceItem" ADD COLUMN IF NOT EXISTS "pixAmountCents" INTEGER;
ALTER TABLE "ServiceItem" ADD COLUMN IF NOT EXISTS "goalCents" INTEGER;
ALTER TABLE "ServiceItem" ADD COLUMN IF NOT EXISTS "goalRaisedCents" INTEGER;
ALTER TABLE "ServiceItem" ADD COLUMN IF NOT EXISTS "eventStartsAt" TEXT;
ALTER TABLE "ServiceItem" ADD COLUMN IF NOT EXISTS "eventEndsAt" TEXT;
ALTER TABLE "ServiceItem" ADD COLUMN IF NOT EXISTS "eventLocation" TEXT;
ALTER TABLE "ServiceItem" ADD COLUMN IF NOT EXISTS "eventUrl" TEXT;

ALTER TABLE "UserSettings" ADD COLUMN IF NOT EXISTS "church" JSONB NOT NULL DEFAULT '{}'::jsonb;
