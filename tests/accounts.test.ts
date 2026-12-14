import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  can,
  checkPasswordPolicy,
  churchClientId,
  deviceLabelFromUserAgent,
  emailProviderConfig,
  evaluateToken,
  formatInviteCode,
  inviteCodeFromBytes,
  inviteExpiry,
  isLocked,
  lockoutMinutes,
  loginSchema,
  normalizeChurchRole,
  normalizeInviteCode,
  PERMISSION_MATRIX,
  PERMISSIONS,
  registerSchema,
  slugifyChurchName,
  tokenExpiry,
  unprefixChurchClientId,
  verificationRequired,
} from "../lib/accounts";

// Fase 16 (autenticação, contas e permissões, D25): lógica pura
// da matriz de papéis, tokens de uso único, convites, política de
// senha, bloqueio progressivo, provedor de e-mail e isolamento
// pessoal × igreja. Nuvem e e-mail reais dependem da configuração
// do David — nada aqui abre conexão.

test("matriz: administrador pode tudo; leitura não altera nada", () => {
  for (const permission of PERMISSIONS) {
    assert.equal(can("administrador", permission), true, permission);
  }
  assert.equal(can("leitura", "biblioteca.ver"), true);
  assert.equal(can("leitura", "plano.ver"), true);
  assert.equal(can("leitura", "biblioteca.editar"), false);
  assert.equal(can("leitura", "plano.editar"), false);
  assert.equal(can("leitura", "equipe.convidar"), false);
  assert.equal(can("leitura", "projecao.operar"), false);
});

test("matriz: operador opera o plano, editor cuida da biblioteca", () => {
  assert.equal(can("operador", "plano.editar"), true);
  assert.equal(can("operador", "projecao.operar"), true);
  assert.equal(can("operador", "biblioteca.editar"), false);
  assert.equal(can("operador", "equipe.gerenciar"), false);
  assert.equal(can("editor", "biblioteca.editar"), true);
  assert.equal(can("editor", "plano.editar"), false);
  assert.equal(can("editor", "equipe.convidar"), false);
  // Sem vínculo, nenhuma permissão (isolamento entre igrejas).
  assert.equal(can(null, "igreja.ver"), false);
  assert.equal(can(undefined, "biblioteca.ver"), false);
});

test("matriz: nenhum papel além do administrador gerencia a equipe", () => {
  for (const role of ["operador", "editor", "leitura"] as const) {
    assert.equal(can(role, "equipe.gerenciar"), false, role);
    assert.equal(can(role, "igreja.editar"), false, role);
  }
  assert.deepEqual(
    Object.keys(PERMISSION_MATRIX).sort(),
    ["administrador", "editor", "leitura", "operador"],
  );
});

test("papel desconhecido/legado vira somente leitura, nunca mais", () => {
  assert.equal(normalizeChurchRole("administrador"), "administrador");
  assert.equal(normalizeChurchRole("dono"), "leitura");
  assert.equal(normalizeChurchRole(null), "leitura");
  assert.equal(normalizeChurchRole(42), "leitura");
});

test("senha nova: política razoável com frase bem-vinda", () => {
  assert.equal(checkPasswordPolicy("louvor2026domingo").ok, true);
  assert.equal(checkPasswordPolicy("minha frase 7 secreta").ok, true);
  assert.equal(checkPasswordPolicy("curta1").ok, false);
  assert.equal(checkPasswordPolicy("somentesemnumero").ok, false);
  assert.equal(checkPasswordPolicy("12345678901").ok, false);
  assert.equal(checkPasswordPolicy("senha12345").ok, false);
  assert.equal(checkPasswordPolicy("a".repeat(80) + "1").ok, false);
});

test("login aceita a senha antiga; cadastro exige a política nova", () => {
  // Conta anterior à Fase 16 com senha de 8 caracteres continua entrando.
  assert.equal(
    loginSchema.safeParse({ email: "a@igreja.org", password: "antiga12" }).success,
    true,
  );
  assert.equal(
    registerSchema.safeParse({ email: "a@igreja.org", password: "antiga12" }).success,
    false,
  );
  assert.equal(
    registerSchema.safeParse({
      email: "a@igreja.org",
      password: "louvor2026domingo",
    }).success,
    true,
  );
});

