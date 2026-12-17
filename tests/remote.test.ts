import assert from "node:assert/strict";
import { test } from "node:test";
import { createBackup, parseBackup } from "../lib/backup";
import { resolveLiveState, DEFAULT_LIVE_COMMANDS } from "../lib/operator";
import {
  auditLabel,
  canBecomePrincipal,
  canDeviceAct,
  canRoleCommand,
  checkRateLimit,
  commandExpiry,
  commandsForRole,
  defaultRemoteSettings,
  effectiveDeviceStatus,
  evaluateCommandAcceptance,
  evaluatePairingClaim,
  formatPairingCode,
  isDeviceConnected,
  isOperatorOnline,
  isValidPairingCode,
  normalizeDeviceName,
  normalizePairingCode,
  normalizeRemoteProjection,
  normalizeRemoteSettings,
  pairingCodeExpiry,
  pairingCodeFromBytes,
  PAIRING_CODE_ALPHABET,
  PAIRING_RATE_LIMIT,
  remoteCommandSchema,
  remoteDeviceActionSchema,
  remoteOperatorHeartbeatSchema,
  remotePairRequestSchema,
  remoteStateSnapshotSchema,
  REMOTE_COMMAND_TYPES,
  shouldApplyCommand,
  snapshotForRole,
  transitionDevice,
  withRemoteSettings,
  type RemoteDeviceState,
} from "../lib/remote";
import {
  clampSettings,
  DEFAULT_SETTINGS,
  parseLocalStateMessage,
  parseProjectionState,
  parseStoredSnapshot,
  settingsSchema,
} from "../lib/schemas";
import type { ProjectionState, RemoteStateSnapshot } from "../lib/types";

/**
 * Fase 12 da evolução — controle remoto seguro.
 * Lógica pura: código de pareamento (formato, expiração, uso único),
 * aprovação/papéis/revogação, permissões por papel, idempotência e
 * sequência de comandos, expiração de comando, rate limiting,
 * validação por schema, recorte do estado por papel, configuração
 * com migração, backup v8 e ProjectionState v9 retrocompatível.
 * Transporte real (nuvem/LAN, celular) segue para homologação.
 */

const T0 = 1_700_000_000_000;

function device(extra: Partial<RemoteDeviceState> = {}): RemoteDeviceState {
  return { status: "pending", role: "avancar", ...extra };
}

function approvedDevice(
  extra: Partial<RemoteDeviceState> = {},
): RemoteDeviceState {
  return device({
    status: "approved",
    expiresAt: T0 + 4 * 3_600_000,
    ...extra,
  });
}

// ------------------------------------------------------ código de pareamento

test("código de pareamento: formato, alfabeto sem ambíguos e normalização", () => {
  const code = pairingCodeFromBytes(new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7]));
  assert.equal(code.length, 8);
  assert.ok([...code].every((char) => PAIRING_CODE_ALPHABET.includes(char)));
  assert.ok(!/[01ILO]/.test(PAIRING_CODE_ALPHABET));
  assert.equal(formatPairingCode(code), `${code.slice(0, 4)}-${code.slice(4)}`);
  assert.equal(normalizePairingCode(" abcd-efgh "), "ABCDEFGH");
  assert.equal(isValidPairingCode("ABCD-EFGH"), true);
  assert.equal(isValidPairingCode("abcd efgh"), true);
  // 0/1/O/I/L não existem no alfabeto: erro de digitação não vira código.
  assert.equal(isValidPairingCode("ABCD-EFG0"), false);
  assert.equal(isValidPairingCode("ABCD-EFG"), false);
  assert.equal(isValidPairingCode(""), false);
  assert.equal(isValidPairingCode(12345678), false);
});

