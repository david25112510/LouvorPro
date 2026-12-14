import assert from "node:assert/strict";
import test from "node:test";
import { can, PERMISSIONS } from "../lib/accounts";
import {
  accountDeletionState,
  ACCOUNT_DELETION_GRACE_DAYS,
  buildDataExport,
  deleteAccountSchema,
  deletionSchedule,
  PERSONAL_DATA_INVENTORY,
  PRIVACY_POLICY_VERSION,
  privacyAcceptanceCurrent,
  privacyContactFromEnv,
  RETENTION_DAYS,
  stripSensitiveExportFields,
} from "../lib/privacy";

// Fase 17: LGPD (decisão D26) — inventário completo, exportação
// sem segredo, exclusão com graça cancelável, consentimento e
// autorização negativa (quem não pode, não consegue).

test("inventário LGPD: toda categoria tem finalidade, base, retenção e compartilhamento", () => {
  assert.ok(PERSONAL_DATA_INVENTORY.length >= 10);
  const ids = new Set<string>();
  for (const item of PERSONAL_DATA_INVENTORY) {
    assert.ok(!ids.has(item.id), `id duplicado ${item.id}`);
    ids.add(item.id);
    assert.ok(item.categoria.trim().length > 2, `${item.id}: categoria`);
    for (const field of [
      item.dados,
      item.finalidade,
      item.baseLegal,
      item.onde,
      item.retencao,
      item.compartilhamento,
    ]) {
      assert.ok(field.trim().length > 10, `${item.id}: campo vazio`);
    }
  }
  // Categorias que não podem faltar numa revisão honesta.
  for (const id of ["conta", "conteudo", "equipe", "auditoria", "local", "midia-externa"]) {
    assert.ok(ids.has(id), id);
  }
  // Dado sensível (convicção religiosa nas anotações bíblicas) declarado.
  const conteudo = PERSONAL_DATA_INVENTORY.find((item) => item.id === "conteudo");
  assert.match(conteudo?.dados ?? "", /sensível/);
});

test("retenção definida para auditoria, sessões, dispositivos e limites", () => {
  assert.equal(RETENTION_DAYS.auditoria, 365);
  assert.equal(RETENTION_DAYS.comandosRemoto, 7);
  assert.ok(RETENTION_DAYS.sessaoValidade > RETENTION_DAYS.sessaoInatividade);
  assert.ok(RETENTION_DAYS.rateLimit <= 7);
});

test("exportação: completa e sem senha/token/hash em nenhum nível", () => {
  const data = buildDataExport({
    exportedAt: "2026-12-13T12:00:00.000Z",
    profile: {
      id: "u1",
      email: "maria@igreja.org",
      passwordHash: "$2b$12$segredo",
    },
    churches: [{ id: "c1", name: "Igreja Central", role: "operador" }],
    personalContent: { songs: [{ id: "s1", title: "Grandes Coisas" }] },
    sessions: [{ deviceLabel: "Chrome no Windows", tokenHash: "abc" }],
    remoteDevices: [{ name: "Celular da Ana", role: "avancar" }],
    invitesCreated: [{ role: "leitura", codeHash: "xyz" }],
    auditEvents: [{ action: "conta.login" }],
    auditTruncated: false,
  });
  const serialized = JSON.stringify(data);
  assert.doesNotMatch(serialized, /passwordHash|tokenHash|codeHash/);
  assert.doesNotMatch(serialized, /\$2b\$12\$segredo/);
  assert.match(serialized, /maria@igreja\.org/);
  assert.match(serialized, /Grandes Coisas/);
  assert.equal(data.politicaDePrivacidadeVersao, PRIVACY_POLICY_VERSION);
});

