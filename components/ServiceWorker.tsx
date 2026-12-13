"use client";

import { useEffect } from "react";
import { registerServiceWorker } from "@/lib/platform/sw-update";

/**
 * Registra o service worker do PWA (offline depois do primeiro
 * carregamento). Fase 14: versão nova espera confirmação do
 * operador — nunca assume nem recarrega no meio do culto
 * (lib/platform/sw-update.ts).
 */
export function ServiceWorker() {
  useEffect(() => {
    registerServiceWorker();
  }, []);
  return null;
}
