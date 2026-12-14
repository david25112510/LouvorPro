import {
  accountDeletionState,
  buildDataExport,
  deletionSchedule,
  PRIVACY_POLICY_VERSION,
  RETENTION_DAYS,
} from "../privacy";
import { recordAudit } from "./audit";
import { listMyChurches } from "./churches";
import { getSnapshot } from "./data";
import { getDb } from "./db";

/**
 * Direitos do titular no servidor (Fase 17, decisão D26):
 * exportação completa, aceite da política e exclusão de conta
 * com prazo de graça cancelável. As decisões puras vivem em
 * lib/privacy.ts; aqui só a execução no banco.
 *
 * Exclusão nunca é imediata: pede senha + confirmação digitada,
 * agenda para 30 dias, encerra os outros aparelhos e pode ser
 * cancelada entrando na conta. Vencido o prazo, a purga acontece
 * na próxima interação (login/sessão — sem processo agendado
 * pago) e preserva a equipe: conteúdo compartilhado que a pessoa
 * cadastrou passa para uma administração da igreja, igreja sem
 * mais ninguém é apagada junto, e a auditoria perde os
 * metadados. Única administração de igreja com equipe precisa
 * transferir antes — a igreja não fica trancada.
 */

const AUDIT_EXPORT_LIMIT = 1000;

export async function buildAccountDataExport(userId: string): Promise<{
  fileName: string;
  data: Record<string, unknown>;
}> {
  const db = await getDb();
  const [profile, churches, snapshot, sessions, devices, invites, audit] =
    await Promise.all([
      db.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          name: true,
          email: true,
          emailVerifiedAt: true,
          pendingEmail: true,
          privacyAcceptedAt: true,
          privacyVersion: true,
          deletionRequestedAt: true,
          deletionScheduledFor: true,
          passwordChangedAt: true,
          createdAt: true,
          updatedAt: true,
        },
      }) as Promise<Record<string, unknown> | null>,
      listMyChurches(userId),
      getSnapshot(userId),
      db.session.findMany({
        where: { userId },
        select: {
          deviceLabel: true,
          createdAt: true,
          lastSeenAt: true,
          expiresAt: true,
        },
        orderBy: { createdAt: "asc" },
      }),
      db.remoteDevice.findMany({
        where: { userId },
        select: {
          name: true,
          role: true,
          status: true,
          createdAt: true,
          approvedAt: true,
          expiresAt: true,
          lastSeenAt: true,
        },
        orderBy: { createdAt: "asc" },
      }),
      db.churchInvite.findMany({
        where: { createdByUserId: userId },
        select: {
          churchId: true,
          role: true,
          email: true,
          expiresAt: true,
          usedAt: true,
          revokedAt: true,
          createdAt: true,
        },
        orderBy: { createdAt: "asc" },
      }),
      db.auditLog.findMany({
        where: { userId },
        select: {
          action: true,
          entity: true,
          entityId: true,
          churchId: true,
          metadata: true,
          createdAt: true,
        },
        orderBy: { createdAt: "desc" },
        take: AUDIT_EXPORT_LIMIT + 1,
      }) as Promise<unknown[]>,
    ]);
  const auditTruncated = audit.length > AUDIT_EXPORT_LIMIT;
  const exportedAt = new Date().toISOString();
  await recordAudit({
    userId,
    action: "conta.exportar-dados",
    entity: "User",
    entityId: userId,
  });
  return {
    fileName: `louvorpro-meus-dados-${exportedAt.slice(0, 10)}.json`,
    data: buildDataExport({
      exportedAt,
      profile: profile ?? { id: userId },
      churches,
      personalContent: snapshot,
      sessions,
      remoteDevices: devices,
      invitesCreated: invites,
      auditEvents: auditTruncated ? audit.slice(0, AUDIT_EXPORT_LIMIT) : audit,
      auditTruncated,
    }),
  };
}

export async function acceptPrivacyPolicy(
  userId: string,
  version: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (version !== PRIVACY_POLICY_VERSION) {
    return {
      ok: false,
      error: "A política de privacidade mudou. Recarregue a página e leia a versão atual.",
    };
  }
  const db = await getDb();
  await db.user.updateMany({
    where: { id: userId },
    data: { privacyAcceptedAt: new Date(), privacyVersion: version },
  });
  await recordAudit({
    userId,
    action: "conta.aceite-privacidade",
    entity: "User",
    entityId: userId,
    metadata: { versao: version },
  });
  return { ok: true };
}

export type ScheduleDeletionResult =
  | { ok: true; scheduledFor: string }
  | { ok: false; status: number; error: string };

/** Igrejas em que a pessoa é a única administração com equipe. */
async function soleAdminChurches(userId: string): Promise<string[]> {
  const db = await getDb();
  const memberships = (await db.churchMember.findMany({
    where: { userId, role: "administrador" },
    include: { church: { select: { name: true } } },
  })) as { churchId: string; church: { name: string } }[];
  const blocking: string[] = [];
  for (const membership of memberships) {
    const [admins, members] = await Promise.all([
      db.churchMember.count({
        where: { churchId: membership.churchId, role: "administrador" },
      }),
      db.churchMember.count({ where: { churchId: membership.churchId } }),
    ]);
    if (admins <= 1 && members > 1) blocking.push(membership.church.name);
  }
  return blocking;
}

