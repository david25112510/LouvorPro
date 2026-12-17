import { databaseUrlInfo } from "../database";

/**
 * Acesso ao banco (Prisma 7 + PostgreSQL/Neon) — Fase 15, D24.
 *
 * O Prisma 7 exige um driver adapter: sem `@prisma/adapter-pg` o
 * `new PrismaClient()` quebra em runtime ao ligar a nuvem (achado
 * da auditoria da Fase 15). O cliente é gerado no build
 * (`prisma generate`) e o import continua dinâmico e preguiçoso
 * para o app abrir em modo local — sem DATABASE_URL, as rotas de
 * conta respondem 503 amigável e o culto segue com os dados do
 * navegador. Os pacotes do banco são externos ao bundle
 * (`serverExternalPackages` no next.config.ts).
 *
 * Pool (serverless): em produção a DATABASE_URL é a do pooler do
 * Neon (host `-pooler`); o pool local é pequeno de propósito
 * (padrão 5, ajustável por DATABASE_POOL_MAX entre 1 e 10) e toda
 * conexão/consulta tem timeout — banco travado vira erro em
 * linguagem simples (lib/database.ts), nunca tela congelada.
 * Migrations usam a conexão direta (DIRECT_URL, prisma.config.ts).
 * Guia completo: docs/DATABASE.md.
 */

export interface DbDelegate {
  findUnique: (args: unknown) => Promise<unknown>;
  findFirst: (args: unknown) => Promise<unknown>;
  findMany: (args?: unknown) => Promise<unknown>;
  create: (args: unknown) => Promise<unknown>;
  createMany: (args: unknown) => Promise<unknown>;
  update: (args: unknown) => Promise<unknown>;
  upsert: (args: unknown) => Promise<unknown>;
  delete: (args: unknown) => Promise<unknown>;
  deleteMany: (args?: unknown) => Promise<unknown>;
  updateMany: (args: unknown) => Promise<unknown>;
  count: (args?: unknown) => Promise<number>;
}

export interface Db {
  user: DbDelegate;
  session: DbDelegate;
  song: DbDelegate;
  phrase: DbDelegate;
  setlist: DbDelegate;
  setlistItem: DbDelegate;
  service: DbDelegate;
  serviceItem: DbDelegate;
  userSettings: DbDelegate;
  syncState: DbDelegate;
  syncOperation: DbDelegate;
  syncTombstone: DbDelegate;
  // Fase 12: controle remoto (códigos, dispositivos, comandos, sala).
  remotePairingCode: DbDelegate;
  remoteDevice: DbDelegate;
  remoteCommand: DbDelegate;
  remoteRoom: DbDelegate;
  // D31: sala pública da letra no celular.
  followRoom: DbDelegate;
  // Fase 15: preparação multi-igreja e auditoria.
  church: DbDelegate;
  churchMember: DbDelegate;
  auditLog: DbDelegate;
  // Fase 16: tokens de conta e convites de equipe.
  accountToken: DbDelegate;
  churchInvite: DbDelegate;
  // Fase 17: rate limit distribuído.
  rateLimitBucket: DbDelegate;
  $transaction: <T>(
    fn: (tx: Db) => Promise<T>,
    options?: { maxWait?: number; timeout?: number },
  ) => Promise<T>;
  $queryRaw: (
    query: TemplateStringsArray,
    ...values: unknown[]
  ) => Promise<unknown>;
  /** Só para scripts de operação com SQL fixo (scripts/db-check.ts). */
  $queryRawUnsafe: (query: string) => Promise<unknown>;
}

/**
 * Transação do snapshot pode gravar a biblioteca inteira: o padrão
 * do Prisma (5 s) estouraria com a latência do Neon e a
 * sincronização falharia no meio. 30 s com espera de 10 s pela
 * conexão, sempre dentro da transação (tudo ou nada).
 */
export const DB_TRANSACTION_OPTIONS = { maxWait: 10_000, timeout: 30_000 };

export function isDatabaseConfigured(): boolean {
  return databaseUrlInfo(process.env.DATABASE_URL).valid;
}

function poolMax(): number {
  const parsed = Number(process.env.DATABASE_POOL_MAX);
  if (!Number.isInteger(parsed)) return 5;
  return Math.min(10, Math.max(1, parsed));
}

// Cache no globalThis: reaproveita cliente/pool entre invocações
// serverless e entre recargas do `next dev` (sem vazar conexão).
const globalForDb = globalThis as typeof globalThis & {
  __louvorproDb?: Db;
  __louvorproDbPromise?: Promise<Db>;
};

export async function getDb(): Promise<Db> {
  if (globalForDb.__louvorproDb) return globalForDb.__louvorproDb;
  globalForDb.__louvorproDbPromise ??= (async () => {
    const connectionString = process.env.DATABASE_URL;
    if (!databaseUrlInfo(connectionString).valid) {
      throw new Error(
        "DATABASE_URL ausente ou inválida. Veja .env.example e docs/DATABASE.md.",
      );
    }
    // Cast porque os tipos do cliente só existem depois do
    // `prisma generate` (build); sem banco, o typecheck local segue.
    const [clientModule, { PrismaPg }] = await Promise.all([
      import("@prisma/client") as unknown as Promise<{
        PrismaClient: new (options: { adapter: unknown }) => unknown;
      }>,
      import("@prisma/adapter-pg"),
    ]);
    const { PrismaClient } = clientModule;
    const adapter = new PrismaPg({
      connectionString,
      max: poolMax(),
      connectionTimeoutMillis: 5_000,
      idleTimeoutMillis: 30_000,
      // Nenhuma consulta pode pendurar o culto: 20 s por comando.
      options: "-c statement_timeout=20000",
    });
    const client = new PrismaClient({ adapter }) as unknown as Db;
    globalForDb.__louvorproDb = client;
    return client;
  })();
  try {
    return await globalForDb.__louvorproDbPromise;
  } catch (error) {
    // Falha ao nascer não fica cacheada: próxima tentativa pode dar certo.
    globalForDb.__louvorproDbPromise = undefined;
    throw error;
  }
}
