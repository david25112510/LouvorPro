-- Fase 11 da evolução (monitor de retorno do palco): configuração do
-- retorno (layout, mensagens prontas editáveis, duração do aviso e o
-- que mostrar) em JSON nas preferências, saneada na leitura
-- (lib/stage-monitor.ts). Padrão seguro '{}': contas existentes
-- ganham os padrões da Fase 11 sem perda. A mensagem ao vivo e o
-- cronômetro do culto são do momento e nunca sobem para a nuvem.
-- Migration escrita à mão (nuvem desligada; validação pendente).
ALTER TABLE "UserSettings"
  ADD COLUMN IF NOT EXISTS "stageMonitor" JSONB NOT NULL DEFAULT '{}'::jsonb;
