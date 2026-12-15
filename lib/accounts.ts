import { z } from "zod";
import { isValidEmailWebhookUrl } from "./security";

/**
 * Contas, igreja/equipe e permissões (Fase 16 da evolução, decisão
 * D25). Lógica pura compartilhada entre servidor, telas e testes —
 * nada aqui abre conexão, envia e-mail nem conhece segredo:
 *
 * - papéis da equipe e a matriz de permissões (a fonte da verdade;
 *   o servidor confere em toda rota, esconder botão não é segurança);
 * - política de senha para senha NOVA (cadastro/troca/redefinição —
 *   o login aceita a senha antiga como ela é, ninguém fica de fora);
 * - tokens de conta (confirmação/recuperação/troca de e-mail) e
 *   convites: validade, expiração e uso único como decisão pura;
 * - bloqueio progressivo de tentativas de login;
 * - leitura da configuração do provedor de e-mail (só variáveis de
 *   ambiente; sem provedor, o app declara o limite e não trava);
 * - nome legível da igreja (slug), código de convite e rótulo
 *   grosseiro do aparelho da sessão (sem IP nem user-agent cru —
 *   minimização LGPD, como no controle remoto da Fase 12).
 *
 * O envio de e-mail em si vive em `lib/server/email.ts` e as rotas
 * em `app/api/auth/*` e `app/api/igrejas/*`. Guia do operador em
 * `docs/USER_GUIDE.md` (conta e equipe) e de configuração do
 * provedor em `docs/DATABASE.md`/`.env.example`.
 */

// ------------------------------------------------------------------ papéis

export const CHURCH_ROLES = [
  "administrador",
  "operador",
  "editor",
  "leitura",
] as const;

export type ChurchRole = (typeof CHURCH_ROLES)[number];

export const CHURCH_ROLE_LABELS: Record<ChurchRole, string> = {
  administrador: "Administrador",
  operador: "Operador",
  editor: "Editor de biblioteca",
  leitura: "Músico / somente leitura",
};

export const CHURCH_ROLE_DESCRIPTIONS: Record<ChurchRole, string> = {
  administrador:
    "Cuida da igreja e da equipe: convida, muda papéis, transfere a administração e pode tudo o que os outros papéis podem.",
  operador:
    "Opera o culto: monta e altera o plano compartilhado e projeta. Não altera a biblioteca da igreja nem a equipe.",
  editor:
    "Cuida da biblioteca compartilhada: cadastra e altera músicas da igreja. Não altera o plano nem a equipe.",
  leitura:
    "Só consulta: vê a biblioteca e o plano compartilhados, sem alterar nada.",
};

export function isChurchRole(value: unknown): value is ChurchRole {
  return (
    typeof value === "string" &&
    (CHURCH_ROLES as readonly string[]).includes(value)
  );
}

/** Papel desconhecido/legado vira o de menor privilégio, nunca mais. */
export function normalizeChurchRole(value: unknown): ChurchRole {
  return isChurchRole(value) ? value : "leitura";
}

// -------------------------------------------------------------- permissões

