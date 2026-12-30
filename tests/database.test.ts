import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import {
  buildAuditEvent,
  classifyDatabaseError,
  classifyHealth,
  databaseUrlInfo,
  EXPECTED_TABLES,
  paginationMeta,
  parsePaginationParams,
  sanitizeAuditMetadata,
  seedGuard,
  summarizeIntegrity,
} from "../lib/database";

// Fase 15 (banco de dados profissional, D24): lógica pura de
// paginação, erro em linguagem simples, guarda do seed, auditoria
// saneada, health check e consistência schema × migrations. O banco
// real (Neon) continua desligado — nada aqui abre conexão.

test("paginação: sem parâmetros, lista inteira (cliente antigo)", () => {
  const result = parsePaginationParams(new URLSearchParams());
  assert.deepEqual(result, { ok: true, pagination: null });
});

test("paginação: limit/offset válidos com teto de segurança", () => {
  assert.deepEqual(
    parsePaginationParams(new URLSearchParams("limit=50&offset=100")),
    { ok: true, pagination: { limit: 50, offset: 100 } },
  );
  assert.deepEqual(
    parsePaginationParams(new URLSearchParams("limit=99999")),
    { ok: true, pagination: { limit: 500, offset: 0 } },
  );
  assert.deepEqual(parsePaginationParams(new URLSearchParams("offset=20")), {
    ok: true,
    pagination: { limit: 100, offset: 20 },
  });
});

test("paginação: valor inválido é recusado em pt-BR", () => {
  for (const query of ["limit=0", "limit=-1", "limit=abc", "offset=1.5"]) {
    const result = parsePaginationParams(new URLSearchParams(query));
    assert.equal(result.ok, false, query);
    if (!result.ok) assert.match(result.error, /Paginação inválida/);
  }
});

test("paginação: metadados dizem se há próxima página", () => {
  assert.deepEqual(paginationMeta({ limit: 50, offset: 100 }, 320), {
    limit: 50,
    offset: 100,
    total: 320,
    hasMore: true,
  });
  assert.equal(paginationMeta({ limit: 50, offset: 300 }, 320).hasMore, false);
});

test("erro de banco vira linguagem simples sem vazar detalhe interno", () => {
  const unreachable = classifyDatabaseError(
    Object.assign(
      new Error(
        "Can't reach database server at ep-secreto-pooler.aws.neon.tech:5432",
      ),
      { code: "P1001" },
    ),
  );
  assert.equal(unreachable.kind, "indisponivel");
  assert.equal(unreachable.status, 503);
  assert.match(unreachable.message, /modo local/);
  assert.doesNotMatch(unreachable.message, /neon|ep-secreto|5432/);

  assert.equal(
    classifyDatabaseError(Object.assign(new Error("x"), { code: "P2024" }))
      .kind,
    "timeout",
  );
  assert.equal(
    classifyDatabaseError(Object.assign(new Error("x"), { code: "P2002" }))
      .status,
    409,
  );
  assert.equal(
    classifyDatabaseError(Object.assign(new Error("x"), { code: "P2025" }))
      .status,
    404,
  );
  assert.equal(
    classifyDatabaseError(Object.assign(new Error("x"), { code: "P2028" }))
      .kind,
    "transacao",
  );
  assert.equal(classifyDatabaseError(new Error("qualquer")).status, 500);
  assert.equal(classifyDatabaseError(null).kind, "desconhecido");
});

test("DATABASE_URL: host/pooler/ssl sem nunca expor a senha", () => {
  const pooled = databaseUrlInfo(
    "postgresql://usuario:senha-secreta@ep-exemplo-pooler.sa-east-1.aws.neon.tech/louvorpro?sslmode=require",
  );
  assert.equal(pooled.valid, true);
  assert.equal(pooled.pooled, true);
  assert.equal(pooled.ssl, true);
  assert.equal(pooled.local, false);
  assert.doesNotMatch(JSON.stringify(pooled), /senha-secreta|usuario/);

  const direct = databaseUrlInfo(
    "postgresql://usuario:senha@ep-exemplo.sa-east-1.aws.neon.tech/louvorpro?sslmode=require",
  );
  assert.equal(direct.pooled, false);

  assert.equal(
    databaseUrlInfo("postgresql://u:s@localhost:5432/louvorpro_dev").local,
    true,
  );
  assert.equal(databaseUrlInfo(undefined).configured, false);
  assert.equal(databaseUrlInfo("não é url").valid, false);
  assert.equal(databaseUrlInfo("mysql://u:s@host/db").valid, false);
});

test("seed: produção é recusada sem exceção", () => {
  const result = seedGuard({
    NODE_ENV: "production",
    LOUVORPRO_SEED_DEV: "1",
    DATABASE_URL: "postgresql://u:s@localhost:5432/dev",
    SEED_DEV_PASSWORD: "senha-de-teste",
  });
  assert.equal(result.allowed, false);
  assert.match(result.reason, /production/);
});

