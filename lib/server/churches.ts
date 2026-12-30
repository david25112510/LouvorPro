import { randomBytes } from "node:crypto";
import {
  can,
  evaluateToken,
  formatInviteCode,
  inviteCodeFromBytes,
  inviteExpiry,
  normalizeChurchRole,
  normalizeInviteCode,
  permissionsOf,
  slugifyChurchName,
  verificationRequired,
  type ChurchRole,
  type Permission,
} from "../accounts";
import { recordAudit } from "./audit";
import { hashSecretValue, type AuthUser } from "./auth";
import { getDb } from "./db";

/**
 * Igreja e equipe no servidor (Fase 16, decisão D25).
 *
 * Toda rota de igreja passa por `requireChurchPermission`: sem
 * vínculo, a igreja "não existe" para aquela conta (404 — não
 * vaza existência nem membros); com vínculo mas sem a permissão
 * do papel, 403 explicado. Esconder botão na tela nunca é a
 * segurança — a matriz de lib/accounts.ts é conferida aqui.
 *
 * Convites são códigos de uso único com expiração e papel, só
 * como hash no banco (o puro aparece uma vez para compartilhar).
 * A última administração nunca pode ser removida/rebaixada: a
 * igreja não fica trancada sem ninguém para cuidar da equipe.
 * */

export interface ChurchView {
  id: string;
  name: string;
  slug: string;
  role: ChurchRole;
  permissions: Permission[];
  memberCount: number;
  createdAt: string;
}

export interface ChurchMemberView {
  userId: string;
  name: string | null;
  email: string;
  role: ChurchRole;
  joinedAt: string;
  isSelf: boolean;
}

export type ChurchAccess =
  | { ok: true; churchId: string; role: ChurchRole }
  | { ok: false; status: 403 | 404; error: string };

interface MembershipRow {
  churchId: string;
  role: string;
}

export async function membershipOf(
  userId: string,
  churchId: string,
): Promise<ChurchRole | null> {
  const db = await getDb();
  const row = (await db.churchMember.findUnique({
    where: { churchId_userId: { churchId, userId } },
    select: { churchId: true, role: true },
  })) as MembershipRow | null;
  return row ? normalizeChurchRole(row.role) : null;
}

export async function requireChurchPermission(
  user: AuthUser,
  churchId: string,
  permission: Permission,
): Promise<ChurchAccess> {
  const role = await membershipOf(user.id, churchId);
  if (!role) {
    return { ok: false, status: 404, error: "Igreja não encontrada." };
  }
  if (!can(role, permission)) {
    return {
      ok: false,
      status: 403,
      error:
        "Seu papel nesta igreja não permite fazer isso. Peça a um administrador se precisar de mais acesso.",
    };
  }
  return { ok: true, churchId, role };
}

/**
 * Criar igreja e convidar exigem e-mail confirmado QUANDO há
 * provedor para confirmar (sem provedor, exigir trancaria a
 * pessoa sem saída — limite declarado, lib/accounts.ts).
 */
export function verifiedEmailGate(user: AuthUser): string | null {
  if (user.emailVerified || !verificationRequired(process.env)) return null;
  return "Confirme o e-mail da conta antes de criar uma igreja ou convidar a equipe. O link foi enviado para o seu e-mail; dá para reenviar no painel da conta.";
}

export async function listMyChurches(userId: string): Promise<ChurchView[]> {
  const db = await getDb();
  const rows = (await db.churchMember.findMany({
    where: { userId },
    include: {
      church: {
        select: {
          id: true,
          name: true,
          slug: true,
          createdAt: true,
          _count: { select: { members: true } },
        },
      },
    },
    orderBy: { createdAt: "asc" },
  })) as {
    role: string;
    church: {
      id: string;
      name: string;
      slug: string;
      createdAt: Date;
      _count: { members: number };
    };
  }[];
  return rows.map((row) => {
    const role = normalizeChurchRole(row.role);
    return {
      id: row.church.id,
      name: row.church.name,
      slug: row.church.slug,
      role,
      permissions: permissionsOf(role),
      memberCount: row.church._count.members,
      createdAt: row.church.createdAt.toISOString(),
    };
  });
}

