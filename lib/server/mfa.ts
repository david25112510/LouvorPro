import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";

/**
 * MFA TOTP (Saneamento P1-6) — opt-in, pensado primeiro para
 * administradores de igreja, sem trancar ninguém:
 * - segredo TOTP guardado CIFRADO (AES-256-GCM com chave derivada do
 *   SESSION_SECRET), nunca em claro no banco;
 * - códigos de recuperação de uso único, só como hash;
 * - anti-replay: o passo (step) já usado não vale de novo;
 * - exigência configurável depois (hoje opt-in; quem ativa, usa).
 */

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32Encode(bytes: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) output += BASE32[(value << (5 - bits)) & 31];
  return output;
}

export function base32Decode(text: string): Buffer {
  const clean = text.toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const char of clean) {
    value = (value << 5) | BASE32.indexOf(char);
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

/** HOTP (RFC 4226) — 6 dígitos. */
export function hotp(secretBase32: string, counter: number): string {
  const key = base32Decode(secretBase32);
  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(BigInt(counter));
  const digest = createHmac("sha1", key).update(message).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const code =
    ((digest[offset] & 0x7f) << 24) |
    ((digest[offset + 1] & 0xff) << 16) |
    ((digest[offset + 2] & 0xff) << 8) |
    (digest[offset + 3] & 0xff);
  return String(code % 1_000_000).padStart(6, "0");
}

export function totpStep(nowMs: number): number {
  return Math.floor(nowMs / 30_000);
}

export function totp(secretBase32: string, nowMs: number): string {
  return hotp(secretBase32, totpStep(nowMs));
}

/**
 * Verifica o código com janela ±1 passo e anti-replay: devolve o
 * passo aceito (para gravar) ou null. Passo <= último usado recusa.
 */
export function verifyTotp(input: {
  secretBase32: string;
  code: string;
  nowMs: number;
  lastUsedStep?: number | null;
}): number | null {
  const clean = input.code.replace(/\D/g, "");
  if (clean.length !== 6) return null;
  const step = totpStep(input.nowMs);
  for (const candidate of [step - 1, step, step + 1]) {
    if (input.lastUsedStep != null && candidate <= input.lastUsedStep) continue;
    const expected = hotp(input.secretBase32, candidate);
    const a = Buffer.from(expected);
    const b = Buffer.from(clean);
    if (a.length === b.length && timingSafeEqual(a, b)) return candidate;
  }
  return null;
}

export function newMfaSecret(): string {
  return base32Encode(randomBytes(20));
}

export function otpauthUri(input: {
  secretBase32: string;
  account: string;
  issuer?: string;
}): string {
  const issuer = input.issuer ?? "LouvorPro";
  const label = encodeURIComponent(`${issuer}:${input.account}`);
  return `otpauth://totp/${label}?secret=${input.secretBase32}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}

// ------------------------------------------------- segredo cifrado em repouso

function encryptionKey(): Buffer {
  const secret = process.env.SESSION_SECRET ?? "";
  if (secret.length < 32) {
    throw new Error("SESSION_SECRET ausente ou curta demais (mínimo 32 caracteres).");
  }
  return createHash("sha256").update(`louvorpro-mfa:${secret}`).digest();
}

export function encryptMfaSecret(secretBase32: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const encrypted = Buffer.concat([
    cipher.update(secretBase32, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return [iv, tag, encrypted].map((b) => b.toString("base64url")).join(".");
}

export function decryptMfaSecret(stored: string): string | null {
  try {
    const [iv, tag, encrypted] = stored
      .split(".")
      .map((part) => Buffer.from(part, "base64url"));
    const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([
      decipher.update(encrypted),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    return null;
  }
}

// ------------------------------------------------------ códigos de recuperação

export function newRecoveryCodes(count = 10): string[] {
  return Array.from({ length: count }, () => {
    const raw = randomBytes(5).toString("hex").toUpperCase();
    return `${raw.slice(0, 5)}-${raw.slice(5)}`;
  });
}

export function hashRecoveryCode(code: string): string {
  const secret = process.env.SESSION_SECRET ?? "";
  return createHash("sha256")
    .update(`louvorpro-mfa-recovery:${secret}:${code.trim().toUpperCase()}`)
    .digest("hex");
}

/** Consome um código de recuperação; devolve a lista restante ou null. */
export function consumeRecoveryCode(
  hashes: readonly string[],
  code: string,
): string[] | null {
  const hash = hashRecoveryCode(code);
  const index = hashes.findIndex((candidate) => {
    const a = Buffer.from(candidate);
    const b = Buffer.from(hash);
    return a.length === b.length && timingSafeEqual(a, b);
  });
  if (index < 0) return null;
  return hashes.filter((_, i) => i !== index);
}

/** Estado de segurança lido antes de verificar a senha/código. */
interface MfaAccountState {
  passwordHash: string;
  mfaEnabledAt?: Date | null;
  mfaSecretEnc?: string | null;
  mfaLastUsedStep?: number | null;
  mfaRecoveryHashes?: unknown;
}

/** Compare-and-set: uma prova não autoriza outra configuração de MFA/senha. */
export function mfaAccountWhere(row: MfaAccountState) {
  return {
    passwordHash: row.passwordHash,
    mfaEnabledAt: row.mfaEnabledAt ?? null,
    mfaSecretEnc: row.mfaSecretEnc ?? null,
  };
}

/** A prova só é consumida se a atualização condicional no banco ganhar a corrida. */
export function mfaFactorProof(row: MfaAccountState, code: string, nowMs = Date.now()) {
  if (!row.mfaEnabledAt) return null;
  const secret = row.mfaSecretEnc ? decryptMfaSecret(row.mfaSecretEnc) : null;
  const step = secret ? verifyTotp({
    secretBase32: secret,
    code,
    nowMs,
    lastUsedStep: row.mfaLastUsedStep ?? null,
  }) : null;
  if (step !== null) {
    return {
      where: {
        ...mfaAccountWhere(row),
        OR: [{ mfaLastUsedStep: null }, { mfaLastUsedStep: { lt: step } }],
      },
      data: { mfaLastUsedStep: step },
      recoveryRemaining: null,
    };
  }
  const hashes = Array.isArray(row.mfaRecoveryHashes) &&
    row.mfaRecoveryHashes.every((value): value is string => typeof value === "string")
    ? row.mfaRecoveryHashes : [];
  const remaining = consumeRecoveryCode(hashes, code);
  if (!remaining) return null;
  return {
    where: { ...mfaAccountWhere(row), mfaRecoveryHashes: { equals: hashes } },
    data: { mfaRecoveryHashes: remaining },
    recoveryRemaining: remaining.length,
  };
}