test("seed: exige confirmação, banco local e senha do ambiente", () => {
  const base = {
    NODE_ENV: "development",
    DATABASE_URL: "postgresql://u:s@localhost:5432/louvorpro_dev",
    SEED_DEV_PASSWORD: "senha-de-teste",
  };
  assert.equal(seedGuard(base).allowed, false); // sem LOUVORPRO_SEED_DEV
  assert.equal(
    seedGuard({ ...base, LOUVORPRO_SEED_DEV: "1" }).allowed,
    true,
  );
  assert.equal(
    seedGuard({
      ...base,
      LOUVORPRO_SEED_DEV: "1",
      SEED_DEV_PASSWORD: "curta",
    }).allowed,
    false,
  );
  assert.equal(
    seedGuard({ ...base, LOUVORPRO_SEED_DEV: "1", DATABASE_URL: undefined })
      .allowed,
    false,
  );
});

test("seed: banco remoto só com trava extra e nome de desenvolvimento", () => {
  const remote = {
    NODE_ENV: "development",
    LOUVORPRO_SEED_DEV: "1",
    SEED_DEV_PASSWORD: "senha-de-teste",
    DATABASE_URL:
      "postgresql://u:s@ep-exemplo.sa-east-1.aws.neon.tech/louvorpro?sslmode=require",
  };
  assert.equal(seedGuard(remote).allowed, false);
  assert.equal(
    seedGuard({ ...remote, LOUVORPRO_SEED_ALLOW_REMOTE_DEV: "1" }).allowed,
    false, // host/banco sem dev/test/staging
  );
  assert.equal(
    seedGuard({
      ...remote,
      LOUVORPRO_SEED_ALLOW_REMOTE_DEV: "1",
      DATABASE_URL:
        "postgresql://u:s@ep-exemplo-dev.sa-east-1.aws.neon.tech/louvorpro_dev?sslmode=require",
    }).allowed,
    true,
  );
});

test("auditoria: metadados sem segredo e com texto cortado", () => {
  const clean = sanitizeAuditMetadata({
    musicas: 42,
    password: "não pode",
    tokenHash: "não pode",
    sessionSecret: "não pode",
    titulo: "x".repeat(500),
    aninhado: { dentro: true },
    lista: ["a", 1, { nao: true }],
  });
  assert.equal(clean.musicas, 42);
  assert.equal("password" in clean, false);
  assert.equal("tokenHash" in clean, false);
  assert.equal("sessionSecret" in clean, false);
  assert.equal((clean.titulo as string).length, 200);
  assert.equal("aninhado" in clean, false);
  assert.deepEqual(clean.lista, ["a", 1]);

  const event = buildAuditEvent({
    userId: "user-1",
    action: "sync.snapshot",
    entity: "SyncState",
    metadata: { versaoServidor: 7 },
  });
  assert.equal(event.churchId, null);
  assert.equal(event.entityId, null);
  assert.deepEqual(event.metadata, { versaoServidor: 7 });
});

test("health check: desligado é válido, mudo é erro", () => {
  assert.deepEqual(classifyHealth({ configured: false, reachable: false }), {
    status: "desligado",
    ok: true,
    httpStatus: 200,
  });
  assert.equal(
    classifyHealth({ configured: true, reachable: true }).status,
    "ok",
  );
  assert.deepEqual(classifyHealth({ configured: true, reachable: false }), {
    status: "erro",
    ok: false,
    httpStatus: 503,
  });
});

test("integridade: erro reprova, aviso só informa", () => {
  const summary = summarizeIntegrity([
    { name: "órfãos", count: 0, severity: "erro" },
    { name: "vazamento", count: 2, severity: "erro" },
    { name: "expirados", count: 5, severity: "aviso" },
  ]);
  assert.equal(summary.ok, false);
  assert.equal(summary.problems.length, 1);
  assert.equal(summary.warnings.length, 1);
  assert.equal(
    summarizeIntegrity([{ name: "expirados", count: 5, severity: "aviso" }])
      .ok,
    true,
  );
});

// ------------------------------------------------- schema × migrations

const schema = readFileSync("prisma/schema.prisma", "utf8");
const migrationDirs = readdirSync("prisma/migrations", {
  withFileTypes: true,
})
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort();
const migrationsSql = migrationDirs
  .map((dir) => readFileSync(`prisma/migrations/${dir}/migration.sql`, "utf8"))
  .join("\n");

