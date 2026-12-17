/**
 * Verificação do banco (Fase 15) — somente leitura.
 *
 * Uso: `npm run db:check` (ou `npm run db:check -- --json`).
 * Lê DATABASE_URL do ambiente/.env do processo (nunca imprime a
 * credencial, só o host), confere:
 * 1. conexão e latência (SELECT 1);
 * 2. tabelas esperadas presentes e contagem de linhas de cada uma;
 * 3. integridade referencial e isolamento (órfãos, item de setlist
 *    de outro dono, comando remoto de outra conta, clientId
 *    duplicado dentro do pai);
 * 4. avisos de limpeza (sessões/códigos expirados).
 *
 * Sai com código 1 se algo estiver errado — serve de conferência
 * depois de `prisma migrate deploy` ao ligar a nuvem
 * (docs/DATABASE.md). Não altera nada no banco.
 */
import {
  EXPECTED_TABLES,
  databaseUrlInfo,
  summarizeIntegrity,
  type IntegrityCheckResult,
} from "../lib/database";
import { getDb, type Db } from "../lib/server/db";

const DELEGATES: Record<(typeof EXPECTED_TABLES)[number], keyof Db> = {
  User: "user",
  Session: "session",
  Church: "church",
  ChurchMember: "churchMember",
  Song: "song",
  Phrase: "phrase",
  Setlist: "setlist",
  SetlistItem: "setlistItem",
  UserSettings: "userSettings",
  SyncState: "syncState",
  SyncOperation: "syncOperation",
  SyncTombstone: "syncTombstone",
  Service: "service",
  ServiceItem: "serviceItem",
  RemotePairingCode: "remotePairingCode",
  RemoteDevice: "remoteDevice",
  RemoteCommand: "remoteCommand",
  RemoteRoom: "remoteRoom",
  FollowRoom: "followRoom",
  AuditLog: "auditLog",
  AccountToken: "accountToken",
  ChurchInvite: "churchInvite",
  RateLimitBucket: "rateLimitBucket",
};

const INTEGRITY_SQL: { name: string; severity: "erro" | "aviso"; sql: string }[] = [
  {
    name: "Frases órfãs (sem música)",
    severity: "erro",
    sql: `SELECT COUNT(*)::int AS count FROM "Phrase" p
          LEFT JOIN "Song" s ON s."id" = p."songId" WHERE s."id" IS NULL`,
  },
  {
    name: "Itens de culto órfãos (sem culto)",
    severity: "erro",
    sql: `SELECT COUNT(*)::int AS count FROM "ServiceItem" i
          LEFT JOIN "Service" s ON s."id" = i."serviceId" WHERE s."id" IS NULL`,
  },
  {
    name: "Músicas/cultos apontando para igreja inexistente",
    severity: "erro",
    sql: `SELECT (
            (SELECT COUNT(*) FROM "Song" s LEFT JOIN "Church" c
               ON c."id" = s."churchId"
              WHERE s."churchId" IS NOT NULL AND c."id" IS NULL)
            +
            (SELECT COUNT(*) FROM "Service" s LEFT JOIN "Church" c
               ON c."id" = s."churchId"
              WHERE s."churchId" IS NOT NULL AND c."id" IS NULL)
          )::int AS count`,
  },
  {
    name: "Item de setlist com música de outro dono (vazamento)",
    severity: "erro",
    sql: `SELECT COUNT(*)::int AS count FROM "SetlistItem" i
          JOIN "Setlist" l ON l."id" = i."setlistId"
          JOIN "Song" s ON s."id" = i."songId"
          WHERE s."userId" <> l."userId"`,
  },
  {
    name: "Comando remoto de conta diferente do dispositivo (vazamento)",
    severity: "erro",
    sql: `SELECT COUNT(*)::int AS count FROM "RemoteCommand" c
          JOIN "RemoteDevice" d ON d."id" = c."deviceId"
          WHERE c."userId" <> d."userId"`,
  },
  {
    name: "clientId de frase duplicado dentro da música",
    severity: "erro",
    sql: `SELECT COUNT(*)::int AS count FROM (
            SELECT 1 FROM "Phrase" GROUP BY "songId", "clientId"
            HAVING COUNT(*) > 1
          ) duplicados`,
  },
  {
    name: "clientId de item duplicado dentro do culto",
    severity: "erro",
    sql: `SELECT COUNT(*)::int AS count FROM (
            SELECT 1 FROM "ServiceItem" GROUP BY "serviceId", "clientId"
            HAVING COUNT(*) > 1
          ) duplicados`,
  },
  {
    name: "Sessões expiradas aguardando limpeza",
    severity: "aviso",
    sql: `SELECT COUNT(*)::int AS count FROM "Session"
          WHERE "expiresAt" < NOW()`,
  },
  {
    name: "Igreja sem nenhum administrador (equipe trancada)",
    severity: "erro",
    sql: `SELECT COUNT(*)::int AS count FROM "Church" c
          WHERE NOT EXISTS (
            SELECT 1 FROM "ChurchMember" m
            WHERE m."churchId" = c."id" AND m."role" = 'administrador'
          )`,
  },
  {
    name: "Tokens de conta/convites usados ou expirados aguardando limpeza",
    severity: "aviso",
    sql: `SELECT (
            (SELECT COUNT(*) FROM "AccountToken"
              WHERE "usedAt" IS NOT NULL OR "expiresAt" < NOW())
            +
            (SELECT COUNT(*) FROM "ChurchInvite"
              WHERE "usedAt" IS NOT NULL OR "revokedAt" IS NOT NULL
                 OR "expiresAt" < NOW())
          )::int AS count`,
  },
  {
    name: "Contas com exclusão agendada vencida aguardando purga (Fase 17)",
    severity: "aviso",
    sql: `SELECT COUNT(*)::int AS count FROM "User"
          WHERE "deletionScheduledFor" IS NOT NULL
            AND "deletionScheduledFor" < NOW()`,
  },
  {
    name: "Baldes de rate limit vencidos aguardando limpeza (Fase 17)",
    severity: "aviso",
    sql: `SELECT COUNT(*)::int AS count FROM "RateLimitBucket"
          WHERE "expiresAt" < NOW() - INTERVAL '1 day'`,
  },
  {
    name: "Códigos de pareamento usados/expirados aguardando limpeza",
    severity: "aviso",
    sql: `SELECT COUNT(*)::int AS count FROM "RemotePairingCode"
          WHERE "usedAt" IS NOT NULL OR "expiresAt" < NOW()`,
  },
];

