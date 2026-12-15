-- Saneamento P1-6: MFA TOTP opt-in (aditiva, ninguém é trancado).
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "mfaSecretEnc" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "mfaEnabledAt" TIMESTAMP(3);
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "mfaRecoveryHashes" JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "mfaLastUsedStep" INTEGER;
