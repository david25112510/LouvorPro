-- Fase 5 da evolução: biblioteca profissional de louvores.
-- Cadastro completo da música, listas/arranjo/histórico em JSON,
-- favorito/arquivo/lixeira (exclusão suave) e contagem de uso.
-- Colunas novas com padrão seguro: músicas existentes migram sem perda
-- (listas vazias, idioma pt-BR, nada arquivado/excluído, uso zerado).
ALTER TABLE "Song" ADD COLUMN "alternateTitle" TEXT;
ALTER TABLE "Song" ADD COLUMN "composers" JSONB NOT NULL DEFAULT '[]';
ALTER TABLE "Song" ADD COLUMN "album" TEXT;
ALTER TABLE "Song" ADD COLUMN "year" INTEGER;
ALTER TABLE "Song" ADD COLUMN "language" TEXT NOT NULL DEFAULT 'pt-BR';
ALTER TABLE "Song" ADD COLUMN "musicalKey" TEXT;
ALTER TABLE "Song" ADD COLUMN "bpm" INTEGER;
ALTER TABLE "Song" ADD COLUMN "timeSignature" TEXT;
ALTER TABLE "Song" ADD COLUMN "durationSec" INTEGER;
ALTER TABLE "Song" ADD COLUMN "tags" JSONB NOT NULL DEFAULT '[]';
ALTER TABLE "Song" ADD COLUMN "categories" JSONB NOT NULL DEFAULT '[]';
ALTER TABLE "Song" ADD COLUMN "notes" TEXT;
ALTER TABLE "Song" ADD COLUMN "ccli" TEXT;
ALTER TABLE "Song" ADD COLUMN "copyright" TEXT;
ALTER TABLE "Song" ADD COLUMN "lyricsSource" TEXT;
ALTER TABLE "Song" ADD COLUMN "favorite" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Song" ADD COLUMN "archived" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Song" ADD COLUMN "deletedAt" TIMESTAMP(3);
ALTER TABLE "Song" ADD COLUMN "lastUsedAt" TIMESTAMP(3);
ALTER TABLE "Song" ADD COLUMN "useCount" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Song" ADD COLUMN "arrangement" JSONB NOT NULL DEFAULT '[]';
ALTER TABLE "Song" ADD COLUMN "history" JSONB NOT NULL DEFAULT '[]';

-- Slide personalizado (aviso/leitura) dentro da letra.
ALTER TABLE "Phrase" ADD COLUMN "custom" BOOLEAN NOT NULL DEFAULT false;