export async function createChurch(
  user: AuthUser,
  name: string,
): Promise<ChurchView> {
  const db = await getDb();
  const baseSlug = slugifyChurchName(name);
  // Slug único com sufixo numérico em caso de colisão (duas
  // "Igreja Central" podem coexistir; o nome é o que importa).
  type CreatedChurch = {
    id: string;
    name: string;
    slug: string;
    createdAt: Date;
  };
  let church: CreatedChurch | null = null;
  for (let attempt = 0; attempt < 20 && !church; attempt += 1) {
    const slug = attempt === 0 ? baseSlug : `${baseSlug}-${attempt + 1}`;
    try {
      church = (await db.$transaction(async (tx) => {
        const created = (await tx.church.create({
          data: { name, slug },
          select: {
            id: true,
            name: true,
            slug: true,
              createdAt: true,
          },
        })) as CreatedChurch;
        await tx.churchMember.create({
          data: {
            churchId: created.id,
            userId: user.id,
            role: "administrador",
          },
        });
        return created;
      })) as CreatedChurch;
    } catch (error) {
      const code =
        error && typeof error === "object" && "code" in error
          ? String((error as { code: unknown }).code)
          : "";
      if (code !== "P2002") throw error;
    }
  }
  if (!church) throw new Error("Não foi possível criar a igreja agora.");
  await recordAudit({
    userId: user.id,
    churchId: church.id,
    action: "igreja.criar",
    entity: "Church",
    entityId: church.id,
    metadata: { nome: name },
  });
  return {
    id: church.id,
    name: church.name,
    slug: church.slug,
    role: "administrador",
    permissions: permissionsOf("administrador"),
    memberCount: 1,
    createdAt: church.createdAt.toISOString(),
  };
}

export async function listChurchMembers(
  churchId: string,
  selfUserId: string,
): Promise<ChurchMemberView[]> {
  const db = await getDb();
  const rows = (await db.churchMember.findMany({
    where: { churchId },
    include: { user: { select: { id: true, name: true, email: true } } },
    orderBy: { createdAt: "asc" },
  })) as {
    role: string;
    createdAt: Date;
    user: { id: string; name: string | null; email: string };
  }[];
  return rows.map((row) => ({
    userId: row.user.id,
    name: row.user.name,
    email: row.user.email,
    role: normalizeChurchRole(row.role),
    joinedAt: row.createdAt.toISOString(),
    isSelf: row.user.id === selfUserId,
  }));
}

async function countAdmins(churchId: string): Promise<number> {
  const db = await getDb();
  return db.churchMember.count({
    where: { churchId, role: "administrador" },
  });
}

export type MemberChangeResult =
  | { ok: true }
  | { ok: false; status: number; error: string };

export async function changeMemberRole(input: {
  churchId: string;
  actor: AuthUser;
  targetUserId: string;
  role: ChurchRole;
}): Promise<MemberChangeResult> {
  const db = await getDb();
  const targetRole = await membershipOf(input.targetUserId, input.churchId);
  if (!targetRole) {
    return { ok: false, status: 404, error: "Membro não encontrado nesta igreja." };
  }
  if (
    targetRole === "administrador" &&
    input.role !== "administrador" &&
    (await countAdmins(input.churchId)) <= 1
  ) {
    return {
      ok: false,
      status: 409,
      error:
        "Esta é a única administração da igreja. Transfira a administração para outra pessoa antes de mudar este papel.",
    };
  }
  await db.churchMember.updateMany({
    where: { churchId: input.churchId, userId: input.targetUserId },
    data: { role: input.role },
  });
  await recordAudit({
    userId: input.actor.id,
    churchId: input.churchId,
    action: "igreja.membro-papel",
    entity: "ChurchMember",
    entityId: input.targetUserId,
    metadata: { de: targetRole, para: input.role },
  });
  return { ok: true };
}

export async function removeMember(input: {
  churchId: string;
  actor: AuthUser;
  targetUserId: string;
}): Promise<MemberChangeResult> {
  const db = await getDb();
  const targetRole = await membershipOf(input.targetUserId, input.churchId);
  if (!targetRole) {
    return { ok: false, status: 404, error: "Membro não encontrado nesta igreja." };
  }
  if (
    targetRole === "administrador" &&
    (await countAdmins(input.churchId)) <= 1
  ) {
    return {
      ok: false,
      status: 409,
      error:
        "Esta é a única administração da igreja. Transfira a administração para outra pessoa antes de remover/sair.",
    };
  }
  await db.churchMember.deleteMany({
    where: { churchId: input.churchId, userId: input.targetUserId },
  });
  await recordAudit({
    userId: input.actor.id,
    churchId: input.churchId,
    action:
      input.actor.id === input.targetUserId
        ? "igreja.membro-saiu"
        : "igreja.membro-removido",
    entity: "ChurchMember",
    entityId: input.targetUserId,
    metadata: { papel: targetRole },
  });
  return { ok: true };
}

