#!/bin/sh
# Backup do banco PostgreSQL do LouvorPro (Fase 15) — somente leitura
# do banco; grava um arquivo .dump local com data/hora.
#
# Uso:
#   DIRECT_URL='postgresql://...' sh scripts/db-dump.sh [pasta]
#
# Regras de segurança:
# - usa a DIRECT_URL (conexão direta, sem pooler) do ambiente; a URL
#   nunca é impressa nem gravada no arquivo de backup;
# - nunca sobrescreve backup existente;
# - o arquivo contém TODOS os dados da nuvem (inclusive hashes de
#   senha/sessão): guarde fora do repositório, com acesso restrito,
#   e nunca commite. Restauração: docs/DATABASE.md.
set -eu

if [ -z "${DIRECT_URL:-}" ]; then
  echo "DIRECT_URL não definida. Veja .env.example e docs/DATABASE.md." >&2
  exit 1
fi
if ! command -v pg_dump >/dev/null 2>&1; then
  echo "pg_dump não encontrado: instale o cliente PostgreSQL (docs/DATABASE.md)." >&2
  exit 1
fi

DEST_DIR="${1:-backups}"
mkdir -p "$DEST_DIR"
STAMP="$(date +%Y%m%d-%H%M%S)"
DEST="$DEST_DIR/louvorpro-$STAMP.dump"
if [ -e "$DEST" ]; then
  echo "Já existe $DEST — backup nunca sobrescreve. Aguarde um segundo e tente de novo." >&2
  exit 1
fi

pg_dump --format=custom --no-owner --no-privileges --file="$DEST" "$DIRECT_URL"
echo "Backup gravado em $DEST"
echo "Guarde fora do repositório e teste a restauração (docs/DATABASE.md)."