async function main(): Promise<void> {
  const asJson = process.argv.includes("--json");
  const info = databaseUrlInfo(process.env.DATABASE_URL);
  if (!info.configured || !info.valid) {
    console.error(
      "DATABASE_URL ausente ou inválida. Copie .env.example para .env e preencha (docs/DATABASE.md).",
    );
    process.exit(1);
  }

  const db = await getDb();
  const startedAt = Date.now();
  await db.$queryRaw`SELECT 1`;
  const latencyMs = Date.now() - startedAt;

  const counts: Record<string, number> = {};
  const missingTables: string[] = [];
  for (const table of EXPECTED_TABLES) {
    try {
      const delegate = db[DELEGATES[table]] as Db["user"];
      counts[table] = await delegate.count();
    } catch {
      missingTables.push(table);
    }
  }

  const integrity: IntegrityCheckResult[] = [];
  if (missingTables.length === 0) {
    for (const check of INTEGRITY_SQL) {
      const rows = (await db.$queryRawUnsafe(check.sql)) as {
        count: number;
      }[];
      integrity.push({
        name: check.name,
        severity: check.severity,
        count: Number(rows[0]?.count ?? 0),
      });
    }
  }
  const summary = summarizeIntegrity(integrity);
  const ok = missingTables.length === 0 && summary.ok;

  if (asJson) {
    console.log(
      JSON.stringify(
        {
          ok,
          host: info.host,
          pooled: info.pooled,
          latencyMs,
          counts,
          missingTables,
          integrity,
        },
        null,
        2,
      ),
    );
  } else {
    console.log(`Banco: ${info.host} (${info.pooled ? "pooler" : "direto"})`);
    console.log(`Conexão: ok em ${latencyMs} ms`);
    console.log("\nContagens:");
    for (const table of EXPECTED_TABLES) {
      console.log(
        `  ${table.padEnd(18)} ${missingTables.includes(table) ? "TABELA AUSENTE" : counts[table]}`,
      );
    }
    if (missingTables.length > 0) {
      console.log(
        `\nFaltam tabelas (${missingTables.join(", ")}): rode as migrations com npm run db:migrate.`,
      );
    } else {
      console.log("\nIntegridade:");
      for (const result of integrity) {
        const mark =
          result.count === 0 ? "ok" : result.severity === "erro" ? "ERRO" : "aviso";
        console.log(`  [${mark}] ${result.name}: ${result.count}`);
      }
    }
    console.log(
      ok
        ? "\nVerificação aprovada: banco íntegro e isolado por conta."
        : "\nVerificação REPROVADA: veja os erros acima antes de usar a nuvem.",
    );
  }
  process.exit(ok ? 0 : 1);
}

main().catch((error: unknown) => {
  console.error(
    "Não foi possível verificar o banco:",
    error instanceof Error ? error.message : error,
  );
  process.exit(1);
});
