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
 * "Preparar para offline": pede ao service worker para baixar o
 * shell + Bíblia (URLs de lib/offline.ts). Sem service worker
 * ativo, baixa pela Cache API da página como reserva.
 */
export async function precacheForOffline(urls: string[]): Promise<boolean> {
  try {
    if ("serviceWorker" in navigator) {
      const reg = registration ?? (await navigator.serviceWorker.ready);
      const worker = reg.active ?? reg.waiting ?? reg.installing;
      if (worker) {
        worker.postMessage({ type: "PRECACHE_OFFLINE", urls });
        return true;
      }
    }
    if ("caches" in window) {
      const { APP_CACHE_NAME } = await import("../offline");
      const cache = await caches.open(APP_CACHE_NAME);
      await Promise.allSettled(urls.map((url) => cache.add(url)));
      return true;
    }
  } catch {
    return false;
  }
  return false;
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
