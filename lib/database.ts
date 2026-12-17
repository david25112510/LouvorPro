/**
 * Banco de dados profissional (Fase 15 da evolução, decisão D24).
 *
 * Lógica pura compartilhada entre servidor, scripts de operação
 * (`scripts/db-check.ts`, `scripts/seed-dev.ts`) e testes — nada aqui
 * abre conexão nem conhece segredo:
 *
 * - paginação das listas que crescem (biblioteca de músicas);
 * - tradução de erro de banco para pt-BR simples, sem vazar detalhe
 *   interno (host, SQL, credencial) para o operador;
 * - leitura segura da DATABASE_URL (host/pooler, nunca a senha);
 * - guarda do seed: só desenvolvimento, nunca produção;
 * - evento de auditoria saneado (sem senha/token/hash);
 * - resumo de integridade e classificação do health check.
 *
 * O guia completo (Neon, Vercel, migrations, backup) está em
 * `docs/DATABASE.md`.
 */

// ---------------------------------------------------------------- paginação

export interface Pagination {
  limit: number;
  offset: number;
}

export const PAGINATION_LIMITS = {
  /** Sem `limit` na URL, a lista vem inteira (cliente antigo). */
  defaultLimit: 100,
  maxLimit: 500,
} as const;

export type PaginationResult =
  | { ok: true; pagination: Pagination | null }
  | { ok: false; error: string };

/**
 * Lê `?limit=&offset=` de uma lista. Sem nenhum dos dois, devolve
 * `pagination: null` — comportamento anterior (lista inteira), para
 * cliente antigo não quebrar. Com qualquer um, aplica teto de
 * segurança e rejeita valor inválido com mensagem em pt-BR.
 */
export function parsePaginationParams(
  params: URLSearchParams,
): PaginationResult {
  const rawLimit = params.get("limit");
  const rawOffset = params.get("offset");
  if (rawLimit === null && rawOffset === null) {
    return { ok: true, pagination: null };
  }
  const parse = (raw: string | null, fallback: number): number | null => {
    if (raw === null) return fallback;
    if (!/^\d+$/.test(raw.trim())) return null;
    const value = Number(raw);
    return Number.isSafeInteger(value) ? value : null;
  };
  const limit = parse(rawLimit, PAGINATION_LIMITS.defaultLimit);
  const offset = parse(rawOffset, 0);
  if (limit === null || offset === null || limit < 1) {
    return {
      ok: false,
      error:
        "Paginação inválida: use limit (1 a 500) e offset (0 ou maior), só números inteiros.",
    };
  }
  return {
    ok: true,
    pagination: {
      limit: Math.min(limit, PAGINATION_LIMITS.maxLimit),
      offset,
    },
  };
}

export interface PaginationMeta extends Pagination {
  total: number;
  hasMore: boolean;
}

export function paginationMeta(
  pagination: Pagination,
  total: number,
): PaginationMeta {
  return {
    ...pagination,
    total,
    hasMore: pagination.offset + pagination.limit < total,
  };
}

// ------------------------------------------------------- erros em linguagem simples

export type DatabaseErrorKind =
  | "indisponivel"
  | "timeout"
  | "unicidade"
  | "nao-encontrado"
  | "transacao"
  | "desconhecido";

export interface ClassifiedDatabaseError {
  kind: DatabaseErrorKind;
  status: number;
  /** Mensagem para o operador: simples, sem detalhe interno. */
  message: string;
}

const ERROR_MESSAGES: Record<DatabaseErrorKind, { status: number; message: string }> = {
  indisponivel: {
    status: 503,
    message:
      "A nuvem está indisponível agora (o banco não respondeu). O app continua funcionando em modo local; tente sincronizar de novo daqui a pouco.",
  },
  timeout: {
    status: 503,
    message:
      "A nuvem demorou demais para responder. O app continua funcionando em modo local; tente de novo daqui a pouco.",
  },
  unicidade: {
    status: 409,
    message:
      "Este registro já existe na nuvem (conflito de unicidade). Atualize a página e tente de novo.",
  },
  "nao-encontrado": {
    status: 404,
    message: "Registro não encontrado na nuvem. Atualize a página e tente de novo.",
  },
  transacao: {
    status: 503,
    message:
      "A sincronização com a nuvem foi interrompida no meio e nada foi gravado pela metade. Tente de novo; se repetir, sincronize com menos alterações de uma vez.",
  },
  desconhecido: {
    status: 500,
    message:
      "Algo deu errado ao falar com a nuvem. O app continua funcionando em modo local; tente de novo daqui a pouco.",
  },
};

