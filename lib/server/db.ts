/**
 * Acesso ao banco (Prisma + PostgreSQL/Neon).
 *
 * O cliente do Prisma é gerado no build (`prisma generate`, ver script
 * `build` no package.json e README). O import é dinâmico e preguiçoso para
 * que o app continue abrindo em modo local — sem DATABASE_URL configurada,
 * as rotas de conta respondem 503 com mensagem amigável e o culto segue
 * funcionando com os dados do navegador.
 */

export interface DbDelegate {
  findUnique: (args: unknown) => Promise<unknown>;
  findFirst: (args: unknown) => Promise<unknown>;
  findMany: (args?: unknown) => Promise<unknown>;
  create: (args: unknown) => Promise<unknown>;
  update: (args: unknown) => Promise<unknown>;
  upsert: (args: unknown) => Promise<unknown>;
  delete: (args: unknown) => Promise<unknown>;
  deleteMany: (args?: unknown) => Promise<unknown>;
  updateMany: (args: unknown) => Promise<unknown>;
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
  // Fase 12: controle remoto (códigos, dispositivos, comandos, sala).
  remotePairingCode: DbDelegate;
  remoteDevice: DbDelegate;
  remoteCommand: DbDelegate;
  remoteRoom: DbDelegate;
  $transaction: <T>(fn: (tx: Db) => Promise<T>) => Promise<T>;
}

export function isDatabaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL);
}

let cached: Db | null = null;

export async function getDb(): Promise<Db> {
  if (cached) return cached;
  const specifier = "@prisma/client";
  const mod = (await import(/* webpackIgnore: true */ specifier)) as unknown as {
    PrismaClient: new () => Db;
  };
  cached = new mod.PrismaClient();
  return cached;
}