export async function transferAdmin(input: {
  churchId: string;
  actor: AuthUser;
  targetUserId: string;
}): Promise<MemberChangeResult> {
  if (input.targetUserId === input.actor.id) {
    return { ok: false, status: 400, error: "Você já é administrador desta igreja." };
  }
  const targetRole = await membershipOf(input.targetUserId, input.churchId);
  if (!targetRole) {
    return {
      ok: false,
      status: 404,
      error: "A pessoa precisa ser membro da igreja para receber a administração.",
    };
  }
  const db = await getDb();
  await db.$transaction(async (tx) => {
    await tx.churchMember.updateMany({
      where: { churchId: input.churchId, userId: input.targetUserId },
      data: { role: "administrador" },
    });
    // Quem transfere vira operador: continua operando o culto,
    // sem administrar a equipe (pode ser promovido de volta).
    await tx.churchMember.updateMany({
      where: { churchId: input.churchId, userId: input.actor.id },
      data: { role: "operador" },
    });
  });
  await recordAudit({
    userId: input.actor.id,
    churchId: input.churchId,
    action: "igreja.administracao-transferida",
    entity: "ChurchMember",
    entityId: input.targetUserId,
  });
  return { ok: true };
}

// ---------------------------------------------------------------- convites

export interface InviteView {
  id: string;
  role: ChurchRole;
  email: string | null;
  expiresAt: string;
  createdAt: string;
  status: "ativo" | "usado" | "expirado" | "revogado";
}

export async function createInvite(input: {
  churchId: string;
  actor: AuthUser;
  role: ChurchRole;
  email?: string;
  expiresInDays?: number;
}): Promise<{ invite: InviteView; code: string }> {
  const db = await getDb();
  const code = inviteCodeFromBytes(randomBytes(24));
  const row = (await db.churchInvite.create({
    data: {
      churchId: input.churchId,
      role: input.role,
      codeHash: hashSecretValue(code),
      email: input.email?.toLowerCase() ?? null,
      expiresAt: inviteExpiry(input.expiresInDays),
      createdByUserId: input.actor.id,
    },
    select: {
      id: true,
      role: true,
      email: true,
      expiresAt: true,
      createdAt: true,
    },
  })) as {
    id: string;
    role: string;
    email: string | null;
    expiresAt: Date;
    createdAt: Date;
  };
  await recordAudit({
    userId: input.actor.id,
    churchId: input.churchId,
    action: "igreja.convite-criar",
    entity: "ChurchInvite",
    entityId: row.id,
    metadata: { papel: input.role, comEmail: Boolean(input.email) },
  });
  return {
    invite: {
      id: row.id,
      role: normalizeChurchRole(row.role),
      email: row.email,
      expiresAt: row.expiresAt.toISOString(),
      createdAt: row.createdAt.toISOString(),
      status: "ativo",
    },
    code: formatInviteCode(code),
  };
}

export async function listInvites(churchId: string): Promise<InviteView[]> {
  const db = await getDb();
  const rows = (await db.churchInvite.findMany({
    where: { churchId },
    orderBy: { createdAt: "desc" },
    take: 100,
    select: {
      id: true,
      role: true,
      email: true,
      expiresAt: true,
      usedAt: true,
      revokedAt: true,
      createdAt: true,
    },
  })) as {
    id: string;
    role: string;
    email: string | null;
    expiresAt: Date;
    usedAt: Date | null;
    revokedAt: Date | null;
    createdAt: Date;
  }[];
  const now = new Date();
  return rows.map((row) => {
    const evaluation = evaluateToken(row, now);
    return {
      id: row.id,
      role: normalizeChurchRole(row.role),
      email: row.email,
      expiresAt: row.expiresAt.toISOString(),
      createdAt: row.createdAt.toISOString(),
      status:
        evaluation.status === "valido"
          ? "ativo"
          : evaluation.status === "usado"
            ? "usado"
            : evaluation.status === "revogado"
              ? "revogado"
              : "expirado",
    } as InviteView;
  });
}

