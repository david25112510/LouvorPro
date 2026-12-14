import { buildAuditEvent } from "../database";
import { getDb, isDatabaseConfigured } from "./db";

/**
 * Auditoria de ações na nuvem (Fase 15, tabela AuditLog).
 *
 * Melhor esforço por desenho: registrar auditoria NUNCA pode
 * derrubar a ação principal (sincronizar, excluir música, criar
 * conta). Sem banco configurado, é um no-op silencioso — o modo
 * local não tem auditoria de servidor. Metadados são saneados em
 * lib/database.ts (sem senha/token/hash).
 */
export async function recordAudit(input: {
  userId?: string | null;
  churchId?: string | null;
  action: string;
  entity: string;
  entityId?: string | null;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  if (!isDatabaseConfigured()) return;
  try {
    const db = await getDb();
    const event = buildAuditEvent(input);
    await db.auditLog.create({ data: event });
  } catch {
    // Auditoria indisponível não bloqueia o culto nem a sincronização.
  }
}