test("código expira e vale uma única vez", () => {
  const record = { expiresAt: pairingCodeExpiry(T0, 5) };
  assert.equal(record.expiresAt, T0 + 5 * 60_000);
  assert.deepEqual(evaluatePairingClaim(record, T0 + 60_000), { ok: true });
  assert.deepEqual(evaluatePairingClaim(record, T0 + 5 * 60_000), {
    ok: false,
    reason: "expirado",
  });
  assert.deepEqual(
    evaluatePairingClaim({ ...record, usedAt: T0 + 1000 }, T0 + 2000),
    { ok: false, reason: "ja-usado" },
  );
  // Validade clampada para a faixa segura.
  assert.equal(pairingCodeExpiry(T0, 0), T0 + 60_000);
  assert.equal(pairingCodeExpiry(T0, 999), T0 + 30 * 60_000);
});

// --------------------------------------------------- aprovação e papéis

test("aprovação define papel e expiração; transições inválidas são recusadas", () => {
  const result = transitionDevice(
    device(),
    { action: "approve", role: "mensagens", sessionHours: 2 },
    T0,
  );
  assert.ok(result.ok);
  if (result.ok) {
    assert.equal(result.device.status, "approved");
    assert.equal(result.device.role, "mensagens");
    assert.equal(result.device.expiresAt, T0 + 2 * 3_600_000);
    assert.equal(canDeviceAct(result.device, T0 + 1000), true);
  }
  // Duração clampada (1–12h).
  const clamped = transitionDevice(
    device(),
    { action: "approve", role: "avancar", sessionHours: 99 },
    T0,
  );
  assert.ok(clamped.ok);
  if (clamped.ok) assert.equal(clamped.device.expiresAt, T0 + 12 * 3_600_000);

  // Aprovar de novo, recusar aprovado, trocar papel de pendente: não.
  assert.equal(
    transitionDevice(approvedDevice(), { action: "approve", role: "leitura", sessionHours: 1 }, T0).ok,
    false,
  );
  assert.equal(transitionDevice(approvedDevice(), { action: "refuse" }, T0).ok, false);
  assert.equal(
    transitionDevice(device(), { action: "setRole", role: "completo" }, T0).ok,
    false,
  );
  const refused = transitionDevice(device(), { action: "refuse" }, T0);
  assert.ok(refused.ok);
  if (refused.ok) {
    assert.equal(refused.device.status, "refused");
    assert.equal(canDeviceAct(refused.device, T0), false);
    // Recusado não volta: aprovar depois é recusado (parear de novo).
    assert.equal(
      transitionDevice(refused.device, { action: "approve", role: "avancar", sessionHours: 1 }, T0).ok,
      false,
    );
  }
});

test("revogação corta na hora e sessão vencida expira na leitura", () => {
  const revoked = transitionDevice(approvedDevice(), { action: "revoke" }, T0);
  assert.ok(revoked.ok);
  if (revoked.ok) {
    assert.equal(revoked.device.status, "revoked");
    assert.equal(canDeviceAct(revoked.device, T0), false);
  }
  // Pendente também pode ser revogado (desligar corta tudo).
  assert.equal(transitionDevice(device(), { action: "revoke" }, T0).ok, true);
  // Já revogado/recusado: nada a revogar.
  assert.equal(
    transitionDevice(device({ status: "revoked" }), { action: "revoke" }, T0).ok,
    false,
  );

  const expired = approvedDevice({ expiresAt: T0 + 1000 });
  assert.equal(effectiveDeviceStatus(expired, T0 + 999), "approved");
  assert.equal(effectiveDeviceStatus(expired, T0 + 1000), "expired");
  assert.equal(canDeviceAct(expired, T0 + 1000), false);
  // Expirado não muda de papel nem é reaprovado sem novo pareamento.
  assert.equal(
    transitionDevice(expired, { action: "setRole", role: "completo" }, T0 + 1000).ok,
    false,
  );
});

test("troca de papel de aprovado vigente vale na hora", () => {
  const result = transitionDevice(
    approvedDevice({ role: "avancar" }),
    { action: "setRole", role: "leitura" },
    T0,
  );
  assert.ok(result.ok);
  if (result.ok) {
    assert.equal(result.device.role, "leitura");
    assert.equal(canRoleCommand(result.device.role, "next"), false);
  }
});

