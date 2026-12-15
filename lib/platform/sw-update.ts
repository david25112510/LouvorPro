/**
 * Atualização segura do PWA (Fase 14, decisão D23).
 *
 * O service worker novo instala em segundo plano e espera: este
 * módulo avisa a interface ("nova versão disponível — atualizar
 * quando puder") e só aplica (SKIP_WAITING + recarregar uma vez)
 * quando o operador confirma, fora do modo culto. Nunca há reload
 * forçado no meio do culto.
 */

import { isDesktop } from "./api";

type UpdateListener = (updateAvailable: boolean) => void;

const listeners = new Set<UpdateListener>();
let registration: ServiceWorkerRegistration | null = null;
let updateAvailable = false;
let userConfirmedUpdate = false;
let reloading = false;

function notify(): void {
  for (const listener of listeners) {
    try {
      listener(updateAvailable);
    } catch {
      // Ouvinte quebrado não pode derrubar o registro do PWA.
    }
  }
}

function markUpdateAvailable(): void {
  if (updateAvailable) return;
  updateAvailable = true;
  notify();
}

/** Assina "nova versão disponível"; devolve o cancelamento. */
export function subscribeAppUpdate(listener: UpdateListener): () => void {
  listeners.add(listener);
  listener(updateAvailable);
  return () => listeners.delete(listener);
}

export function isAppUpdateAvailable(): boolean {
  return updateAvailable;
}

/**
 * Registra o service worker e acompanha atualizações. Em
 * desenvolvimento não registra (cache atrapalha o HMR), como antes.
 */
export function registerServiceWorker(): void {
  // Aplicativo Windows (Fase 20): os arquivos já moram no computador e
  // a atualização é do instalador — service worker aqui só serviria
  // versão velha depois de atualizar o app. Não registra.
  if (isDesktop()) return;
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
    return;
  }
  if (process.env.NODE_ENV !== "production") return;

  // Recarrega uma única vez, só depois da confirmação do operador:
  // a troca de controlador por si só (primeira instalação) não
  // recarrega nada.
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!userConfirmedUpdate || reloading) return;
    reloading = true;
    window.location.reload();
  });

  navigator.serviceWorker
    .register("/sw.js")
    .then((reg) => {
      registration = reg;
      // Já havia versão esperando de uma visita anterior.
      if (reg.waiting && navigator.serviceWorker.controller) {
        markUpdateAvailable();
      }
      reg.addEventListener("updatefound", () => {
        const installing = reg.installing;
        if (!installing) return;
        installing.addEventListener("statechange", () => {
          // Instalou e há controlador atual = atualização esperando
          // confirmação (primeira instalação não é "atualização").
          if (
            installing.state === "installed" &&
            navigator.serviceWorker.controller
          ) {
            markUpdateAvailable();
          }
        });
      });
    })
    .catch(() => {
      // Sem service worker o app segue online normalmente.
    });
}

/** Procura versão nova (fora do modo culto; quem chama decide). */
export function checkForAppUpdate(): void {
  registration?.update().catch(() => {
    // Offline/servidor fora: tenta de novo na próxima abertura.
  });
}

/**
 * Aplica a atualização com confirmação do operador: manda a versão
 * esperando assumir e recarrega uma vez na troca de controlador.
 * Sem versão esperando, não faz nada (nunca reload forçado).
 */
export function applyAppUpdate(): boolean {
  const waiting = registration?.waiting;
  if (!waiting) return false;
  userConfirmedUpdate = true;
  waiting.postMessage({ type: "SKIP_WAITING" });
  return true;
}

/**
 * "Preparar para offline" (Saneamento P1-5): pede ao service worker
 * para baixar shell + Bíblia e AGUARDA a confirmação real, arquivo a
 * arquivo. Só devolve `ready: true` com todos os obrigatórios
 * confirmados no cache; falhas vêm nomeadas no relatório. Sem SW
 * ativo, usa a Cache API da página com a mesma validação individual.
 */
export async function precacheForOffline(
  urls: string[],
  onProgress?: (done: number, total: number) => void,
): Promise<import("../offline").PrecacheReport> {
  const { evaluatePrecacheReport } = await import("../offline");
  try {
    if ("serviceWorker" in navigator) {
      const reg = registration ?? (await navigator.serviceWorker.ready);
      const worker = reg.active ?? reg.waiting ?? reg.installing;
      if (worker) {
        const requestId = `precache-${Date.now()}-${Math.random().toString(36).slice(2)}`;
        const report = await new Promise<import("../offline").PrecacheReport>(
          (resolve) => {
            const timeout = window.setTimeout(() => {
              navigator.serviceWorker.removeEventListener("message", onMessage);
              resolve(evaluatePrecacheReport(urls, []));
            }, 120_000);
            const onMessage = (event: MessageEvent) => {
              const data = event.data as {
                type?: string;
                requestId?: string;
                done?: number;
                total?: number;
                results?: { url: string; ok: boolean; error?: string }[];
                assetResults?: { url: string; ok: boolean; error?: string }[];
              };
              if (!data || data.requestId !== requestId) return;
              if (data.type === "PRECACHE_PROGRESS") {
                onProgress?.(data.done ?? 0, data.total ?? urls.length);
              } else if (data.type === "PRECACHE_DONE") {
                window.clearTimeout(timeout);
                navigator.serviceWorker.removeEventListener("message", onMessage);
                const assetFailed = (data.assetResults ?? []).filter(
                  (r) => !r.ok,
                );
                const base = evaluatePrecacheReport(urls, data.results ?? []);
                resolve({
                  ...base,
                  ready: base.ready && assetFailed.length === 0,
                  failed: [...base.failed, ...assetFailed],
                });
              }
            };
            navigator.serviceWorker.addEventListener("message", onMessage);
            worker.postMessage({ type: "PRECACHE_OFFLINE", urls, requestId });
          },
        );
        return report;
      }
    }
    if ("caches" in window) {
      const { APP_CACHE_NAME } = await import("../offline");
      const cache = await caches.open(APP_CACHE_NAME);
      const results: { url: string; ok: boolean; error?: string }[] = [];
      let done = 0;
      for (const url of urls) {
        let ok = false;
        let error = "falha de rede";
        for (let attempt = 0; attempt < 3 && !ok; attempt += 1) {
          try {
            await cache.add(url);
            ok = Boolean(await cache.match(url));
            if (!ok) error = "não ficou no cache";
          } catch (e) {
            error = e instanceof Error ? e.message : "falha de rede";
          }
        }
        results.push({ url, ok, ...(ok ? {} : { error }) });
        done += 1;
        onProgress?.(done, urls.length);
      }
      return evaluatePrecacheReport(urls, results);
    }
  } catch {
    return evaluatePrecacheReport(urls, []);
  }
  return evaluatePrecacheReport(urls, []);
}

/**
 * Limpeza segura de caches antigos do LouvorPro, sob demanda do
 * operador. Nunca apaga o cache atual nem dados do usuário
 * (localStorage/IndexedDB não são caches).
 */
export async function clearOldAppCaches(): Promise<number> {
  try {
    if (!("caches" in window)) return 0;
    const { cachesToDelete } = await import("../offline");
    const names = await caches.keys();
    const toDelete = cachesToDelete(names);
    await Promise.all(toDelete.map((name) => caches.delete(name)));
    return toDelete.length;
  } catch {
    return 0;
  }
}
