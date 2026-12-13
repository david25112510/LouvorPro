-- Fase 9 da evolução (áudio reativo e sincronização musical):
-- configuração de áudio (dispositivo, ganho, limiar, reação por
-- modo/saída, avanço automático) em JSON nas preferências, saneada
-- na leitura (lib/beat-detector.ts). Padrão seguro '{}': contas
-- existentes ganham os padrões da Fase 9 sem perda, e
-- pulseMode/bpm/sensitivity legados continuam valendo.
-- Migration escrita à mão (nuvem desligada; validação pendente).
ALTER TABLE "UserSettings"
  ADD COLUMN IF NOT EXISTS "audio" JSONB NOT NULL DEFAULT '{}'::jsonb;