/**
 * Classifica um erro de banco (códigos do Prisma Pxxxx e erros de
 * rede do driver `pg`) sem expor a mensagem original — ela pode
 * conter host, usuário ou trecho de SQL.
 */
export function classifyDatabaseError(error: unknown): ClassifiedDatabaseError {
  const code =
    error && typeof error === "object" && "code" in error
      ? String((error as { code: unknown }).code)
      : "";
  const rawMessage = error instanceof Error ? error.message : "";
  let kind: DatabaseErrorKind = "desconhecido";
  if (["P1000", "P1001", "P1017", "ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN"].includes(code)) {
    kind = "indisponivel";
  } else if (["P1002", "P1008", "P2024", "ETIMEDOUT", "ECONNRESET"].includes(code)) {
    kind = "timeout";
  } else if (code === "P2002") {
    kind = "unicidade";
  } else if (code === "P2025") {
    kind = "nao-encontrado";
  } else if (code === "P2028" || code === "P2034") {
    kind = "transacao";
  } else if (/timed out|timeout/i.test(rawMessage)) {
    kind = "timeout";
  } else if (/can't reach database|connection.*(closed|terminated|refused)/i.test(rawMessage)) {
    kind = "indisponivel";
  } else if (/unique constraint/i.test(rawMessage)) {
    kind = "unicidade";
  }
  return { kind, ...ERROR_MESSAGES[kind] };
}

// ------------------------------------------------- DATABASE_URL sem segredo

export interface DatabaseUrlInfo {
  configured: boolean;
  valid: boolean;
  /** Host sem usuário/senha (seguro para log e health check). */
  host: string | null;
  database: string | null;
  /** Conexão via pooler (Neon `-pooler` ou `pgbouncer=true`). */
  pooled: boolean;
  ssl: boolean;
  local: boolean;
}

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

export function databaseUrlInfo(url: string | undefined | null): DatabaseUrlInfo {
  const empty: DatabaseUrlInfo = {
    configured: false,
    valid: false,
    host: null,
    database: null,
    pooled: false,
    ssl: false,
    local: false,
  };
  if (!url || !url.trim()) return empty;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "postgresql:" && parsed.protocol !== "postgres:") {
      return { ...empty, configured: true };
    }
    const host = parsed.hostname;
    return {
      configured: true,
      valid: true,
      host,
      database: parsed.pathname.replace(/^\//, "") || null,
      pooled:
        host.includes("-pooler") ||
        parsed.searchParams.get("pgbouncer") === "true",
      ssl: parsed.searchParams.get("sslmode") === "require",
      local: LOCAL_HOSTS.has(host),
    };
  } catch {
    return { ...empty, configured: true };
  }
}

// ---------------------------------------------------------------- guarda do seed

export interface SeedGuardResult {
  allowed: boolean;
  reason: string;
}

/**
 * O seed é SOMENTE de desenvolvimento. Todas as travas precisam
 * passar; qualquer dúvida, recusa:
 *
 * 1. `NODE_ENV=production` — nunca, sem exceção;
 * 2. confirmação explícita `LOUVORPRO_SEED_DEV=1`;
 * 3. `DATABASE_URL` presente e válida;
 * 4. banco local (localhost) — ou, para branch de desenvolvimento do
 *    Neon, `LOUVORPRO_SEED_ALLOW_REMOTE_DEV=1` E host/banco com
 *    `dev`, `test` ou `staging` no nome;
 * 5. senha do usuário de desenvolvimento vinda do ambiente
 *    (`SEED_DEV_PASSWORD`, mínimo 8) — nenhuma credencial no código.
 */
export function seedGuard(env: Record<string, string | undefined>): SeedGuardResult {
  if (env.NODE_ENV === "production") {
    return {
      allowed: false,
      reason: "Seed recusado: NODE_ENV=production. Seed é só de desenvolvimento.",
    };
  }
  if (env.LOUVORPRO_SEED_DEV !== "1") {
    return {
      allowed: false,
      reason:
        "Seed recusado: defina LOUVORPRO_SEED_DEV=1 para confirmar que é ambiente de desenvolvimento.",
    };
  }
  const info = databaseUrlInfo(env.DATABASE_URL);
  if (!info.configured || !info.valid) {
    return {
      allowed: false,
      reason: "Seed recusado: DATABASE_URL ausente ou inválida (veja .env.example).",
    };
  }
  if (!info.local) {
    const nameHintsDev = /dev|test|staging/i.test(
      `${info.host ?? ""}/${info.database ?? ""}`,
    );
    if (env.LOUVORPRO_SEED_ALLOW_REMOTE_DEV !== "1" || !nameHintsDev) {
      return {
        allowed: false,
        reason:
          "Seed recusado: o banco não é local. Para uma branch de desenvolvimento do Neon, o host/banco precisa conter dev/test/staging e LOUVORPRO_SEED_ALLOW_REMOTE_DEV=1 precisa estar definido.",
      };
    }
  }
  if (!env.SEED_DEV_PASSWORD || env.SEED_DEV_PASSWORD.length < 8) {
    return {
      allowed: false,
      reason:
        "Seed recusado: defina SEED_DEV_PASSWORD (mínimo 8 caracteres) — nenhuma senha fica no código.",
    };
  }
  return { allowed: true, reason: "Ambiente de desenvolvimento confirmado." };
}