test("permissões por papel: menor privilégio em cada papel", () => {
  assert.deepEqual(commandsForRole("completo"), [...REMOTE_COMMAND_TYPES]);
  assert.deepEqual(commandsForRole("avancar"), ["next", "prev"]);
  assert.deepEqual(commandsForRole("mensagens"), [
    "stageMessage",
    "clearStageMessage",
  ]);
  assert.deepEqual(commandsForRole("leitura"), []);
  // Avançar não manda emergência/preta/mensagem; mensagens não avança.
  assert.equal(canRoleCommand("avancar", "emergency"), false);
  assert.equal(canRoleCommand("avancar", "planItem"), false);
  assert.equal(canRoleCommand("mensagens", "next"), false);
  assert.equal(canRoleCommand("leitura", "next"), false);
});

// ------------------------------------------------- idempotência e sequência

test("comando duplicado confirma sem enfileirar; atrasado é recusado", () => {
  const base = {
    device: approvedDevice(),
    knownClientCommandIds: new Set(["cmd-1"]),
    lastClientSeq: 3,
    now: T0,
  };
  // Retry do mesmo comando (mesma chave): duplicado, não avança de novo.
  assert.deepEqual(
    evaluateCommandAcceptance({
      ...base,
      command: { clientCommandId: "cmd-1", clientSeq: 3, type: "next" },
    }),
    { ok: true, duplicate: true },
  );
  // Chave nova com sequência velha: comando atrasado recusado.
  assert.deepEqual(
    evaluateCommandAcceptance({
      ...base,
      command: { clientCommandId: "cmd-2", clientSeq: 3, type: "next" },
    }),
    { ok: false, reason: "atrasado" },
  );
  assert.deepEqual(
    evaluateCommandAcceptance({
      ...base,
      command: { clientCommandId: "cmd-2", clientSeq: 2, type: "next" },
    }),
    { ok: false, reason: "atrasado" },
  );
  // Sequência nova (com salto, se um envio se perdeu) é aceita.
  assert.deepEqual(
    evaluateCommandAcceptance({
      ...base,
      command: { clientCommandId: "cmd-9", clientSeq: 9, type: "next" },
    }),
    { ok: true, duplicate: false },
  );
});

test("sem aprovação, revogado, expirado ou sem papel: nenhum comando aceito", () => {
  const command = { clientCommandId: "cmd-1", clientSeq: 1, type: "next" as const };
  const base = { command, knownClientCommandIds: new Set<string>(), lastClientSeq: 0, now: T0 };
  assert.deepEqual(
    evaluateCommandAcceptance({ ...base, device: device() }),
    { ok: false, reason: "sessao-invalida" },
  );
  assert.deepEqual(
    evaluateCommandAcceptance({ ...base, device: device({ status: "revoked" }) }),
    { ok: false, reason: "sessao-invalida" },
  );
  assert.deepEqual(
    evaluateCommandAcceptance({
      ...base,
      device: approvedDevice({ expiresAt: T0 - 1 }),
    }),
    { ok: false, reason: "sessao-invalida" },
  );
  assert.deepEqual(
    evaluateCommandAcceptance({
      ...base,
      device: approvedDevice({ role: "leitura" }),
    }),
    { ok: false, reason: "sem-permissao" },
  );
  assert.deepEqual(
    evaluateCommandAcceptance({
      ...base,
      device: approvedDevice({ role: "mensagens" }),
    }),
    { ok: false, reason: "sem-permissao" },
  );
});