test("schema: modelos são exatamente as tabelas esperadas da Fase 17", () => {
  const models = [...schema.matchAll(/^model (\w+) \{/gm)].map((m) => m[1]);
  assert.deepEqual([...models].sort(), [...EXPECTED_TABLES].sort());
});

test("migrations: banco vazio sobe do zero (toda tabela é criada)", () => {
  for (const table of EXPECTED_TABLES) {
    assert.match(
      migrationsSql,
      new RegExp(`CREATE TABLE (IF NOT EXISTS )?"${table}"`),
      `migration criando ${table}`,
    );
  }
  // Histórico ordenado: mantém a migração de cifras/oferta/evento (D37/D39)
  // e aplica por último o novo padrão de entrada sem animação.
  assert.equal(migrationDirs[0], "20261212210000_fase3_conta_nuvem");
  assert.equal(
    migrationDirs[migrationDirs.length - 2],
    "20261230010000_cifras_oferta_evento",
  );
  assert.equal(
    migrationDirs[migrationDirs.length - 1],
    "20261230020000_transicao_manual_padrao",
  );
  const transitionSql = readFileSync(
    "prisma/migrations/20261230020000_transicao_manual_padrao/migration.sql", "utf8",
  );
  assert.match(transitionSql, /ALTER TABLE "UserSettings" ALTER COLUMN "transitionType" SET DEFAULT 'none'/);
  assert.doesNotMatch(transitionSql, /\b(?:UPDATE|DELETE|DROP)\b/i);
  assert.match(schema, /transitionType\s+String\s+@default\("none"\)/);
  assert.deepEqual(migrationDirs, [...migrationDirs].sort());
});

test("schema × migrations: todo índice/unicidade do schema existe no SQL", () => {
  // Nome padrão do Prisma: Modelo_campo1_campo2_idx|_key. Campos com
  // @unique/@id de campo único também viram índice *_key.
  const modelBlocks = [...schema.matchAll(/^model (\w+) \{([\s\S]*?)^\}/gm)];
  for (const [, model, body] of modelBlocks) {
    for (const match of body.matchAll(/@@(index|unique)\(\[([^\]]+)\]\)/g)) {
      const fields = match[2].split(",").map((field) => field.trim());
      const suffix = match[1] === "unique" ? "key" : "idx";
      const name = `${model}_${fields.join("_")}_${suffix}`;
      assert.ok(
        migrationsSql.includes(`"${name}"`),
        `índice ${name} presente nas migrations`,
      );
    }
    for (const match of body.matchAll(/^\s+(\w+)\s+\S+\s+@unique/gm)) {
      const name = `${model}_${match[1]}_key`;
      assert.ok(
        migrationsSql.includes(`"${name}"`),
        `unicidade ${name} presente nas migrations`,
      );
    }
  }
});

test("isolamento: escrita por id interno sempre repete o dono", () => {
  const data = readFileSync("lib/server/data.ts", "utf8");
  const remote = readFileSync("lib/server/remote.ts", "utf8");
  // Nada de update/delete só pelo id interno (sem userId no filtro).
  assert.doesNotMatch(data, /\.(update|delete)\(\{ where: \{ id:/);
  assert.doesNotMatch(remote, /\.update\(\{\s*\n?\s*where: \{ id:/);
  // Toda leitura de lista do usuário carrega o userId da sessão.
  assert.match(data, /where: \{ userId \}/);
});

test("rotas da API: erro de banco passa pela resposta amigável", () => {
  const routeFiles = [
    "app/api/auth/login/route.ts",
    "app/api/auth/register/route.ts",
    "app/api/songs/route.ts",
    "app/api/songs/[id]/route.ts",
    "app/api/setlist/route.ts",
    "app/api/settings/route.ts",
    "app/api/state/route.ts",
    "app/api/remoto/comando/route.ts",
    "app/api/remoto/dispositivos/route.ts",
    "app/api/remoto/dispositivos/[id]/route.ts",
    "app/api/remoto/operador/route.ts",
    "app/api/remoto/pareamento/route.ts",
    "app/api/remoto/parear/route.ts",
    "app/api/remoto/sessao/route.ts",
    // Fase 16: conta completa, igreja/equipe e convites.
    "app/api/auth/confirmar/route.ts",
    "app/api/auth/reenviar-confirmacao/route.ts",
    "app/api/auth/recuperar/route.ts",
    "app/api/auth/redefinir/route.ts",
    "app/api/auth/senha/route.ts",
    "app/api/auth/email/route.ts",
    "app/api/auth/sessoes/route.ts",
    "app/api/auth/sessoes/[id]/route.ts",
    "app/api/auth/sessoes/revogar-todas/route.ts",
    "app/api/igrejas/route.ts",
    "app/api/igrejas/[id]/route.ts",
    "app/api/igrejas/[id]/convites/route.ts",
    "app/api/igrejas/[id]/convites/[inviteId]/route.ts",
    "app/api/igrejas/[id]/membros/[userId]/route.ts",
    "app/api/igrejas/[id]/transferir/route.ts",
    "app/api/igrejas/[id]/biblioteca/route.ts",
    "app/api/igrejas/[id]/biblioteca/[songId]/route.ts",
    "app/api/igrejas/[id]/planos/route.ts",
    "app/api/igrejas/[id]/planos/[serviceId]/route.ts",
    "app/api/convites/aceitar/route.ts",
    "app/api/convites/recusar/route.ts",
  ];
  for (const file of routeFiles) {
    assert.match(
      readFileSync(file, "utf8"),
      /databaseErrorResponse\(error\)/,
      file,
    );
  }
});