// ------------------------------------------------------------------ auditoria

export interface AuditEvent {
  userId: string | null;
  churchId: string | null;
  action: string;
  entity: string;
  entityId: string | null;
  metadata: Record<string, unknown>;
}

const SENSITIVE_KEY = /password|senha|token|secret|hash|cookie|authorization/i;

/** Remove segredos e corta textos longos antes de gravar auditoria. */
export function sanitizeAuditMetadata(
  metadata: Record<string, unknown> | undefined,
): Record<string, unknown> {
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(metadata ?? {})) {
    if (SENSITIVE_KEY.test(key)) continue;
    if (typeof value === "string") {
      clean[key] = value.slice(0, 200);
    } else if (
      typeof value === "number" ||
      typeof value === "boolean" ||
      value === null
    ) {
      clean[key] = value;
    } else if (Array.isArray(value)) {
      clean[key] = value
        .filter(
          (item) =>
            typeof item === "string" ||
            typeof item === "number" ||
            typeof item === "boolean",
        )
        .slice(0, 20)
        .map((item) => (typeof item === "string" ? item.slice(0, 200) : item));
    }
    // Objetos aninhados ficam de fora: auditoria guarda fato simples.
  }
  return clean;
}

export function buildAuditEvent(input: {
  userId?: string | null;
  churchId?: string | null;
  action: string;
  entity: string;
  entityId?: string | null;
  metadata?: Record<string, unknown>;
}): AuditEvent {
  return {
    userId: input.userId ?? null,
    churchId: input.churchId ?? null,
    action: input.action.slice(0, 80),
    entity: input.entity.slice(0, 80),
    entityId: input.entityId ? input.entityId.slice(0, 120) : null,
    metadata: sanitizeAuditMetadata(input.metadata),
  };
}

// ------------------------------------------------------- health check e integridade

export type DatabaseHealthStatus = "desligado" | "ok" | "erro";

export function classifyHealth(input: {
  configured: boolean;
  reachable: boolean;
}): { status: DatabaseHealthStatus; ok: boolean; httpStatus: number } {
  if (!input.configured) {
    // Nuvem desligada é estado válido: o app roda em modo local.
    return { status: "desligado", ok: true, httpStatus: 200 };
  }
  if (input.reachable) return { status: "ok", ok: true, httpStatus: 200 };
  return { status: "erro", ok: false, httpStatus: 503 };
}

/** Tabelas esperadas no banco (espelho do schema.prisma, Fase 16). */
export const EXPECTED_TABLES = [
  "User",
  "Session",
  "Church",
  "ChurchMember",
  "Song",
  "Phrase",
  "Setlist",
  "SetlistItem",
  "UserSettings",
  "SyncState",
  // Saneamento P0-3: idempotência persistente + tombstones.
  "SyncOperation",
  "SyncTombstone",
  "Service",
  "ServiceItem",
  "RemotePairingCode",
  "RemoteDevice",
  "RemoteCommand",
  "RemoteRoom",
  // D31: sala pública da letra no celular.
  "FollowRoom",
  "AuditLog",
  // Fase 16: tokens de conta e convites de equipe.
  "AccountToken",
  "ChurchInvite",
  // Fase 17: rate limit distribuído.
  "RateLimitBucket",
] as const;

export interface IntegrityCheckResult {
  name: string;
  /** Linhas problemáticas encontradas (0 = íntegro). */
  count: number;
  /** "erro" reprova a verificação; "aviso" só informa (ex.: expirados). */
  severity: "erro" | "aviso";
}

export function summarizeIntegrity(results: IntegrityCheckResult[]): {
  ok: boolean;
  problems: IntegrityCheckResult[];
  warnings: IntegrityCheckResult[];
} {
  const problems = results.filter(
    (result) => result.severity === "erro" && result.count > 0,
  );
  const warnings = results.filter(
    (result) => result.severity === "aviso" && result.count > 0,
  );
  return { ok: problems.length === 0, problems, warnings };
}
