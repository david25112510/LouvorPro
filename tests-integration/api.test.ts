import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_SETTINGS } from "../lib/schemas";
import type { SyncSnapshot } from "../lib/sync";

/**
 * Integração real (Saneamento P1-8): API + PostgreSQL isolado.
 * Roda no CI (serviço postgres + app de teste) ou local com
 * docker-compose.test.yml. Sem LOUVORPRO_TEST_BASE_URL, os testes
 * são pulados DECLARADAMENTE — nunca fingem prova.
 */
const BASE = process.env.LOUVORPRO_TEST_BASE_URL;
const skip = BASE ? false : "sem LOUVORPRO_TEST_BASE_URL (banco/app de teste)";

class Client {
  cookies = new Map<string, string>();
  async call(path: string, init: RequestInit = {}) {
    const headers = new Headers(init.headers);
    headers.set("Content-Type", "application/json");
    const cookie = [...this.cookies.entries()]
      .map(([k, v]) => `${k}=${v}`)
      .join("; ");
    if (cookie) headers.set("Cookie", cookie);
    const response = await fetch(`${BASE}${path}`, { ...init, headers });
    for (const setCookie of response.headers.getSetCookie?.() ?? []) {
      const [pair] = setCookie.split(";");
      const eq = pair.indexOf("=");
      if (eq > 0) this.cookies.set(pair.slice(0, eq), pair.slice(eq + 1));
    }
    const data = (await response.json().catch(() => null)) as Record<
      string,
      unknown
    > | null;
    return { status: response.status, data };
  }
  post(path: string, body: unknown) {
    return this.call(path, { method: "POST", body: JSON.stringify(body) });
  }
  put(path: string, body: unknown) {
    return this.call(path, { method: "PUT", body: JSON.stringify(body) });
  }
}

const stamp = Date.now();
const emailA = `integracao-a-${stamp}@teste.local`;
const emailB = `integracao-b-${stamp}@teste.local`;
const password = "senha-de-teste-123";

