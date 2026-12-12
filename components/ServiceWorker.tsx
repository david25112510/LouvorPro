"use client";

import { useEffect } from "react";

/** Registra o service worker do PWA (offline depois do primeiro carregamento). */
export function ServiceWorker() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    if (process.env.NODE_ENV !== "production") return;
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // Sem service worker o app segue online normalmente.
    });
  }, []);
  return null;
}
