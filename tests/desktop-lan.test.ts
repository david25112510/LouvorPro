import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { DesktopLanSession, type LanRequest, type LanResponse } from "../lib/desktop-lan";
import type { RemoteStateSnapshot } from "../lib/types";

const BASE = "http://192.168.1.7:49231";
const IP = "192.168.1.15";
const REMOTE_OPERATOR = "/api/remoto/operador";
const FOLLOW_OPERATOR = "/api/acompanhar/operador";
const snapshot: RemoteStateSnapshot = {
  phrase: "Frase atual", nextPhrase: "Próxima", title: "Ensaio",
  displayMode: "content", emergency: false, frozen: false, operatorMode: "direct",
  pendingPreview: false, planItems: [{ id: "item1", title: "Item privado", kind: "Música", current: true }],
  stageMessageText: "Aviso reservado ao palco", updatedAt: 0,
};
const publicState = {
  kind: "letra", phrase: "Frase atual", nextPhrase: "Próxima", title: "Ensaio",
  // Campo não permitido nem no caso de operador adulterado:
  stageMessageText: "Aviso reservado ao palco", account: "privado", planItems: snapshot.planItems,
};
function body<T>(response: LanResponse): T {
  return response.body as T;
}
function fixture() {
  let time = 1000;
  const room = new DesktopLanSession(() => time);
  const operator = (method: string, path: string, data?: unknown) => room.operator(method, path, data, BASE);
  const mobile = (method: string, path: string, data?: unknown, cookie?: string, more?: Partial<LanRequest>) =>
    room.mobile({ method, path, ip: IP, body: data, cookie, ...more });
  const beat = (applied: unknown[] = []) => operator("POST", REMOTE_OPERATOR, {
    instanceId: "operador-teste", state: { ...snapshot, updatedAt: time }, applied,
  });
  const follow = (requireCode = true, state = publicState) => operator("POST", FOLLOW_OPERATOR, {
    instanceId: "operador-teste", requireCode, state,
  });
  function pair() {
    const generated = operator("POST", "/api/remoto/pareamento", {});
    assert.equal(generated.status, 200);
    const { code } = body<{ code: string }>(generated);
    const result = mobile("POST", "/api/remoto/parear", { code, deviceName: "Celular teste" });
    assert.equal(result.status, 200);
    assert.match(result.cookie ?? "", /HttpOnly; SameSite=Strict/);
    const cookie = result.cookie?.split(";")[0];
    assert.ok(cookie);
    return { id: body<{ deviceId: string }>(result).deviceId, code, cookie };
  }
  function command(type: string, cookie?: string, seq = 1, id = "comando-teste", payload: unknown = {}) {
    return mobile("POST", "/api/remoto/comando", { type, clientSeq: seq, clientCommandId: id, payload }, cookie);
  }
  return { room, operator, mobile, beat, follow, pair, command, advance: (ms: number) => { time += ms; } };
}

test("LAN nasce desligada, não aceita operador ou comando sem sessão pela rede", () => {
  const f = fixture();
  assert.equal(f.room.active(), false);
  assert.equal(f.mobile("POST", REMOTE_OPERATOR, {}).status, 401);
  assert.equal(f.mobile("GET", "/api/acompanhar/estado").body && body<{ status: string }>(f.mobile("GET", "/api/acompanhar/estado")).status, "desligado");
  assert.equal(f.command("next").status, 401);
  f.beat();
  assert.equal(f.room.active(), true);
  assert.equal(f.mobile("POST", REMOTE_OPERATOR, {}).status, 401);
  assert.equal(f.mobile("POST", FOLLOW_OPERATOR, {}).status, 401);
});

test("código de controle de uso único, aprovação explícita, papéis e deduplicação", () => {
  const f = fixture();
  f.beat();
  const { id, code, cookie } = f.pair();
  assert.equal(f.mobile("POST", "/api/remoto/parear", { code }).status, 401);
  assert.equal(f.command("next", cookie).status, 409);
  assert.equal(body<{ state: unknown }>(f.mobile("GET", "/api/remoto/sessao", undefined, cookie)).state, null);
  assert.equal(f.operator("PATCH", `/api/remoto/dispositivos/${id}`, { action: "approve", role: "avancar" }).status, 200);
  assert.equal(f.command("stageMessage", cookie, 1, "mensagem-teste", { text: "Bloqueado" }).status, 403);
  const state = body<{ state: RemoteStateSnapshot }>(f.mobile("GET", "/api/remoto/sessao", undefined, cookie)).state;
  assert.equal(state.phrase, snapshot.phrase);
  assert.equal(state.stageMessageText, undefined);
  assert.equal(f.command("next", cookie).status, 200);
  assert.equal(body<{ duplicate: boolean }>(f.command("next", cookie)).duplicate, true);
  assert.equal(f.command("prev", cookie, 1, "outro-comando").status, 409);
  const { commands, devices } = body<{ commands: { id: string }[]; devices: unknown[] }>(f.beat());
  assert.equal(commands.length, 1);
  assert.ok(!JSON.stringify(devices).includes("token"));
  const ack = f.beat([{ id: commands[0].id, result: "applied" }]);
  assert.equal(body<{ commands: unknown[] }>(ack).commands.length, 0);
  assert.equal(body<{ lastCommand: { status: string } }>(f.mobile("GET", "/api/remoto/sessao", undefined, cookie)).lastCommand.status, "applied");
  f.operator("PATCH", `/api/remoto/dispositivos/${id}`, { action: "setRole", role: "leitura" });
  assert.equal(f.command("next", cookie, 2, "segundo-comando").status, 403);
  assert.equal(body<{ state: RemoteStateSnapshot }>(f.mobile("GET", "/api/remoto/sessao", undefined, cookie)).state.planItems.length, 0);
  f.operator("PATCH", `/api/remoto/dispositivos/${id}`, { action: "revoke" });
  assert.equal(f.command("next", cookie, 3, "terceiro-comando").status, 409);
});

