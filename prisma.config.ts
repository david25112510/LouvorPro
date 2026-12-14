import { defineConfig } from "prisma/config";

// DIRECT_URL (conexão direta, sem pooler) é a preferida para migrations no
// Neon; DATABASE_URL (com pooler) é a usada pelo app em runtime.
// O valor reserva abaixo só permite `prisma generate` sem banco configurado
// (build local/CI sem segredos) — migrations de verdade exigem as variáveis.
// Guia completo de ativação, backup e verificação: docs/DATABASE.md.
const url =
  process.env.DIRECT_URL ??
  process.env.DATABASE_URL ??
  "postgresql://louvorpro:louvorpro@localhost:5432/louvorpro";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    // Seed SOMENTE de desenvolvimento, com travas no próprio script
    // (recusa produção e banco não-local; ver scripts/seed-dev.ts).
    seed: "tsx scripts/seed-dev.ts",
  },
  datasource: {
    url,
  },
});