test("token: uso único, expiração e revogação decidem sem vazar", () => {
  const now = new Date("2026-12-13T12:00:00Z");
  const future = new Date("2026-12-14T12:00:00Z");
  const past = new Date("2026-12-12T12:00:00Z");
  assert.equal(evaluateToken({ expiresAt: future }, now).status, "valido");
  assert.equal(
    evaluateToken({ expiresAt: future, usedAt: now }, now).status,
    "usado",
  );
  assert.equal(evaluateToken({ expiresAt: past }, now).status, "expirado");
  assert.equal(
    evaluateToken({ expiresAt: future, revokedAt: now }, now).status,
    "revogado",
  );
  assert.equal(evaluateToken(null, now).status, "inexistente");
  // Expira exatamente agora = já não vale.
  assert.equal(evaluateToken({ expiresAt: now }, now).status, "expirado");
});

test("token: validade por tipo (recuperação é a mais curta)", () => {
  const now = new Date("2026-12-13T12:00:00Z");
  assert.equal(
    tokenExpiry("recuperar-senha", now).getTime() - now.getTime(),
    60 * 60 * 1000,
  );
  assert.equal(
    tokenExpiry("confirmar-email", now).getTime() - now.getTime(),
    48 * 60 * 60 * 1000,
  );
  assert.equal(
    tokenExpiry("trocar-email", now).getTime() - now.getTime(),
    48 * 60 * 60 * 1000,
  );
});

test("convite: código sem ambíguos, agrupado e normalizado", () => {
  const code = inviteCodeFromBytes(new Uint8Array(24).fill(7));
  assert.equal(code.length, 12);
  assert.doesNotMatch(code, /[01ILO]/);
  assert.equal(formatInviteCode(code).split("-").length, 3);
  assert.equal(normalizeInviteCode(" abcd-efgh-jkmn "), "ABCDEFGHJKMN");
  assert.equal(normalizeInviteCode(null), "");
  const now = new Date("2026-12-13T12:00:00Z");
  assert.equal(
    inviteExpiry(undefined, now).getTime() - now.getTime(),
    7 * 24 * 60 * 60 * 1000,
  );
  // Teto de 30 dias mesmo pedindo mais.
  assert.equal(
    inviteExpiry(365, now).getTime() - now.getTime(),
    30 * 24 * 60 * 60 * 1000,
  );
});

test("bloqueio progressivo: espera cresce e tem teto", () => {
  assert.equal(lockoutMinutes(0), 0);
  assert.equal(lockoutMinutes(4), 0);
  assert.equal(lockoutMinutes(5), 1);
  assert.equal(lockoutMinutes(8), 5);
  assert.equal(lockoutMinutes(11), 15);
  assert.equal(lockoutMinutes(14), 30);
  assert.equal(lockoutMinutes(17), 60);
  assert.equal(lockoutMinutes(500), 60);
  const now = new Date("2026-12-13T12:00:00Z");
  assert.equal(isLocked(new Date(now.getTime() + 1000), now), true);
  assert.equal(isLocked(new Date(now.getTime() - 1000), now), false);
  assert.equal(isLocked(null, now), false);
});

test("slug da igreja: legível, sem acento e nunca vazio", () => {
  assert.equal(slugifyChurchName("Igreja Central — São Paulo"), "igreja-central-sao-paulo");
  assert.equal(slugifyChurchName("  Assembleia de Deus  "), "assembleia-de-deus");
  assert.equal(slugifyChurchName("!!!"), "igreja");
});

test("provedor de e-mail: sem configuração, nenhum — e nada trava", () => {
  assert.equal(emailProviderConfig({}).kind, "nenhum");
  assert.equal(verificationRequired({}), false);
  assert.equal(
    emailProviderConfig({
      EMAIL_PROVIDER: "resend",
      RESEND_API_KEY: "chave",
      EMAIL_FROM: "LouvorPro <conta@igreja.org>",
    }).kind,
    "resend",
  );
  // Provedor pela metade não liga: falta o remetente.
  assert.equal(
    emailProviderConfig({ EMAIL_PROVIDER: "resend", RESEND_API_KEY: "chave" }).kind,
    "nenhum",
  );
  assert.equal(
    emailProviderConfig({
      EMAIL_PROVIDER: "webhook",
      EMAIL_WEBHOOK_URL: "https://exemplo.org/email",
    }).kind,
    "webhook",
  );
  assert.equal(
    verificationRequired({
      EMAIL_PROVIDER: "webhook",
      EMAIL_WEBHOOK_URL: "https://exemplo.org/email",
    }),
    true,
  );
  // O resultado nunca carrega a chave.
  const config = emailProviderConfig({
    RESEND_API_KEY: "chave-secreta",
    EMAIL_FROM: "a@igreja.org",
    APP_URL: "https://louvor.exemplo.org/",
  });
  assert.equal(config.kind, "resend");
  assert.equal(config.appUrl, "https://louvor.exemplo.org");
  assert.doesNotMatch(JSON.stringify(config), /chave-secreta/);
});