export async function revokeInvite(input: {
  churchId: string;
  actor: AuthUser;
  inviteId: string;
}): Promise<MemberChangeResult> {
  const db = await getDb();
  const result = (await db.churchInvite.updateMany({
    where: {
      id: input.inviteId,
      churchId: input.churchId,
      usedAt: null,
      revokedAt: null,
    },
    data: { revokedAt: new Date() },
  })) as { count: number };
  if (!result || result.count !== 1) {
    return { ok: false, status: 404, error: "Convite ativo não encontrado." };
  }
  await recordAudit({
    userId: input.actor.id,
    churchId: input.churchId,
    action: "igreja.convite-revogado",
    entity: "ChurchInvite",
    entityId: input.inviteId,
  });
  return { ok: true };
}

interface InviteRow {
  id: string;
  churchId: string;
  role: string;
  email: string | null;
  expiresAt: Date;
  usedAt: Date | null;
  revokedAt: Date | null;
  church: { name: string };
}

async function findInviteByCode(code: string): Promise<InviteRow | null> {
  const clean = normalizeInviteCode(code);
  if (clean.length < 8) return null;
  const db = await getDb();
  return (await db.churchInvite.findUnique({
    where: { codeHash: hashSecretValue(clean) },
    include: { church: { select: { name: true } } },
  })) as InviteRow | null;
}

export type AcceptInviteResult =
  | { ok: true; churchId: string; churchName: string; role: ChurchRole }
  | { ok: false; status: number; error: string };

const INVITE_INVALID =
  "Este convite não vale mais (código errado, já usado, revogado ou expirado). Peça um convite novo a um administrador da igreja.";

export async function acceptInvite(
  user: AuthUser,
  code: string,
): Promise<AcceptInviteResult> {
  const invite = await findInviteByCode(code);
  if (!invite || evaluateToken(invite).status !== "valido") {
    return { ok: false, status: 400, error: INVITE_INVALID };
  }
  if (invite.email && invite.email.toLowerCase() !== user.email.toLowerCase()) {
    return {
      ok: false,
      status: 403,
      error:
        "Este convite foi feito para outro e-mail. Entre com a conta daquele e-mail para aceitar.",
    };
  }
  const existing = await membershipOf(user.id, invite.churchId);
  if (existing) {
    return {
      ok: false,
      status: 409,
      error: "Você já faz parte desta igreja — o convite não foi consumido.",
    };
  }
  const db = await getDb();
  const role = normalizeChurchRole(invite.role);
  // Uso único mesmo em corrida: só um aceite marca o convite.
  const claimed = (await db.churchInvite.updateMany({
    where: { id: invite.id, usedAt: null, revokedAt: null },
    data: { usedAt: new Date(), usedByUserId: user.id },
  })) as { count: number };
  if (!claimed || claimed.count !== 1) {
    return { ok: false, status: 400, error: INVITE_INVALID };
  }
  await db.churchMember.create({
    data: { churchId: invite.churchId, userId: user.id, role },
  });
  await recordAudit({
    userId: user.id,
    churchId: invite.churchId,
    action: "igreja.convite-aceito",
    entity: "ChurchInvite",
    entityId: invite.id,
    metadata: { papel: role },
  });
  return {
    ok: true,
    churchId: invite.churchId,
    churchName: invite.church.name,
    role,
  };
}

export async function refuseInvite(
  user: AuthUser,
  code: string,
): Promise<MemberChangeResult> {
  const invite = await findInviteByCode(code);
  if (!invite || evaluateToken(invite).status !== "valido") {
    return { ok: false, status: 400, error: INVITE_INVALID };
  }
  if (invite.email && invite.email.toLowerCase() !== user.email.toLowerCase()) {
    return {
      ok: false,
      status: 403,
      error: "Este convite foi feito para outro e-mail.",
    };
  }
  const db = await getDb();
  const result = (await db.churchInvite.updateMany({
    where: { id: invite.id, usedAt: null, revokedAt: null },
    data: { revokedAt: new Date() },
  })) as { count: number };
  if (!result || result.count !== 1) {
    return { ok: false, status: 400, error: INVITE_INVALID };
  }
  await recordAudit({
    userId: user.id,
    churchId: invite.churchId,
    action: "igreja.convite-recusado",
    entity: "ChurchInvite",
    entityId: invite.id,
  });
  return { ok: true };
}