test("operador só aplica comando vigente e ainda não aplicado", () => {
  const command = { id: "c1", expiresAt: commandExpiry(T0) };
  assert.equal(
    shouldApplyCommand({ command, appliedIds: new Set(), now: T0 + 1000 }),
    true,
  );
  // Heartbeat repetido com o mesmo comando: não avança duas vezes.
  assert.equal(
    shouldApplyCommand({ command, appliedIds: new Set(["c1"]), now: T0 + 1000 }),
    false,
  );
  // Comando velho (operador estava fechado) expira sem disparar depois.
  assert.equal(
    shouldApplyCommand({
      command,
      appliedIds: new Set(),
      now: command.expiresAt,
    }),
    false,
  );
});

// ------------------------------------------------------------- rate limiting

test("rate limiting do pareamento freia adivinhação e libera na janela", () => {
  let state: { count: number; windowStartedAt: number } | undefined;
  for (let attempt = 0; attempt < PAIRING_RATE_LIMIT.max; attempt += 1) {
    const decision = checkRateLimit(state, T0 + attempt, PAIRING_RATE_LIMIT);
    assert.equal(decision.allowed, true);
    state = decision.state;
  }
  const blocked = checkRateLimit(state, T0 + 1000, PAIRING_RATE_LIMIT);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterMs > 0);
  // Tentativa recusada não prorroga a janela.
  assert.deepEqual(blocked.state, state);
  // Janela nova depois do prazo.
  const later = checkRateLimit(
    state,
    T0 + PAIRING_RATE_LIMIT.windowMs,
    PAIRING_RATE_LIMIT,
  );
  assert.equal(later.allowed, true);
  assert.equal(later.state.count, 1);
});

// ------------------------------------------------------------------ schemas

test("schema de comando valida tipo, payload e limites", () => {
  assert.ok(
    remoteCommandSchema.safeParse({
      clientCommandId: "12345678-abcd",
      clientSeq: 1,
      type: "next",
    }).success,
  );
  // planItem sem item e stageMessage sem texto são inválidos.
  assert.equal(
    remoteCommandSchema.safeParse({
      clientCommandId: "12345678-abcd",
      clientSeq: 1,
      type: "planItem",
      payload: {},
    }).success,
    false,
  );
  assert.equal(
    remoteCommandSchema.safeParse({
      clientCommandId: "12345678-abcd",
      clientSeq: 1,
      type: "stageMessage",
      payload: { text: "   " },
    }).success,
    false,
  );
  // Tipo desconhecido, sequência quebrada e texto gigante: inválidos.
  assert.equal(
    remoteCommandSchema.safeParse({
      clientCommandId: "12345678-abcd",
      clientSeq: 1,
      type: "apagarTudo",
    }).success,
    false,
  );
  assert.equal(
    remoteCommandSchema.safeParse({
      clientCommandId: "12345678-abcd",
      clientSeq: 0,
      type: "next",
    }).success,
    false,
  );
  assert.equal(
    remoteCommandSchema.safeParse({
      clientCommandId: "12345678-abcd",
      clientSeq: 1,
      type: "stageMessage",
      payload: { text: "x".repeat(241) },
    }).success,
    false,
  );
  const parsed = remoteCommandSchema.parse({
    clientCommandId: "12345678-abcd",
    clientSeq: 2,
    type: "stageMessage",
    payload: { text: "  Repete o refrão  " },
  });
  assert.equal(parsed.payload.text, "Repete o refrão");
});

