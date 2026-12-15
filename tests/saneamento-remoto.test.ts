import assert from "node:assert/strict";
import { test } from "node:test";
import {
  commandDispatchDecision,
  resolveRemoteMode,
  shouldApplyCommand,
} from "../lib/remote";
import {
  remoteStore,
  resetRemoteMemoryForTests,
} from "../lib/server/remote";

/**
 * Saneamento P0-1 — regressão: comando pendente de dispositivo
 * revogado/expirado nunca é despachado nem aplicado; desligar o
 * remoto cancela a fila; implantação pública sem banco não habilita
 * modo local sem autenticação.
 */

const NOW = 1_700_000_000_000;

async function approvedDevice(role: "completo" | "avancar" = "completo") {
  resetRemoteMemoryForTests();
  const store = await remoteStore();
  const device = await store.createDevice({
    roomKey: "local",
    name: "Celular",
    tokenHash: "hash-teste",
    role,
    now: NOW,
  });
  await store.transitionDevice(
    "local",
    device.id,
    { action: "approve", role, sessionHours: 4 },
    NOW,
  );
  const fresh = await store.deviceByTokenHash("hash-teste");
  assert.ok(fresh);
  return { store, device: fresh };
}

test("P0-1: revogar cancela comando pendente — fila não despacha", async () => {
  const { store, device } = await approvedDevice();
  const queued = await store.enqueueCommand(
    device,
    { clientCommandId: "cmd-0001", clientSeq: 1, type: "next" },
    NOW + 1000,
  );
  assert.equal(queued.ok, true);
  await store.transitionDevice("local", device.id, { action: "revoke" }, NOW + 2000);
  const pending = await store.pendingCommands("local", NOW + 3000);
  assert.equal(pending.length, 0);
  const audit = await store.audit("local", 10);
  assert.equal(audit[0]?.status, "cancelled");
});

test("P0-1: desligar (revokeAll) cancela a fila inteira", async () => {
  const { store, device } = await approvedDevice();
  await store.enqueueCommand(
    device,
    { clientCommandId: "cmd-0002", clientSeq: 1, type: "emergency" },
    NOW + 1000,
  );
  await store.revokeAllDevices("local", NOW + 2000);
  assert.equal((await store.pendingCommands("local", NOW + 3000)).length, 0);
  assert.equal((await store.audit("local", 10))[0]?.status, "cancelled");
});

test("P0-1: enqueue com registro velho após revogação é recusado", async () => {
  const { store, device } = await approvedDevice();
  await store.transitionDevice("local", device.id, { action: "revoke" }, NOW + 1000);
  // `device` é o objeto lido antes da revogação (corrida rota × operador).
  const result = await store.enqueueCommand(
    device,
    { clientCommandId: "cmd-0003", clientSeq: 1, type: "next" },
    NOW + 2000,
  );
  assert.equal(result.ok, false);
  assert.equal((await store.pendingCommands("local", NOW + 3000)).length, 0);
});

test("P0-1: trocar papel rejeita pendente sem permissão no novo papel", async () => {
  const { store, device } = await approvedDevice("completo");
  await store.enqueueCommand(
    device,
    { clientCommandId: "cmd-0004", clientSeq: 1, type: "emergency" },
    NOW + 1000,
  );
  await store.transitionDevice(
    "local",
    device.id,
    { action: "setRole", role: "avancar" },
    NOW + 2000,
  );
  assert.equal((await store.pendingCommands("local", NOW + 3000)).length, 0);
  assert.equal((await store.audit("local", 10))[0]?.status, "rejected");
});

test("P0-1: dispositivo expirado cancela pendente no despacho", async () => {
  const { store, device } = await approvedDevice();
  await store.enqueueCommand(
    device,
    { clientCommandId: "cmd-0005", clientSeq: 1, type: "next" },
    NOW + 1000,
  );
  // Sessão de 4h vencida (comando também vencido pelo TTL curto:
  // expiração do comando manda primeiro — decisão pura abaixo cobre
  // o caso sessão vencida com comando dentro do TTL).
  const decision = commandDispatchDecision({
    device: { status: "approved", role: "completo", expiresAt: NOW },
    command: { type: "next", expiresAt: NOW + 60_000 },
    now: NOW + 1000,
  });
  assert.equal(decision, "cancelado");
  assert.equal(
    (await store.pendingCommands("local", NOW + 5 * 3_600_000)).length,
    0,
  );
});

test("P0-1: comando em trânsito de revogado não é aplicado pelo operador", () => {
  const command = {
    id: "c1",
    deviceId: "d1",
    type: "next" as const,
    expiresAt: NOW + 10_000,
  };
  assert.equal(
    shouldApplyCommand({
      command,
      appliedIds: new Set(),
      now: NOW,
      locallyRevokedDeviceIds: new Set(["d1"]),
    }),
    false,
  );
  assert.equal(
    shouldApplyCommand({
      command,
      appliedIds: new Set(),
      now: NOW,
      devices: [
        {
          id: "d1",
          name: "Celular",
          role: "completo",
          status: "revoked",
          connected: false,
          createdAt: NOW,
        },
      ],
    }),
    false,
  );
  assert.equal(
    shouldApplyCommand({ command, appliedIds: new Set(), now: NOW }),
    true,
  );
});

test("P0-1: sem banco e sem opt-in, modo local não habilita em produção", () => {
  assert.equal(
    resolveRemoteMode({
      databaseConfigured: false,
      localOptIn: false,
      nodeEnv: "production",
    }),
    "indisponivel",
  );
  assert.equal(
    resolveRemoteMode({
      databaseConfigured: false,
      localOptIn: true,
      nodeEnv: "production",
    }),
    "local",
  );
  assert.equal(
    resolveRemoteMode({
      databaseConfigured: true,
      localOptIn: false,
      nodeEnv: "production",
    }),
    "nuvem",
  );
});

test("P0-1: duplicado não reaplica e fila válida continua despachando", async () => {
  const { store, device } = await approvedDevice();
  const input = { clientCommandId: "cmd-0006", clientSeq: 1, type: "next" as const };
  assert.equal((await store.enqueueCommand(device, input, NOW + 1000)).ok, true);
  const dup = await store.enqueueCommand(device, input, NOW + 1500);
  assert.equal(dup.ok && dup.duplicate, true);
  const pending = await store.pendingCommands("local", NOW + 2000);
  assert.equal(pending.length, 1);
});