export const PERMISSIONS = [
  "igreja.ver",
  "igreja.editar",
  "equipe.ver",
  "equipe.convidar",
  "equipe.gerenciar",
  "biblioteca.ver",
  "biblioteca.editar",
  "plano.ver",
  "plano.editar",
  "projecao.operar",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

/**
 * Matriz de permissões da equipe (documentada em SECURITY.md e no
 * guia do operador; testada em tests/accounts.test.ts). Vale para
 * os dados COMPARTILHADOS da igreja: a conta pessoal de cada um
 * continua sendo só dela (dono pode tudo nos próprios dados) e o
 * modo local sem conta não muda. Somente leitura não altera
 * biblioteca nem plano — e o servidor recusa, não só a tela.
 */
export const PERMISSION_MATRIX: Record<ChurchRole, readonly Permission[]> = {
  administrador: PERMISSIONS,
  operador: [
    "igreja.ver",
    "equipe.ver",
    "biblioteca.ver",
    "plano.ver",
    "plano.editar",
    "projecao.operar",
  ],
  editor: ["igreja.ver", "equipe.ver", "biblioteca.ver", "biblioteca.editar", "plano.ver"],
  leitura: ["igreja.ver", "equipe.ver", "biblioteca.ver", "plano.ver"],
};

export function can(role: ChurchRole | null | undefined, permission: Permission): boolean {
  if (!role) return false;
  return PERMISSION_MATRIX[role].includes(permission);
}

/** Permissões do papel, para a tela mostrar o que a pessoa pode. */
export function permissionsOf(role: ChurchRole): Permission[] {
  return [...PERMISSION_MATRIX[role]];
}

// ------------------------------------------------------------------ senha

export const PASSWORD_POLICY = {
  minLength: 10,
  /** Limite do bcrypt: acima disso a senha seria cortada em silêncio. */
  maxLength: 72,
} as const;

const COMMON_PASSWORDS = new Set([
  "1234567890",
  "123456789a",
  "senha12345",
  "password123",
  "louvor1234",
  "igreja1234",
  "qwerty1234",
  "abc1234567",
]);

export type PasswordCheck =
  | { ok: true }
  | { ok: false; error: string };

/**
 * Política para senha NOVA (cadastro, troca e redefinição): pelo
 * menos 10 caracteres com letra e número, sem sequência óbvia.
 * Frase longa com espaços é bem-vinda. O login NÃO usa esta
 * política — conta antiga com senha de 8 continua entrando.
 */
export function checkPasswordPolicy(password: string): PasswordCheck {
  if (password.length < PASSWORD_POLICY.minLength) {
    return {
      ok: false,
      error: `A senha precisa de pelo menos ${PASSWORD_POLICY.minLength} caracteres. Uma frase que só você sabe funciona bem.`,
    };
  }
  if (password.length > PASSWORD_POLICY.maxLength) {
    return {
      ok: false,
      error: `A senha pode ter no máximo ${PASSWORD_POLICY.maxLength} caracteres.`,
    };
  }
  if (!/[a-zA-ZÀ-ÿ]/.test(password) || !/\d/.test(password)) {
    return {
      ok: false,
      error: "A senha precisa misturar letras e números.",
    };
  }
  const normalized = password.toLowerCase().replace(/\s+/g, "");
  if (COMMON_PASSWORDS.has(normalized) || /^(.)\1+$/.test(normalized)) {
    return {
      ok: false,
      error: "Essa senha é fácil demais de adivinhar. Escolha outra.",
    };
  }
  return { ok: true };
}

// ------------------------------------------------------- tokens de conta

export const ACCOUNT_TOKEN_PURPOSES = [
  "confirmar-email",
  "recuperar-senha",
  "trocar-email",
] as const;

export type AccountTokenPurpose = (typeof ACCOUNT_TOKEN_PURPOSES)[number];

/** Validade de cada token (o puro vai no link; no banco, só o hash). */
export const ACCOUNT_TOKEN_TTL_MS: Record<AccountTokenPurpose, number> = {
  "confirmar-email": 48 * 60 * 60 * 1000,
  "recuperar-senha": 60 * 60 * 1000,
  "trocar-email": 48 * 60 * 60 * 1000,
};

export type TokenEvaluation =
  | { status: "valido" }
  | { status: "usado" | "expirado" | "revogado" | "inexistente" };

/**
 * Decisão pura sobre um token/convite guardado: uso único (usado
 * nunca volta a valer), expiração pelo relógio do servidor e
 * revogação explícita. Linha ausente é "inexistente" — a resposta
 * ao usuário é a mesma para todos os casos inválidos, sem vazar
 * qual deles foi.
 */
export function evaluateToken(
  row:
    | {
        expiresAt: Date | string;
        usedAt?: Date | string | null;
        revokedAt?: Date | string | null;
      }
    | null
    | undefined,
  now: Date = new Date(),
): TokenEvaluation {
  if (!row) return { status: "inexistente" };
  if (row.revokedAt) return { status: "revogado" };
  if (row.usedAt) return { status: "usado" };
  const expiresAt =
    row.expiresAt instanceof Date ? row.expiresAt : new Date(row.expiresAt);
  if (Number.isNaN(expiresAt.getTime()) || expiresAt.getTime() <= now.getTime()) {
    return { status: "expirado" };
  }
  return { status: "valido" };
}

export function tokenExpiry(purpose: AccountTokenPurpose, now = new Date()): Date {
  return new Date(now.getTime() + ACCOUNT_TOKEN_TTL_MS[purpose]);
}

// ---------------------------------------------------------------- convites

/** Convite vale 7 dias por padrão; o administrador pode encurtar. */
export const INVITE_DEFAULT_DAYS = 7;
export const INVITE_MAX_DAYS = 30;

/**
 * Alfabeto sem caracteres ambíguos (sem 0/O, 1/I/L) para ditar o
 * código por telefone/WhatsApp, como o pareamento do remoto.
 */
export const INVITE_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const INVITE_CODE_LENGTH = 12;

export function inviteCodeFromBytes(bytes: Uint8Array): string {
  let code = "";
  for (let i = 0; i < INVITE_CODE_LENGTH; i += 1) {
    const byte = bytes[i % bytes.length] ?? 0;
    code += INVITE_CODE_ALPHABET[byte % INVITE_CODE_ALPHABET.length];
  }
  return code;
}

/** Exibição agrupada: "ABCD-EFGH-JKMN". */
export function formatInviteCode(code: string): string {
  const clean = normalizeInviteCode(code);
  return clean.length === INVITE_CODE_LENGTH
    ? `${clean.slice(0, 4)}-${clean.slice(4, 8)}-${clean.slice(8)}`
    : clean;
}

export function normalizeInviteCode(value: unknown): string {
  if (typeof value !== "string") return "";
  return value
    .toUpperCase()
    .replace(/[^A-Z2-9]/g, "")
    .slice(0, INVITE_CODE_LENGTH);
}

export function inviteExpiry(days: number | undefined, now = new Date()): Date {
  const safe =
    typeof days === "number" && Number.isFinite(days)
      ? Math.min(INVITE_MAX_DAYS, Math.max(1, Math.floor(days)))
      : INVITE_DEFAULT_DAYS;
  return new Date(now.getTime() + safe * 24 * 60 * 60 * 1000);
}

// ------------------------------------------------- bloqueio de tentativas

/**
 * Bloqueio progressivo do login: a partir da 5ª falha seguida, a
 * conta espera — 1, 5, 15, 30 e no máximo 60 minutos. Sucesso zera
 * o contador. É defesa em profundidade junto do rate limit por
 * IP+e-mail (memória do processo, limite declarado na Fase 17).
 */
export function lockoutMinutes(failedAttempts: number): number {
  if (failedAttempts < 5) return 0;
  if (failedAttempts < 8) return 1;
  if (failedAttempts < 11) return 5;
  if (failedAttempts < 14) return 15;
  if (failedAttempts < 17) return 30;
  return 60;
}

export function isLocked(
  lockedUntil: Date | string | null | undefined,
  now = new Date(),
): boolean {
  if (!lockedUntil) return false;
  const until = lockedUntil instanceof Date ? lockedUntil : new Date(lockedUntil);
  return !Number.isNaN(until.getTime()) && until.getTime() > now.getTime();
}

// ------------------------------------------------------------- nome/slug

/** "Igreja Central — São Paulo" → "igreja-central-sao-paulo". */
export function slugifyChurchName(name: string): string {
  const slug = name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
  return slug || "igreja";
}

// ------------------------------------------------- provedor de e-mail

export type EmailProviderKind = "resend" | "webhook" | "nenhum";

export interface EmailProviderConfig {
  kind: EmailProviderKind;
  /** Remetente exibido (EMAIL_FROM), quando o provedor usa. */
  from: string | null;
  /** URL pública do app para montar links (APP_URL), sem barra final. */
  appUrl: string | null;
}

/**
 * Lê a configuração do provedor de e-mail das variáveis de
 * ambiente, sem expor segredo nenhum no resultado. Sem provedor
 * completo, `kind` é "nenhum": confirmação/recuperação por e-mail
 * ficam indisponíveis e declaradas — conta e modo local seguem
 * funcionando (ninguém fica trancado fora). Nenhuma conta em
 * serviço é criada pelo app; configurar é passo do David
 * (.env.example + docs/DATABASE.md).
 */
export function emailProviderConfig(
  env: Record<string, string | undefined>,
): EmailProviderConfig {
  const from = env.EMAIL_FROM?.trim() || null;
  const appUrl = env.APP_URL?.trim().replace(/\/+$/, "") || null;
  const provider = env.EMAIL_PROVIDER?.trim().toLowerCase();
  if (provider === "resend" && env.RESEND_API_KEY?.trim() && from) {
    return { kind: "resend", from, appUrl };
  }
  // Webhook só https (http apenas em rede local): a URL recebe
  // links com token de conta — nunca em claro para a internet.
  if (provider === "webhook" && isValidEmailWebhookUrl(env.EMAIL_WEBHOOK_URL)) {
    return { kind: "webhook", from, appUrl };
  }
  // Atalho: só a chave do Resend + remetente já ligam o Resend.
  if (!provider && env.RESEND_API_KEY?.trim() && from) {
    return { kind: "resend", from, appUrl };
  }
  return { kind: "nenhum", from, appUrl };
}

export function emailConfigured(env: Record<string, string | undefined>): boolean {
  return emailProviderConfig(env).kind !== "nenhum";
}

/**
 * A confirmação de e-mail só é EXIGIDA (para criar igreja/convidar)
 * quando há provedor para enviar o link. Sem provedor, exigir
 * trancaria a pessoa fora sem caminho de saída — então o app
 * declara o limite e libera, como o modo local sempre fez.
 */
export function verificationRequired(
  env: Record<string, string | undefined>,
): boolean {
  return emailConfigured(env);
}

// ------------------------------------------- aparelho da sessão (mínimo)

/**
 * Rótulo grosseiro do aparelho a partir do user-agent ("Chrome no
 * Windows", "Safari no iPhone") para a lista de sessões ser
 * reconhecível. O user-agent cru e o IP NÃO são guardados
 * (minimização LGPD); só este rótulo.
 */
export function deviceLabelFromUserAgent(userAgent: string | null | undefined): string {
  const ua = userAgent ?? "";
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /OPR\/|Opera/.test(ua)
      ? "Opera"
      : /Firefox\//.test(ua)
        ? "Firefox"
        : /Chrome\/|Chromium\//.test(ua)
          ? "Chrome"
          : /Safari\//.test(ua)
            ? "Safari"
            : "Navegador";
  const system = /Windows/.test(ua)
    ? "Windows"
    : /iPhone|iPad|iPod/.test(ua)
      ? "iPhone/iPad"
      : /Android/.test(ua)
        ? "Android"
        : /Mac OS X|Macintosh/.test(ua)
          ? "Mac"
          : /Linux/.test(ua)
            ? "Linux"
            : "aparelho desconhecido";
  return `${browser} no ${system}`.slice(0, 60);
}

// ------------------------------------------- dados compartilhados (ids)

/**
 * Música/culto compartilhado da igreja mora na mesma tabela do
 * pessoal, com `churchId` preenchido e o `clientId` prefixado pela
 * igreja. O prefixo mantém a unicidade (userId, clientId) sem
 * colidir com a cópia pessoal de quem cadastrou, e as consultas
 * pessoais filtram `churchId: null` — o snapshot de uma conta
 * nunca apaga nem vaza o que é da igreja (e vice-versa). A tela e
 * a API da igreja enxergam o id sem prefixo.
 */
export function churchClientId(churchId: string, clientId: string): string {
  return `igreja:${churchId}:${clientId}`;
}

export function unprefixChurchClientId(
  churchId: string,
  storedClientId: string,
): string {
  const prefix = `igreja:${churchId}:`;
  return storedClientId.startsWith(prefix)
    ? storedClientId.slice(prefix.length)
    : storedClientId;
}

// ------------------------------------------------------------------ schemas

const emailField = z
  .string()
  .trim()
  .toLowerCase()
  .email("E-mail inválido.")
  .max(254);

const newPasswordField = z
  .string()
  .max(PASSWORD_POLICY.maxLength, "A senha pode ter no máximo 72 caracteres.")
  .superRefine((password, ctx) => {
    const check = checkPasswordPolicy(password);
    if (!check.ok) ctx.addIssue({ code: "custom", message: check.error });
  });

export const registerSchema = z.object({
  name: z.string().trim().max(120).optional(),
  email: emailField,
  password: newPasswordField,
  // Fase 17: aceite da política de privacidade. Opcional no
  // schema para cliente antigo não quebrar; a tela atual exige e
  // o servidor registra quando + versão quando vem.
  aceitePrivacidade: z.boolean().optional(),
});

/** Login aceita a senha como ela é (conta antiga não fica de fora). */
export const loginSchema = z.object({
  email: emailField,
  password: z.string().min(1, "Informe a senha.").max(72),
  // Saneamento P1-6: código MFA (TOTP ou recuperação), quando a
  // conta ativou o segundo fator.
  mfaCode: z.string().trim().max(20).optional(),
});

export const forgotPasswordSchema = z.object({ email: emailField });

export const resetPasswordSchema = z.object({
  token: z.string().trim().min(10).max(200),
  password: newPasswordField,
});

export const confirmTokenSchema = z.object({
  token: z.string().trim().min(10).max(200),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Informe a senha atual.").max(72),
  newPassword: newPasswordField,
});

export const changeEmailSchema = z.object({
  currentPassword: z.string().min(1, "Informe a senha atual.").max(72),
  newEmail: emailField,
});

export const createChurchSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Dê um nome para a igreja.")
    .max(120, "O nome da igreja pode ter no máximo 120 caracteres."),
});

export const renameChurchSchema = createChurchSchema;

export const createInviteSchema = z.object({
  role: z.enum(CHURCH_ROLES, { message: "Papel inválido." }),
  email: emailField.optional(),
  expiresInDays: z.number().int().min(1).max(INVITE_MAX_DAYS).optional(),
});

export const acceptInviteSchema = z.object({
  code: z.string().trim().min(4).max(40),
});

export const memberRoleSchema = z.object({
  role: z.enum(CHURCH_ROLES, { message: "Papel inválido." }),
});

export const transferAdminSchema = z.object({
  userId: z.string().trim().min(1).max(120),
});