export async function scheduleAccountDeletion(
  userId: string,
  keepSessionId: string,
): Promise<ScheduleDeletionResult> {
  const blocking = await soleAdminChurches(userId);
  if (blocking.length > 0) {
    return {
      ok: false,
      status: 409,
      error: `Você é a única administração de: ${blocking.join(", ")}. Transfira a administração para outra pessoa da equipe antes de excluir a conta — a igreja não pode ficar sem ninguém para cuidar dela.`,
    };
  }
  const { requestedAt, scheduledFor } = deletionSchedule();
  const db = await getDb();
  await db.user.updateMany({
    where: { id: userId },
    data: { deletionRequestedAt: requestedAt, deletionScheduledFor: scheduledFor },
  });
  // Outros aparelhos são encerrados na hora; este fica para a
  // pessoa poder cancelar durante o prazo de graça.
  await db.session
    .deleteMany({ where: { userId, id: { not: keepSessionId } } })
    .catch(() => undefined);
  await recordAudit({
    userId,
    action: "conta.exclusao-agendada",
    entity: "User",
    entityId: userId,
    metadata: { prazoDias: 30 },
  });
  return { ok: true, scheduledFor: scheduledFor.toISOString() };
}

export async function cancelAccountDeletion(userId: string): Promise<void> {
  const db = await getDb();
  await db.user.updateMany({
    where: { id: userId },
    data: { deletionRequestedAt: null, deletionScheduledFor: null },
  });
  await recordAudit({
    userId,
    action: "conta.exclusao-cancelada",
    entity: "User",
    entityId: userId,
  });
}

/**
 * Purga definitiva de conta com prazo vencido. Preserva a
 * equipe: músicas/cultos compartilhados cadastrados pela pessoa
 * passam para uma administração (ou membro mais antigo) da
 * igreja; igreja em que ela era a única pessoa é apagada junto;
 * auditoria perde metadados e vínculo. O restante (conteúdo
 * pessoal, sessões, tokens, vínculos, remoto) cai no cascade.
 */
export async function purgeAccount(userId: string): Promise<void> {
  const db = await getDb();
  const memberships = (await db.churchMember.findMany({
    where: { userId },
    select: { churchId: true },
  })) as { churchId: string }[];
  for (const { churchId } of memberships) {
    const others = (await db.churchMember.findMany({
      where: { churchId, userId: { not: userId } },
      orderBy: { createdAt: "asc" },
      select: { userId: true, role: true },
    })) as { userId: string; role: string }[];
    if (others.length === 0) {
      await db.church.deleteMany({ where: { id: churchId } }).catch(() => undefined);
      continue;
    }
    const heir =
      others.find((member) => member.role === "administrador") ?? others[0];
    if (!heir) continue;
    await db.song
      .updateMany({
        where: { churchId, userId },
        data: { userId: heir.userId },
      })
      .catch(() => undefined);
    await db.service
      .updateMany({
        where: { churchId, userId },
        data: { userId: heir.userId },
      })
      .catch(() => undefined);
  }
  // Auditoria histórica sem metadado nem vínculo (LGPD: o fato
  // operacional fica, o dado pessoal sai).
  await db.auditLog
    .updateMany({ where: { userId }, data: { metadata: {}, userId: null } })
    .catch(() => undefined);
  await db.user.deleteMany({ where: { id: userId } });
}

/**
 * Se a conta passou do prazo de graça, apaga e devolve true.
 * Chamado no login e na leitura de sessão (purga preguiçosa).
 */
export async function purgeIfDeletionDue(user: {
  id: string;
  deletionRequestedAt?: Date | string | null;
  deletionScheduledFor?: Date | string | null;
}): Promise<boolean> {
  if (accountDeletionState(user).status !== "excluir-agora") return false;
  await purgeAccount(user.id);
  return true;
}

/**
 * Limpeza de retenção (auditoria antiga, convites velhos,
 * tokens vencidos): oportunista, melhor esforço, nunca derruba
 * a ação principal. Chamada na criação de sessão.
 */
export async function purgeExpiredRetention(userId: string): Promise<void> {
  try {
    const db = await getDb();
    const now = Date.now();
    const day = 24 * 60 * 60 * 1000;
    await Promise.allSettled([
      db.auditLog.deleteMany({
        where: {
          userId,
          createdAt: { lt: new Date(now - RETENTION_DAYS.auditoria * day) },
        },
      }),
      db.accountToken.deleteMany({
        where: {
          userId,
          expiresAt: { lt: new Date(now - RETENTION_DAYS.tokensConta * day) },
        },
      }),
      db.churchInvite.deleteMany({
        where: {
          createdByUserId: userId,
          expiresAt: { lt: new Date(now - RETENTION_DAYS.convites * day) },
        },
      }),
    ]);
  } catch {
    // Retenção é higiene; falha aqui não bloqueia o culto.
  }
}