function snapshot(title: string, extra: Record<string, unknown> = {}) {
  return {
    songs: [
      {
        id: "musica-1",
        title,
        phrases: [{ id: "f1", text: "Letra de teste" }],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ],
    setlist: ["musica-1"],
    // O PUT exige as preferências básicas do snapshot, como no cliente.
    // Um objeto vazio é inválido e não chega ao controle de versão.
    settings: DEFAULT_SETTINGS,
    services: [],
    activeServiceId: null,
    updatedAt: new Date().toISOString(),
    ...extra,
  };
}

test("integração: health + cadastro/login/logout/sessões", { skip }, async () => {
  const a = new Client();
  assert.equal((await a.call("/api/health")).status, 200);
  const reg = await a.post("/api/auth/register", {
    name: "Conta A",
    email: emailA,
    password,
    aceitePrivacidade: true,
  });
  assert.equal(reg.status, 202);
  assert.equal(a.cookies.size, 0, "cadastro não abre sessão");
  // Enumeração fechada: recadastro não confirma existência.
  const again = await new Client().post("/api/auth/register", {
    email: emailA,
    password,
  });
  assert.deepEqual(again, reg, "cadastro e recadastro são indistinguíveis");
  assert.equal((await a.post("/api/auth/login", { email: emailA, password })).status, 200);
  assert.equal((await a.call("/api/auth/me")).data?.user !== null, true);
  assert.equal((await a.post("/api/auth/logout", {})).status, 200);
  const bad = await a.post("/api/auth/login", { email: emailA, password: "errada-123" });
  assert.equal(bad.status, 401);
  const ok = await a.post("/api/auth/login", { email: emailA, password });
  assert.equal(ok.status, 200);
});

test("integração: sync concorrente — base velha recebe 409, reenvio deduplica", { skip }, async () => {
  const a = new Client();
  const secondDevice = new Client();
  assert.equal((await a.post("/api/auth/login", { email: emailA, password })).status, 200);
  assert.equal((await secondDevice.post("/api/auth/login", { email: emailA, password })).status, 200);

  // A validação continua rejeitando preferências inválidas: essa
  // requisição não deve consumir a operação nem avançar a versão.
  const invalid = await a.put(
    "/api/state",
    snapshot("Inválida", { settings: {}, syncOperationId: `op-${stamp}-1`, syncBaseVersion: 0 }),
  );
  assert.equal(invalid.status, 400);
  const first = await a.put(
    "/api/state",
    snapshot("Versão 1", { syncOperationId: `op-${stamp}-1`, syncBaseVersion: 0 }),
  );
  assert.equal(first.status, 200, String(first.data?.error ?? "primeiro snapshot"));
  const committed = first.data?.snapshot as SyncSnapshot | undefined;
  const version = committed?.syncMeta?.serverVersion;
  assert.equal(version, 1);
  assert.equal(committed?.songs[0]?.title, "Versão 1");
  // Outro aparelho com a mesma base antiga: conflito, sem sobrescrever.
  const stale = await secondDevice.put(
    "/api/state",
    snapshot("Sobrescrita", { syncOperationId: `op-${stamp}-2`, syncBaseVersion: 0 }),
  );
  assert.equal(stale.status, 409);
  assert.equal(stale.data?.conflict, true);
  const current = stale.data?.snapshot as SyncSnapshot | undefined;
  assert.equal(current?.syncMeta?.serverVersion, version);
  assert.equal(current?.songs[0]?.title, "Versão 1");
  // Reenvio da operação já aplicada: confirma sem reaplicar.
  const resend = await a.put(
    "/api/state",
    snapshot("Versão 1", { syncOperationId: `op-${stamp}-1`, syncBaseVersion: 0 }),
  );
  assert.equal(resend.status, 200);
  assert.equal(resend.data?.deduplicated, true);
  assert.equal((resend.data?.snapshot as SyncSnapshot)?.syncMeta?.serverVersion, version);
  // Exclusão vira tombstone e base velha não ressuscita.
  const deleted = await a.put("/api/state", {
    ...snapshot("x", { syncOperationId: `op-${stamp}-3`, syncBaseVersion: version }),
    songs: [],
    setlist: [],
  });
  assert.equal(deleted.status, 200);
  const deletedState = deleted.data?.snapshot as SyncSnapshot | undefined;
  assert.deepEqual(deletedState?.songs, []);
  assert.equal(deletedState?.syncMeta?.serverVersion, 2);
  assert.ok(deletedState?.tombstones?.some((t) =>
    t.entityType === "song" && t.clientId === "musica-1" && t.version === 2,
  ));
  const resurrect = await secondDevice.put(
    "/api/state",
    snapshot("Ressuscitada", {
      syncOperationId: `op-${stamp}-4`,
      syncBaseVersion: version,
    }),
  );
  // Base anterior à exclusão: 409 (versão avançou) — nunca volta sozinha.
  assert.equal(resurrect.status, 409);
  const persisted = await a.call("/api/state");
  assert.equal(persisted.status, 200);
  const state = persisted.data?.snapshot as SyncSnapshot | undefined;
  assert.deepEqual(state?.songs, []);
  assert.equal(state?.syncMeta?.serverVersion, 2);
});

test("integração: isolamento entre contas e igreja/convite/permissão", { skip }, async () => {
  const b = new Client();
  await b.post("/api/auth/register", { email: emailB, password, aceitePrivacidade: true });
  assert.equal((await b.post("/api/auth/login", { email: emailB, password })).status, 200);
  const stateB = await b.call("/api/state");
  const songsB = (stateB.data?.snapshot as { songs?: unknown[] })?.songs ?? [];
  assert.equal(songsB.length, 0); // nada da conta A vazou

  const a = new Client();
  await a.post("/api/auth/login", { email: emailA, password });
  const church = await a.post("/api/igrejas", { name: "Igreja Integração" });
  assert.ok([200, 201].includes(church.status), `igreja: ${church.status}`);
  const churchId = (church.data?.church as { id?: string })?.id;
  assert.ok(churchId);
  // B sem vínculo: a igreja "não existe" (404, sem vazar).
  assert.equal((await b.call(`/api/igrejas/${churchId}`)).status, 404);
  const invite = await a.post(`/api/igrejas/${churchId}/convites`, {
    role: "leitura",
  });
  assert.ok([200, 201].includes(invite.status));
  const code = invite.data?.code as string | undefined;
  assert.ok(code, "convite devolve código uma vez");
  const accepted = await b.post("/api/convites/aceitar", { code });
  assert.ok([200, 201].includes(accepted.status));
  // Leitura não escreve na biblioteca compartilhada.
  const write = await b.post(`/api/igrejas/${churchId}/biblioteca`, {
    id: "x",
    title: "Não pode",
    phrases: [],
  });
  assert.ok([401, 403].includes(write.status), `escrita leitura: ${write.status}`);
});

test("integração: remoto — revogar cancela comando pendente", { skip }, async () => {
  const operator = new Client();
  await operator.post("/api/auth/login", { email: emailA, password });
  const pairing = await operator.post("/api/remoto/pareamento", {});
  assert.equal(pairing.status, 200);
  const device = new Client();
  const paired = await device.post("/api/remoto/parear", {
    code: pairing.data?.code,
    deviceName: "Celular integração",
  });
  assert.equal(paired.status, 200);
  const deviceId = paired.data?.deviceId as string;
  const approve = await operator.call(`/api/remoto/dispositivos/${deviceId}`, {
    method: "PATCH",
    body: JSON.stringify({ action: "approve", role: "completo", sessionHours: 1 }),
  });
  assert.equal(approve.status, 200);
  const command = await device.post("/api/remoto/comando", {
    clientCommandId: `cmd-${stamp}`,
    clientSeq: 1,
    type: "next",
    payload: {},
  });
  assert.equal(command.status, 200);
  const revoke = await operator.call(`/api/remoto/dispositivos/${deviceId}`, {
    method: "PATCH",
    body: JSON.stringify({ action: "revoke" }),
  });
  assert.equal(revoke.status, 200);
  const heartbeat = await operator.post("/api/remoto/operador", {
    instanceId: `operador-${stamp}`,
    forcePrincipal: true,
    state: {
      phrase: "",
      nextPhrase: "",
      title: "",
      displayMode: "content",
      emergency: false,
      frozen: false,
      operatorMode: "direct",
      pendingPreview: false,
      planItems: [],
      updatedAt: Date.now(),
    },
    applied: [],
  });
  assert.equal(heartbeat.status, 200);
  assert.deepEqual(heartbeat.data?.commands, []);
  const audit = heartbeat.data?.audit as { status?: string }[];
  assert.equal(audit?.[0]?.status, "cancelled");
});

test("integração: exportação da conta e recuperação genérica", { skip }, async () => {
  const a = new Client();
  await a.post("/api/auth/login", { email: emailA, password });
  assert.equal((await a.call("/api/conta/exportar")).status, 405);
  assert.equal((await a.post("/api/conta/exportar", {})).status, 400);
  assert.equal((await a.post("/api/conta/exportar", { password: "incorreta" })).status, 401);
  assert.equal((await new Client().post("/api/conta/exportar", { password })).status, 401);
  const exported = await a.post("/api/conta/exportar", { password });
  assert.equal(exported.status, 200);
  assert.ok(!JSON.stringify(exported.data).includes("passwordHash"));
  const recovery = await new Client().post("/api/auth/recuperar", {
    email: `ninguem-${stamp}@teste.local`,
  });
  assert.equal(recovery.status, 200); // genérico, sem enumerar
});

test("integração: cadastros concorrentes não enumeram nem alteram conta existente", { skip }, async () => {
  const email = `cadastro-concorrente-${stamp}@teste.local`;
  const clients = [new Client(), new Client()];
  const replies = await Promise.all(clients.map(c => c.post("/api/auth/register", {
    email, password, aceitePrivacidade: true,
  })));
  assert.equal(replies[0].status, 202);
  assert.deepEqual(replies[1], replies[0]);
  assert.ok(clients.every(c => c.cookies.size === 0));
  const otherPassword = "outra-senha-123";
  const duplicate = await new Client().post("/api/auth/register", {
    email, password: otherPassword, aceitePrivacidade: true,
  });
  assert.deepEqual(duplicate, replies[0]);
  assert.equal((await new Client().post("/api/auth/login", { email, password: otherPassword })).status, 401);
  assert.equal((await new Client().post("/api/auth/login", { email, password })).status, 200);
});

test("integração: login de conta bloqueada não enumera conta", { skip }, async () => {
  const email = `bloqueio-${stamp}@teste.local`;
  const a = new Client();
  await a.post("/api/auth/register", { email, password, aceitePrivacidade: true });
  for (let i = 0; i < 5; i++) {
    assert.equal((await a.post("/api/auth/login", { email, password: "errada-123" })).status, 401);
  }
  const locked = await a.post("/api/auth/login", { email, password });
  const unknown = await a.post("/api/auth/login", { email: `desconhecido-${stamp}@teste.local`, password });
  assert.equal(locked.status, 401);
  assert.deepEqual(locked, unknown);
  assert.equal(a.cookies.size, 0);
});