test("schemas de pareamento, ação do operador e heartbeat", () => {
  const pair = remotePairRequestSchema.parse({
    code: "abcd-efgh",
    deviceName: "  Celular do ministro ",
  });
  assert.equal(pair.code, "ABCDEFGH");
  assert.equal(pair.deviceName, "Celular do ministro");
  assert.equal(remotePairRequestSchema.safeParse({ code: "abc" }).success, false);
  assert.equal(
    remotePairRequestSchema.safeParse({ code: "ABCD-EFG0" }).success,
    false,
  );

  assert.ok(
    remoteDeviceActionSchema.safeParse({ action: "approve", role: "avancar", sessionHours: 4 }).success,
  );
  assert.equal(
    remoteDeviceActionSchema.safeParse({ action: "approve", role: "admin" }).success,
    false,
  );
  assert.equal(
    remoteDeviceActionSchema.safeParse({ action: "approve", sessionHours: 99 }).success,
    false,
  );

  const heartbeat = remoteOperatorHeartbeatSchema.parse({
    instanceId: "operador-123",
    state: {
      phrase: "Grande és",
      nextPhrase: "Teu amor",
      title: "Grande És",
      displayMode: "content",
      emergency: false,
      frozen: false,
      operatorMode: "direct",
      pendingPreview: false,
      planItems: [{ id: "i1", title: "Grande És", kind: "Música", current: true }],
      updatedAt: T0,
    },
  });
  assert.equal(heartbeat.forcePrincipal, false);
  assert.deepEqual(heartbeat.applied, []);
  // Estado refletido gigante é recusado inteiro.
  assert.equal(
    remoteStateSnapshotSchema.safeParse({
      ...heartbeat.state,
      phrase: "x".repeat(2001),
    }).success,
    false,
  );
});

// ---------------------------------------------- estado refletido por papel

test("estado refletido é recortado pelo papel (menor privilégio)", () => {
  const snapshot: RemoteStateSnapshot = {
    phrase: "Atual",
    nextPhrase: "Próxima",
    title: "Música",
    displayMode: "content",
    emergency: false,
    frozen: false,
    operatorMode: "direct",
    pendingPreview: false,
    planItems: [{ id: "i1", title: "Música", kind: "Música", current: true }],
    stageMessageText: "Repete o refrão",
    updatedAt: T0,
  };
  // Leitura: só frase atual/próxima.
  const leitura = snapshotForRole(snapshot, "leitura");
  assert.equal(leitura.phrase, "Atual");
  assert.deepEqual(leitura.planItems, []);
  assert.equal(leitura.stageMessageText, undefined);
  // Avançar vê o plano, mas não o aviso do palco.
  const avancar = snapshotForRole(snapshot, "avancar");
  assert.equal(avancar.planItems.length, 1);
  assert.equal(avancar.stageMessageText, undefined);
  // Mensagens vê o aviso, mas não o plano.
  const mensagens = snapshotForRole(snapshot, "mensagens");
  assert.deepEqual(mensagens.planItems, []);
  assert.equal(mensagens.stageMessageText, "Repete o refrão");
  // Completo vê tudo.
  const completo = snapshotForRole(snapshot, "completo");
  assert.equal(completo.planItems.length, 1);
  assert.equal(completo.stageMessageText, "Repete o refrão");
});

test("conexão: dispositivo visto há pouco e operador publicando", () => {
  const seen = approvedDevice({ lastSeenAt: T0 });
  assert.equal(isDeviceConnected(seen, T0 + 5000), true);
  assert.equal(isDeviceConnected(seen, T0 + 60_000), false);
  assert.equal(
    isDeviceConnected(device({ lastSeenAt: T0 }), T0 + 1000),
    false,
  );
  assert.equal(isOperatorOnline(T0, T0 + 5000), true);
  assert.equal(isOperatorOnline(T0, T0 + 60_000), false);
  assert.equal(isOperatorOnline(undefined, T0), false);
});

test("operador principal: posto ocupado, sumido substituível, assumir explícito", () => {
  const base = {
    currentPrincipalId: "aba-1",
    principalSeenAt: T0,
    candidateId: "aba-2",
    now: T0 + 1000,
  };
  assert.equal(canBecomePrincipal(base), false);
  assert.equal(canBecomePrincipal({ ...base, candidateId: "aba-1" }), true);
  assert.equal(canBecomePrincipal({ ...base, force: true }), true);
  assert.equal(canBecomePrincipal({ ...base, now: T0 + 60_000 }), true);
  assert.equal(
    canBecomePrincipal({ candidateId: "aba-2", now: T0 }),
    true,
  );
});

