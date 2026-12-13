-- Fase 10 da evolução (Bíblia profissional): dados pessoais bíblicos
-- (favoritos, histórico de projetadas/lidas, marcadores, anotações,
-- listas/planos de leitura, versículo do dia, seleção de tradução e
-- cadastro de traduções importadas) em JSON nas preferências, saneados
-- na leitura (lib/bible-library.ts). Padrão seguro '{}': contas
-- existentes ganham os padrões da Fase 10 sem perda. O texto de uma
-- tradução importada pelo usuário nunca sobe para a nuvem (fica só no
-- navegador do operador, como a mídia local de tema).
-- Migration escrita à mão (nuvem desligada; validação pendente).
ALTER TABLE "UserSettings"
  ADD COLUMN IF NOT EXISTS "bible" JSONB NOT NULL DEFAULT '{}'::jsonb;