test("fila cancela na revogação; desligar/reiniciar invalida cookies e códigos", () => {
  const f = fixture();
  f.beat();
  const { id, cookie } = f.pair();
  f.operator("PATCH", `/api/remoto/dispositivos/${id}`, { action: "approve" });
  assert.equal(f.command("next", cookie).status, 200);
  f.operator("PATCH", `/api/remoto/dispositivos/${id}`, { action: "revoke" });
  assert.equal(body<{ commands: unknown[] }>(f.beat()).commands.length, 0);
  f.operator("DELETE", REMOTE_OPERATOR);
  assert.equal(f.room.active(), false);
  f.beat();
  assert.equal(f.mobile("GET", "/api/remoto/sessao", undefined, cookie).status, 401);
  f.advance(16_000);
  assert.equal(f.room.active(), false);
  assert.equal(f.mobile("GET", "/api/remoto/sessao", undefined, cookie).status, 401);
  f.beat();
  assert.equal(f.mobile("GET", "/api/remoto/sessao", undefined, cookie).status, 401);
});

test("letra LAN exige código opcional, filtra o estado público, conta leitores e revoga acesso", () => {
  const f = fixture();
  const result = f.follow(true);
  const { code, baseUrl } = body<{ code: string; baseUrl: string }>(result);
  assert.equal(baseUrl, BASE);
  assert.match(code, /^\d{6}$/);
  assert.equal(f.mobile("GET", "/api/acompanhar/estado").status, 401);
  const wrongCode = code === "000000" ? "111111" : "000000";
  assert.equal(f.mobile("POST", "/api/acompanhar/entrar", { code: wrongCode }).status, 401);
  const enter = f.mobile("POST", "/api/acompanhar/entrar", { code });
  const cookie = enter.cookie?.split(";")[0];
  assert.ok(cookie);
  assert.match(enter.cookie ?? "", /HttpOnly; SameSite=Strict/);
  const read = f.mobile("GET", "/api/acompanhar/estado", undefined, cookie, { reader: "leitor-teste" });
  assert.equal(read.status, 200);
  assert.equal(body<{ state: Record<string, unknown> }>(read).state.phrase, publicState.phrase);
  assert.equal(body<{ state: Record<string, unknown> }>(read).state.stageMessageText, undefined);
  assert.equal(body<{ state: Record<string, unknown> }>(read).state.account, undefined);
  assert.ok(read.etag);
  assert.equal(f.mobile("GET", "/api/acompanhar/estado", undefined, cookie, { reader: "leitor-teste", etag: read.etag }).status, 304);
  assert.equal(body<{ readers: number }>(f.follow(true)).readers, 1);
  assert.equal(f.command("next", cookie).status, 401);
  f.operator("PATCH", FOLLOW_OPERATOR, { action: "novo-codigo" });
  assert.equal(f.mobile("GET", "/api/acompanhar/estado", undefined, cookie).status, 401);
  f.follow(false);
  assert.equal(f.mobile("GET", "/api/acompanhar/estado").status, 200);
  f.advance(21_000);
  const stale = f.mobile("GET", "/api/acompanhar/estado");
  assert.equal(body<{ status: string; state?: unknown }>(stale).status, "aguardando");
  assert.equal(body<{ state?: unknown }>(stale).state, undefined);
  f.operator("DELETE", FOLLOW_OPERATOR);
  assert.equal(body<{ status: string }>(f.mobile("GET", "/api/acompanhar/estado")).status, "desligado");
});

test("desligar apenas um serviço preserva o outro e bloqueia tentativas de força bruta", () => {
  const f = fixture();
  f.beat();
  f.follow(false);
  for (let i = 0; i < 10; i += 1) assert.equal(f.mobile("POST", "/api/remoto/parear", { code: "ABCD2345" }).status, 401);
  assert.equal(f.mobile("POST", "/api/remoto/parear", { code: "ABCD2345" }).status, 429);
  f.operator("DELETE", REMOTE_OPERATOR);
  assert.equal(f.room.active(), true);
  assert.equal(body<{ status: string }>(f.mobile("GET", "/api/acompanhar/estado")).status, "ok");
  f.operator("DELETE", FOLLOW_OPERATOR);
  assert.equal(f.room.active(), false);
});

test("ACL nativa LAN exclusiva da main e exportação inclui páginas móveis", () => {
  const operator = JSON.parse(readFileSync("src-tauri/capabilities/default.json", "utf8")) as { windows: string[]; permissions: string[] };
  const projection = JSON.parse(readFileSync("src-tauri/capabilities/projecao.json", "utf8")) as { permissions: string[] };
  assert.deepEqual(operator.windows, ["main"]);
  for (const permission of ["allow-lan-start", "allow-lan-stop", "allow-lan-reply"]) {
    assert.ok(operator.permissions.includes(permission));
    assert.ok(!projection.permissions.includes(permission));
  }
  const build = readFileSync("scripts/desktop-front.mjs", "utf8");
  assert.match(build, /join\("remoto", "index.html"\)/);
  assert.match(build, /join\("acompanhar", "index.html"\)/);
});
