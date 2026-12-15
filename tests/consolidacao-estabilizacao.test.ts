import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import test from "node:test";

/**
 * Consolidação da estabilização (missão 2026-12-14): os merges dos
 * PRs empilhados #27–#35 caíram nas branches-base, não na main —
 * só o #26 (remoto) chegou à main. Este guardião impede a regressão
 * silenciosa: schema × migrations em nível de coluna/FK (o teste de
 * database.test.ts cobre tabelas/índices), migrations do saneamento
 * presentes e effect corrigido (GHSA-7589-6fvf-x4pw) no lockfile.
 */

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

function colunasPorTabela(): Map<string, Set<string>> {
  const colunas = new Map<string, Set<string>>();
  const garante = (tabela: string) => {
    if (!colunas.has(tabela)) colunas.set(tabela, new Set());
    return colunas.get(tabela)!;
  };
  for (const match of migrationsSql.matchAll(
    /CREATE TABLE (?:IF NOT EXISTS )?"(\w+)" \(([\s\S]*?)\n\);/g,
  )) {
    for (const linha of match[2].split("\n")) {
      const coluna = linha.match(/^\s+"(\w+)"/);
      if (coluna) garante(match[1]).add(coluna[1]);
    }
  }
  for (const instrucao of migrationsSql.split(";")) {
    const tabela = instrucao.match(/ALTER TABLE "(\w+)"/);
    if (!tabela) continue;
    for (const add of instrucao.matchAll(
      /ADD COLUMN (?:IF NOT EXISTS )?"(\w+)"/g,
    )) {
      garante(tabela[1]).add(add[1]);
    }
    for (const drop of instrucao.matchAll(
      /DROP COLUMN (?:IF EXISTS )?"(\w+)"/g,
    )) {
      garante(tabela[1]).delete(drop[1]);
    }
  }
  return colunas;
}

const ESCALARES = new Set([
  "String",
  "Int",
  "BigInt",
  "Float",
  "Decimal",
  "Boolean",
  "DateTime",
  "Json",
  "Bytes",
]);

test("consolidação: toda coluna escalar do schema existe nas migrations", () => {
  const colunas = colunasPorTabela();
  for (const [, modelo, corpo] of schema.matchAll(
    /^model (\w+) \{([\s\S]*?)^\}/gm,
  )) {
    assert.ok(colunas.has(modelo), `CREATE TABLE de ${modelo}`);
    for (const linha of corpo.split("\n")) {
      const campo = linha.match(/^\s+(\w+)\s+(\w+)(\[\]|\?)?\s*(.*)$/);
      if (!campo || !ESCALARES.has(campo[2])) continue;
      const mapeado = campo[4].match(/@map\("(\w+)"\)/);
      const coluna = mapeado ? mapeado[1] : campo[1];
      assert.ok(
        colunas.get(modelo)!.has(coluna),
        `${modelo}.${coluna} presente nas migrations`,
      );
    }
  }
});

test("consolidação: toda relação do schema tem FK nas migrations", () => {
  for (const [, modelo, corpo] of schema.matchAll(
    /^model (\w+) \{([\s\S]*?)^\}/gm,
  )) {
    for (const fk of corpo.matchAll(/@relation\(fields: \[(\w+)\]/g)) {
      assert.ok(
        migrationsSql.includes(`"${modelo}_${fk[1]}_fkey"`),
        `FK ${modelo}_${fk[1]}_fkey presente`,
      );
    }
  }
});

test("consolidação: migrations do saneamento (sync + MFA) existem e são aditivas", () => {
  for (const dir of [
    "20261215010000_saneamento_sync",
    "20261215020000_saneamento_mfa",
  ]) {
    assert.ok(migrationDirs.includes(dir), `migration ${dir}`);
    const sql = readFileSync(`prisma/migrations/${dir}/migration.sql`, "utf8");
    assert.doesNotMatch(sql, /DROP TABLE|DROP COLUMN|TRUNCATE/i, dir);
  }
  // Unicidades que sustentam idempotência/tombstone e anti-replay MFA.
  assert.match(migrationsSql, /"SyncOperation_userId_operationId_key"/);
  assert.match(
    migrationsSql,
    /"SyncTombstone_userId_entityType_clientId_key"/,
  );
  for (const coluna of [
    "mfaSecretEnc",
    "mfaEnabledAt",
    "mfaRecoveryHashes",
    "mfaLastUsedStep",
  ]) {
    assert.ok(
      migrationsSql.includes(`"${coluna}"`),
      `coluna MFA ${coluna} na migration`,
    );
    assert.ok(schema.includes(coluna), `coluna MFA ${coluna} no schema`);
  }
});

test("consolidação: effect corrigido (GHSA-7589-6fvf-x4pw) via override e lockfile", () => {
  const pkg = JSON.parse(readFileSync("package.json", "utf8"));
  const override = pkg.overrides?.["@prisma/config"]?.effect;
  assert.ok(override, "override escopado @prisma/config → effect existe");
  const [maior, menor, patch] = String(override)
    .replace(/^[^\d]*/, "")
    .split(".")
    .map(Number);
  assert.ok(
    maior > 3 || (maior === 3 && (menor > 22 || (menor === 22 && patch >= 1))),
    `effect ${override} >= 3.22.1 (corrigido)`,
  );
  const lock = readFileSync("package-lock.json", "utf8");
  assert.match(
    lock,
    /"node_modules\/effect": \{\s*\n\s*"version": "3\.22\.\d+"/,
    "lockfile resolve effect 3.22.x",
  );
  assert.doesNotMatch(
    lock,
    /"node_modules\/effect": \{\s*\n\s*"version": "3\.20\.0"/,
    "effect vulnerável 3.20.0 fora do lockfile",
  );
});

test("consolidação: remoto local sem auth continua opt-in explícito", () => {
  const remoto = readFileSync("lib/server/remote.ts", "utf8");
  assert.match(remoto, /LOUVORPRO_REMOTE_LOCAL/);
  assert.doesNotMatch(
    remoto,
    /LOUVORPRO_REMOTE_LOCAL\s*!==\s*["']0["']/,
    "local sem auth não pode ser o padrão",
  );
});

test("consolidação: teto de importação de backup continua antes do parse", () => {
  const backup = readFileSync("lib/backup.ts", "utf8");
  assert.match(backup, /MAX_BACKUP_FILE_CHARS = 25_000_000/);
  const teto = backup.indexOf("input.length > MAX_BACKUP_FILE_CHARS");
  const parse = backup.indexOf("JSON.parse", teto);
  assert.ok(teto > 0 && (parse === -1 || teto < parse));
});

test("consolidação: CI preparado declara jobs obrigatórios (quando presente)", () => {
  // .github/workflows não viaja nos manifests (push 403 — docs/CI.md);
  // quando o David publicar o workflow, este teste passa a guardá-lo.
  const caminho = ".github/workflows/ci.yml";
  if (!existsSync(caminho)) return;
  const ci = readFileSync(caminho, "utf8");
  for (const trecho of [
    "npm ci",
    "db:generate",
    "npm run lint",
    "npm run typecheck",
    "npm test",
    "db:migrate",
    "test:integration",
    "test:e2e",
    "npm audit",
    "npm run build",
    "windows-latest",
    "desktop:build",
    "upload-artifact",
  ]) {
    assert.ok(ci.includes(trecho), `ci.yml contém: ${trecho}`);
  }
});