test("stripSensitiveExportFields remove chave sensível aninhada", () => {
  const clean = stripSensitiveExportFields({
    a: { senha: "x", ok: 1 },
    lista: [{ token: "y", nome: "Ana" }],
  }) as { a: Record<string, unknown>; lista: Record<string, unknown>[] };
  assert.deepEqual(clean.a, { ok: 1 });
  assert.deepEqual(clean.lista[0], { nome: "Ana" });
});

test("exclusão: agendada com graça de 30 dias, cancelável, vencida purga", () => {
  const requestedAt = new Date("2026-12-13T12:00:00Z");
  const { scheduledFor } = deletionSchedule(requestedAt);
  assert.equal(
    scheduledFor.getTime() - requestedAt.getTime(),
    ACCOUNT_DELETION_GRACE_DAYS * 24 * 60 * 60 * 1000,
  );
  const during = accountDeletionState(
    { deletionRequestedAt: requestedAt, deletionScheduledFor: scheduledFor },
    new Date("2026-12-20T12:00:00Z"),
  );
  assert.equal(during.status, "exclusao-agendada");
  if (during.status === "exclusao-agendada") assert.equal(during.daysLeft, 23);
  const due = accountDeletionState(
    { deletionRequestedAt: requestedAt, deletionScheduledFor: scheduledFor },
    new Date("2027-01-13T12:00:00Z"),
  );
  assert.equal(due.status, "excluir-agora");
  assert.equal(accountDeletionState({}).status, "ativa");
  assert.equal(
    accountDeletionState({ deletionScheduledFor: null }).status,
    "ativa",
  );
});

test("exclusão exige senha e confirmação digitada EXCLUIR", () => {
  assert.equal(
    deleteAccountSchema.safeParse({ password: "x", confirmacao: "EXCLUIR" }).success,
    true,
  );
  assert.equal(
    deleteAccountSchema.safeParse({ password: "x", confirmacao: "excluir" }).success,
    false,
  );
  assert.equal(
    deleteAccountSchema.safeParse({ confirmacao: "EXCLUIR" }).success,
    false,
  );
});

test("consentimento: aceite só vale para a versão vigente", () => {
  assert.equal(
    privacyAcceptanceCurrent({
      privacyAcceptedAt: new Date(),
      privacyVersion: PRIVACY_POLICY_VERSION,
    }),
    true,
  );
  assert.equal(
    privacyAcceptanceCurrent({
      privacyAcceptedAt: new Date(),
      privacyVersion: "2020-01-01",
    }),
    false,
  );
  assert.equal(privacyAcceptanceCurrent({}), false);
});

test("encarregado configurável por ambiente, e-mail inválido é ignorado", () => {
  assert.deepEqual(
    privacyContactFromEnv({
      PRIVACY_CONTROLLER_NAME: "Igreja Central",
      PRIVACY_DPO_EMAIL: "Privacidade@Igreja.org",
    }),
    { controllerName: "Igreja Central", dpoEmail: "privacidade@igreja.org" },
  );
  assert.equal(
    privacyContactFromEnv({ PRIVACY_DPO_EMAIL: "não-é-email" }).dpoEmail,
    null,
  );
  assert.deepEqual(privacyContactFromEnv({}), {
    controllerName: null,
    dpoEmail: null,
  });
});

test("autorização negativa: leitura não altera, operador não edita biblioteca, editor não edita plano", () => {
  assert.equal(can("leitura", "biblioteca.editar"), false);
  assert.equal(can("leitura", "plano.editar"), false);
  assert.equal(can("leitura", "equipe.convidar"), false);
  assert.equal(can("operador", "biblioteca.editar"), false);
  assert.equal(can("operador", "equipe.gerenciar"), false);
  assert.equal(can("editor", "plano.editar"), false);
  assert.equal(can("editor", "equipe.convidar"), false);
  assert.equal(can(null, "igreja.ver"), false);
  assert.equal(can(undefined, "biblioteca.ver"), false);
  for (const permission of PERMISSIONS) {
    assert.equal(can("administrador", permission), true, permission);
  }
});
