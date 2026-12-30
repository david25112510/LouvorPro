/** IPC da janela principal: o desktop usa a rede local integrada; a
 * versão web continua usando sua API da própria origem ou a nuvem.
 * Nenhum fetch do operador é feito pela interface LAN. */
import { DesktopLanSession, type LanRequest, type LanResponse } from "../desktop-lan";
import { apiUrl, isDesktop } from "./api";

type NativeRequest = LanRequest & { id: string };

const session = new DesktopLanSession();
let baseUrl: string | null = null;
let unlisten: (() => void) | null = null;
let queue: Promise<unknown> = Promise.resolve();

async function start() {
  const { invoke } = await import("@tauri-apps/api/core");
  if (!unlisten) {
    const { getCurrentWebviewWindow } = await import("@tauri-apps/api/webviewWindow");
    const current = getCurrentWebviewWindow();
    if (current.label !== "main") throw new Error("Apenas o operador pode ativar a rede local.");
    // O pedido HTTP é encaminhado somente à main; correlacionado e limitado
    // pelo Rust. Nunca executa ações de operador nesta superfície.
    unlisten = await current.listen<NativeRequest>("louvorpro:lan-request", (event) => {
      const { id, ...request } = event.payload;
      let response: LanResponse;
      try {
        response = session.mobile(request);
      } catch {
        response = { status: 500, body: { error: "Falha no canal local." } };
      }
      void invoke("lan_reply", { id, response }).catch(() => undefined);
    });
  }
  try {
    // Idempotente, renova o lease nativo de funcionamento a cada heartbeat.
    const previous = baseUrl;
    baseUrl = await invoke<string>("lan_start");
    // Endereço/porta alterados (rede reiniciada) nunca herdam sessões.
    if (previous && previous !== baseUrl) session.reset();
  } catch (error) {
    session.reset();
    baseUrl = null;
    unlisten?.();
    unlisten = null;
    throw new Error(typeof error === "string" ? error : "Não foi possível ativar a rede local.");
  }
}

async function stop() {
  const { invoke } = await import("@tauri-apps/api/core");
  baseUrl = null;
  session.reset();
  // Revoga primeiro em memória; mesmo se o IPC falhar, nenhum comando
  // volta a ser aceito. O lease nativo expira sem heartbeats.
  try { await invoke("lan_stop"); } finally { unlisten?.(); unlisten = null; }
}

async function localRequest(path: string, init: RequestInit): Promise<Response> {
  const method = init.method ?? "GET";
  if (method === "POST" && ["/api/remoto/operador", "/api/acompanhar/operador"].includes(path)) {
    await start();
  }
  let body: unknown;
  if (typeof init.body === "string") body = JSON.parse(init.body) as unknown;
  const result = session.operator(method, path, body, baseUrl ?? "");
  // DELETE desativa um dos canais. Fecha o listener quando não houver
  // outro ativo; uma revogação total com o painel ligado o reabre no
  // heartbeat seguinte, sem reaproveitar nenhuma sessão.
  if (method === "DELETE" && ["/api/remoto/operador", "/api/acompanhar/operador"].includes(path) && !session.active() && baseUrl) {
    await stop().catch(() => undefined);
  }
  return new Response(JSON.stringify(result.body), {
    status: result.status,
    headers: { "Content-Type": "application/json" },
  });
}

/** Compatível com o contrato dos hooks web existentes. A fila administra
 * somente início/fim da ponte no desktop, evitando races entre os painéis. */
export function operatorRequest(path: string, init: RequestInit = {}): Promise<Response> {
  if (!isDesktop()) return fetch(apiUrl(path), init);
  if (init.method === "DELETE") {
    if (path === "/api/remoto/operador") session.disableRemote();
    if (path === "/api/acompanhar/operador") session.disableFollow();
  }
  const result = queue.then(() => localRequest(path, init), () => localRequest(path, init));
  queue = result.then(() => undefined, () => undefined);
  return result;
}
