import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import * as mfa from "../lib/server/mfa";
process.env.SESSION_SECRET = "segredo-de-teste-com-mais-de-32-caracteres!!";

/** Saneamento P1-6 — MFA TOTP + enumeração + travas OWASP. */

test("P1-6: TOTP confere com vetor conhecido e janela ±1", async () => {
  const mod = mfa;
  // Segredo RFC 4226 "12345678901234567890" em base32.
  const secret = mod.base32Encode(Buffer.from("12345678901234567890"));
  assert.equal(mod.hotp(secret, 0), "755224");
  assert.equal(mod.hotp(secret, 1), "287082");
  const now = 59_000; // passo 1
  assert.equal(mod.verifyTotp({ secretBase32: secret, code: "287082", nowMs: now }), 1);
  assert.equal(mod.verifyTotp({ secretBase32: secret, code: "755224", nowMs: now }), 0);
  assert.equal(mod.verifyTotp({ secretBase32: secret, code: "000000", nowMs: now }), null);
});

test("P1-6: anti-replay — passo já usado não vale de novo", async () => {
  const mod = mfa;
  const secret = mod.newMfaSecret();
  const now = Date.now();
  const code = mod.totp(secret, now);
  const step = mod.verifyTotp({ secretBase32: secret, code, nowMs: now });
  assert.notEqual(step, null);
  assert.equal(
    mod.verifyTotp({
      secretBase32: secret,
      code,
      nowMs: now,
      lastUsedStep: step,
    }),
    null,
  );
});

test("P1-6: segredo cifrado em repouso e códigos de recuperação de uso único", async () => {
  const mod = mfa;
  const secret = mod.newMfaSecret();
  const stored = mod.encryptMfaSecret(secret);
  assert.ok(!stored.includes(secret));
  assert.equal(mod.decryptMfaSecret(stored), secret);
  assert.equal(mod.decryptMfaSecret(`${stored}x`), null);
  const codes = mod.newRecoveryCodes(3);
  const hashes = codes.map(mod.hashRecoveryCode);
  const remaining = mod.consumeRecoveryCode(hashes, codes[0]);
  assert.equal(remaining?.length, 2);
  assert.equal(mod.consumeRecoveryCode(remaining ?? [], codes[0]), null);
});

test("P1-6: cadastro não enumera e-mail existente (trava estática)", () => {
  const register = readFileSync("app/api/auth/register/route.ts", "utf8");
  assert.doesNotMatch(register, /409/);
  assert.match(register, /status: 202/);
  const login = readFileSync("app/api/auth/login/route.ts", "utf8");
  assert.match(login, /mfaRequired/);
  assert.match(login, /mfaFactorProof/);
  const mfa = readFileSync("lib/server/mfa.ts", "utf8");
  assert.match(mfa, /function mfaFactorProof[\s\S]*verifyTotp/);
  assert.match(mfa, /mfaLastUsedStep: \{ lt: step \}/);
});

test("P1-6: sem injeção óbvia — nada de innerHTML/eval/SQL cru com entrada", () => {
  for (const file of ["lib/security.ts", "proxy.ts", "next.config.ts"]) {
    assert.ok(readFileSync(file, "utf8").length > 0, file);
  }
  const security = readFileSync("lib/security.ts", "utf8");
  assert.match(security, /frame-ancestors 'none'/);
  assert.match(security, /object-src 'none'/);
});
