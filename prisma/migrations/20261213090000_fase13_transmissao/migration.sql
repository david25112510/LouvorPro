-- Fase 13 da evolução (transmissão e streaming): configuração da
-- live (modo, lower-third, aviso/espera, áreas seguras) em JSON na
-- preferência do usuário, com padrão seguro — contas existentes
-- migram sem perda e a transmissão nasce no lower-third clássico.
-- A contagem ao vivo é do culto e não sobe; nenhum dado de
-- plataforma de streaming (chave de transmissão etc.) é guardado:
-- a integração com OBS/vMix é por captura de janela/navegador.
-- Migration escrita à mão (nuvem desligada; validação pendente com
-- `prisma migrate deploy` quando o banco for ligado).

ALTER TABLE "UserSettings"
  ADD COLUMN IF NOT EXISTS "stream" JSONB NOT NULL DEFAULT '{}'::jsonb;
