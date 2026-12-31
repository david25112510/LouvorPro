import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { getDb } from "../lib/server/db";
import { findUserByEmail, registerFailedLogin } from "../lib/server/auth";
import { hotp, totpStep } from "../lib/server/mfa";

const BASE = process.env.LOUVORPRO_TEST_BASE_URL;
const skip = BASE ? false : "sem LOUVORPRO_TEST_BASE_URL (banco/app de teste)";
const password = "senha-de-teste-123";

class Client {
  cookie = "";
  async call(path: string, body?: unknown) {
    const response = await fetch(`${BASE}/api/auth/${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: { "Content-Type": "application/json", Cookie: this.cookie },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const setCookie = response.headers.getSetCookie()[0];
    if (setCookie) this.cookie = setCookie.split(";")[0];
    return { status: response.status, data: await response.json() };
  }
}
async function account() {
  const email = `mfa-${randomUUID()}@teste.local`;
  const owner = new Client();
  assert.equal((await owner.call("register", { email, password, aceitePrivacidade: true })).status, 202);
  assert.equal(owner.cookie, "", "cadastro não abre sessão");
  assert.equal((await owner.call("login", { email, password })).status, 200);
  return { owner, email };
}
async function enabledAccount() {
  const { owner, email } = await account();
  const prepare = await owner.call("mfa", { action: "preparar", password });
  assert.equal(prepare.status, 200);
  assert.equal(typeof prepare.data.secret, "string");
  const secret = prepare.data.secret as string;
  const activationStep = totpStep(Date.now());
  const activationCode = hotp(secret, activationStep);
  const activate = await owner.call("mfa", { action: "ativar", code: activationCode });
  assert.equal(activate.status, 200);
  assert.equal(activate.data.recoveryCodes.length, 10);
  return { owner, email, secret, activationStep, recoveryCodes: activate.data.recoveryCodes as string[] };
}

test("MFA: senha sozinha não reinicia MFA ativo nem expõe outro segredo", { skip }, async () => {
  const { owner, email, secret, recoveryCodes } = await enabledAccount();
  const restart = await owner.call("mfa", { action: "preparar", password });
  assert.equal(restart.status, 409);
  assert.equal(restart.data.secret, undefined);
  const activateAgain = await owner.call("mfa", { action: "ativar", code: hotp(secret, totpStep(Date.now())) });
  assert.equal(activateAgain.status, 409);
  assert.equal(activateAgain.data.recoveryCodes, undefined);
  const missing = await new Client().call("login", { email, password });
  assert.equal(missing.status, 401);
  assert.equal(missing.data.mfaRequired, true);
  assert.equal((await owner.call("mfa", { action: "desativar", password })).status, 401);
  assert.equal((await owner.call("mfa", { action: "desativar", code: recoveryCodes[0] })).status, 401);
  assert.equal((await owner.call("mfa", { action: "desativar", password, code: recoveryCodes[0] })).status, 200);
  assert.equal((await new Client().call("login", { email, password })).status, 200);
});

test("MFA: TOTP e recuperação aceitos uma única vez sob concorrência", { skip }, async () => {
  const { email, secret, activationStep, recoveryCodes } = await enabledAccount();
  const current = hotp(secret, Math.max(totpStep(Date.now()), activationStep + 1));
  for (const code of [current, recoveryCodes[0]]) {
    const clients = [new Client(), new Client()];
    const replies = await Promise.all(clients.map(c => c.call("login", { email, password, mfaCode: code })));
    assert.deepEqual(replies.map(r => r.status).sort(), [200, 401]);
    for (const [i, reply] of replies.entries()) {
      if (reply.status === 401) assert.equal(clients[i].cookie, "");
    }
  }
  assert.equal((await new Client().call("login", { email, password, mfaCode: recoveryCodes[1] })).status, 200);
});

test("MFA: código de recuperação consumido no login não pode desativar MFA", { skip }, async () => {
  const { owner, email, recoveryCodes } = await enabledAccount();
  const code = recoveryCodes[0];
  assert.equal((await new Client().call("login", { email, password, mfaCode: code })).status, 200);
  assert.equal((await owner.call("mfa", { action: "desativar", password, code })).status, 401);
  const disable = { action: "desativar", password, code: recoveryCodes[1] };
  const results = await Promise.all([owner.call("mfa", disable), owner.call("mfa", disable)]);
  assert.equal(results.filter(r => r.status === 200).length, 1);
  assert.ok(results.every(r => [200, 401, 409].includes(r.status)));
});

test("MFA: falhas simultâneas partindo do mesmo snapshot atualizam contador e bloqueio reais", { skip }, async () => {
  const { email } = await account();
  const stale = await findUserByEmail(email);
  assert.ok(stale);
  assert.equal(stale.failedLoginCount, 0);
  const minutes = await Promise.all(Array.from({ length: 8 }, () => registerFailedLogin(stale)));
  assert.deepEqual(minutes.sort((a, b) => a - b), [0, 0, 0, 0, 1, 1, 1, 5]);
  const actual = await findUserByEmail(email);
  assert.equal(actual?.failedLoginCount, 8);
  assert.ok(actual?.lockedUntil && actual.lockedUntil.getTime() >= Date.now() + 4 * 60_000);
  assert.ok([401, 429].includes((await new Client().call("login", { email, password })).status));
});


test("MFA: estado ativo sem segredo legível não libera login só por senha", { skip }, async () => {
  const { email, recoveryCodes } = await enabledAccount();
  const row = await findUserByEmail(email);
  assert.ok(row?.mfaEnabledAt);
  // Simulação restrita à conta criada por este teste no PostgreSQL isolado.
  const db = await getDb();
  await db.user.updateMany({ where: { id: row.id }, data: { mfaSecretEnc: null } });
  const login = await new Client().call("login", { email, password });
  assert.equal(login.status, 401);
  assert.equal(login.data.mfaRequired, true);
  assert.equal((await new Client().call("login", { email, password, mfaCode: recoveryCodes[0] })).status, 200);
});