test("auditoria legível e nome de dispositivo saneado", () => {
  assert.equal(
    auditLabel({ type: "next", deviceName: "Celular do ministro" }),
    "Avançar (Celular do ministro)",
  );
  assert.equal(
    auditLabel({
      type: "stageMessage",
      deviceName: "Celular",
      payload: { text: "Repete o refrão" },
    }),
    "Mensagem para o palco: “Repete o refrão” (Celular)",
  );
  assert.equal(normalizeDeviceName("  Ministro  "), "Ministro");
  assert.equal(normalizeDeviceName(""), "Celular");
  assert.equal(normalizeDeviceName(undefined), "Celular");
  assert.equal(normalizeDeviceName("x".repeat(100)).length, 60);
});

// ------------------------------------------------- configuração e migração

test("configuração do remoto: padrão desligado, clamp e migração tolerante", () => {
  assert.deepEqual(defaultRemoteSettings(), {
    enabled: false,
    defaultRole: "avancar",
    sessionHours: 4,
  });
  // Dado antigo/quebrado ganha padrão sem ligar sozinho.
  assert.deepEqual(normalizeRemoteSettings(undefined), defaultRemoteSettings());
  assert.deepEqual(normalizeRemoteSettings("quebrado"), defaultRemoteSettings());
  assert.deepEqual(
    normalizeRemoteSettings({ enabled: "sim", defaultRole: "admin", sessionHours: 99 }),
    { enabled: false, defaultRole: "avancar", sessionHours: 12 },
  );
  assert.deepEqual(
    normalizeRemoteSettings({ enabled: true, defaultRole: "completo", sessionHours: 0 }),
    { enabled: true, defaultRole: "completo", sessionHours: 1 },
  );
  const patched = withRemoteSettings(defaultRemoteSettings(), {
    enabled: true,
  });
  assert.equal(patched.enabled, true);
  assert.equal(patched.defaultRole, "avancar");

  // Settings antigo (sem remote) migra no clamp; schema entrega
  // undefined para a nuvem preservar o que já está gravado.
  const clamped = clampSettings({ themeIndex: 0 });
  assert.deepEqual(clamped.remote, defaultRemoteSettings());
  const parsedOld = settingsSchema.parse({
    themeIndex: 0,
    wordMs: 420,
    bpm: 96,
    sensitivity: 1,
    pulseMode: "off",
  });
  assert.equal(parsedOld.remote, undefined);
  const parsedNew = settingsSchema.parse({
    themeIndex: 0,
    wordMs: 420,
    bpm: 96,
    sensitivity: 1,
    pulseMode: "off",
    remote: { enabled: true, defaultRole: "mensagens", sessionHours: 3 },
  });
  assert.deepEqual(parsedNew.remote, {
    enabled: true,
    defaultRole: "mensagens",
    sessionHours: 3,
  });
});

test("aba/snapshot antigos sinalizam remoteAbsent para preservar o atual", () => {
  const snapshot = parseStoredSnapshot({
    songs: [],
    setlist: [],
    settings: { themeIndex: 0 },
    updatedAt: new Date(T0).toISOString(),
  });
  assert.equal(snapshot?.remoteAbsent, true);
  assert.equal(snapshot?.settings.remote.enabled, false);

  const message = parseLocalStateMessage({
    type: "local-state",
    originId: "aba-antiga",
    songs: [],
    setlist: [],
    settings: {
      themeIndex: 0,
      wordMs: 420,
      bpm: 96,
      sensitivity: 1,
      pulseMode: "off",
    },
    sentAt: T0,
  });
  assert.equal(message?.remoteAbsent, true);
});

