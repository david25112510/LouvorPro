-- Fase 7 da evolução (motor de projeção profissional): configuração
-- por saída (telão, retorno do palco, transmissão, celular) nas
-- preferências do usuário, em JSON saneado na leitura
-- (lib/outputs.ts). Padrão seguro: contas existentes ganham '{}' e a
-- leitura aplica os padrões por papel — sem perda. Posição/tamanho
-- das janelas são do computador e não vão para a nuvem.
-- Migration escrita à mão (nuvem desligada; validação pendente).
ALTER TABLE "UserSettings"
  ADD COLUMN IF NOT EXISTS "outputs" JSONB NOT NULL DEFAULT '{}'::jsonb;
