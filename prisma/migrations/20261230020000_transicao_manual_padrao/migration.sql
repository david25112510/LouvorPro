-- Novas configurações não animam a entrada; escolhas existentes ficam intactas.
ALTER TABLE "UserSettings" ALTER COLUMN "transitionType" SET DEFAULT 'none';