test("backup v8 carrega a preferência; backup antigo sinaliza ausência", () => {
  const settings = {
    ...DEFAULT_SETTINGS,
    remote: withRemoteSettings(DEFAULT_SETTINGS.remote, {
      enabled: true,
      defaultRole: "mensagens",
      sessionHours: 6,
    }),
  };
  const file = createBackup({
    songs: [],
    setlist: [],
    settings,
    services: [],
    activeServiceId: null,
  });
  assert.equal(file.version, 11); // Fase 19: backup v11
  // Dispositivo/token nunca entram no backup.
  assert.ok(!JSON.stringify(file).includes("tokenHash"));
  const parsed = parseBackup(JSON.stringify(file));
  assert.ok(parsed.ok);
  if (parsed.ok) {
    assert.equal(parsed.data.remoteAbsent, false);
    assert.deepEqual(parsed.data.settings.remote, settings.remote);
  }
  // Backup v7 (sem remote) continua importável e sinaliza ausência.
  const old = JSON.parse(JSON.stringify(file)) as Record<string, unknown>;
  old.version = 7;
  // Arquivo antigo de verdade não tinha soma/origem/tipo (Fase 19).
  delete old.checksum;
  delete old.origin;
  delete old.kind;
  delete (old.settings as Record<string, unknown>).remote;
  const oldParsed = parseBackup(old);
  assert.ok(oldParsed.ok);
  if (oldParsed.ok) {
    assert.equal(oldParsed.data.remoteAbsent, true);
    assert.equal(oldParsed.data.settings.remote.enabled, false);
  }
});

// ------------------------------------------------ ProjectionState v9

function baseState(extra: Partial<ProjectionState> = {}): ProjectionState {
  return {
    version: 9,
    phrase: "Grande és, Senhor",
    nextPhrase: "Teu amor não falha",
    songTitle: "Grande És",
    section: "Verso 1",
    themeIndex: 0,
    wordMs: 420,
    emergency: false,
    phraseKey: "teste",
    updatedAt: T0,
    ...extra,
  };
}

test("ProjectionState v9: resumo do remoto saneado; antigo ganha padrão", () => {
  const parsed = parseProjectionState({
    ...baseState(),
    remote: {
      connectedDevices: 2,
      pendingDevices: 1,
      lastCommandAt: T0,
      lastCommandLabel: "Avançar (Celular do ministro)",
    },
  });
  assert.equal(parsed?.version, 14); // adendo D33: estado normaliza para v14
  assert.equal(parsed?.remote?.connectedDevices, 2);
  assert.equal(parsed?.remote?.lastCommandLabel, "Avançar (Celular do ministro)");

  // Estado v8 (sem remote) continua válido e ganha o resumo zerado.
  const old = parseProjectionState({ ...baseState(), version: 8, remote: undefined });
  assert.equal(old?.version, 14); // adendo D33: estado normaliza para v14
  assert.deepEqual(old?.remote, { connectedDevices: 0, pendingDevices: 0 });

  // Resumo quebrado saneia campo a campo, sem derrubar o estado.
  assert.deepEqual(
    normalizeRemoteProjection({
      connectedDevices: -3,
      pendingDevices: "muitos",
      lastCommandAt: "ontem",
      lastCommandLabel: "   ",
    }),
    { connectedDevices: 0, pendingDevices: 0 },
  );
  assert.equal(
    normalizeRemoteProjection({ connectedDevices: 500 }).connectedDevices,
    100,
  );
});

test("resumo do remoto é imediato na resolução ao vivo (prévia/congelado)", () => {
  const preview = baseState({ phrase: "Prévia" });
  const live = baseState({ phrase: "Ao vivo" });
  const resolved = resolveLiveState({
    preview,
    live,
    mode: "preview",
    commands: { ...DEFAULT_LIVE_COMMANDS, frozen: true },
    remote: { connectedDevices: 3, pendingDevices: 0 },
  });
  // Conteúdo congelado não muda, mas o status do remoto vale na hora.
  assert.equal(resolved.phrase, "Ao vivo");
  assert.equal(resolved.version, 14); // adendo D33: estado normaliza para v14
  assert.equal(resolved.remote?.connectedDevices, 3);
});