test("aparelho da sessão: rótulo grosseiro, sem user-agent cru", () => {
  assert.equal(
    deviceLabelFromUserAgent(
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0 Safari/537.36",
    ),
    "Chrome no Windows",
  );
  assert.equal(
    deviceLabelFromUserAgent(
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1",
    ),
    "Safari no iPhone/iPad",
  );
  assert.equal(deviceLabelFromUserAgent(null), "Navegador no aparelho desconhecido");
  assert.equal(deviceLabelFromUserAgent(""), "Navegador no aparelho desconhecido");
});

test("id compartilhado: prefixo da igreja ida e volta sem colidir", () => {
  const stored = churchClientId("igreja-1", "musica-abc");
  assert.equal(stored, "igreja:igreja-1:musica-abc");
  assert.equal(unprefixChurchClientId("igreja-1", stored), "musica-abc");
  // Id de outra igreja não é desprefizado por engano.
  assert.equal(unprefixChurchClientId("igreja-2", stored), stored);
  assert.equal(unprefixChurchClientId("igreja-1", "musica-abc"), "musica-abc");
});

// ------------------------------------------- isolamento no código-fonte

test("isolamento: snapshot pessoal filtra churchId nulo", () => {
  const data = readFileSync("lib/server/data.ts", "utf8");
  // Biblioteca/plano pessoais e a substituição do snapshot nunca
  // enxergam linhas da igreja (senão sincronizar apagaria o
  // compartilhado ou vazaria para a conta).
  assert.match(data, /where: \{ userId, churchId: null \}/);
  assert.match(data, /where: \{ id: \{ in: removedIds \}, userId, churchId: null \}/);
  // Escrita compartilhada repete a igreja no filtro.
  assert.match(data, /where: \{ id: existing\.id, churchId \}/);
});

test("permissões: toda rota de igreja confere o papel no servidor", () => {
  const routes: [string, string][] = [
    ["app/api/igrejas/[id]/route.ts", "igreja.ver"],
    ["app/api/igrejas/[id]/convites/route.ts", "equipe.convidar"],
    ["app/api/igrejas/[id]/membros/[userId]/route.ts", "equipe.gerenciar"],
    ["app/api/igrejas/[id]/transferir/route.ts", "equipe.gerenciar"],
    ["app/api/igrejas/[id]/biblioteca/route.ts", "biblioteca.editar"],
    ["app/api/igrejas/[id]/planos/route.ts", "plano.editar"],
  ];
  for (const [file, permission] of routes) {
    const source = readFileSync(file, "utf8");
    assert.match(source, /requireChurchPermission/, file);
    assert.ok(source.includes(`"${permission}"`), `${file} confere ${permission}`);
  }
  // Leitura compartilhada também exige vínculo (não é pública).
  assert.ok(
    readFileSync("app/api/igrejas/[id]/biblioteca/route.ts", "utf8").includes(
      '"biblioteca.ver"',
    ),
  );
  assert.ok(
    readFileSync("app/api/igrejas/[id]/planos/route.ts", "utf8").includes(
      '"plano.ver"',
    ),
  );
});

test("segredos: token/convite/sessão só como hash no banco", () => {
  const auth = readFileSync("lib/server/auth.ts", "utf8");
  const churches = readFileSync("lib/server/churches.ts", "utf8");
  assert.match(auth, /tokenHash: hashSecretValue\(token\)/);
  assert.match(churches, /codeHash: hashSecretValue\(code\)/);
  // Cookie da sessão continua httpOnly + sameSite + secure em produção.
  assert.match(auth, /httpOnly: true/);
  assert.match(auth, /sameSite: "lax"/);
  assert.match(auth, /secure: process\.env\.NODE_ENV === "production"/);
});

test("contas existentes: migration nasce verificada, sem trancar ninguém", () => {
  const migration = readFileSync(
    "prisma/migrations/20261213120000_fase16_contas_permissoes/migration.sql",
    "utf8",
  );
  assert.match(
    migration,
    /UPDATE "User" SET "emailVerifiedAt" = "createdAt"/,
  );
  // Aditiva: nenhum DROP de tabela/coluna.
  assert.doesNotMatch(migration, /DROP TABLE|DROP COLUMN/);
});
