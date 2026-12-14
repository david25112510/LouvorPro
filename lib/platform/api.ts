import {
  apiUrlFor,
  cloudAvailability,
  isDesktopWindow,
  normalizeApiBase,
  type CloudAvailability,
} from "../desktop";

/**
 * Base da API remota (Fase 20, decisão D29).
 *
 * Na web, /api/* é da própria origem e nada muda. No aplicativo
 * Windows não há servidor local: conta/sync/remoto/equipe só existem
 * se o front desktop for compilado com
 * NEXT_PUBLIC_LOUVORPRO_API_BASE apontando para a nuvem (endereço
 * público, sem segredo). Sem a variável, o desktop é modo local
 * completo e os painéis declaram isso — nenhuma chamada é tentada e
 * nenhuma sincronização é fingida. Limite do cookie de sessão
 * cross-origin: docs/DESKTOP.md.
 */
const API_BASE = normalizeApiBase(
  process.env.NEXT_PUBLIC_LOUVORPRO_API_BASE,
);

/** Base configurada na compilação, ou null (web/modo local). */
export function apiBase(): string | null {
  return API_BASE;
}

/** URL de uma rota /api/* neste ambiente. */
export function apiUrl(path: string): string {
  return apiUrlFor(path, API_BASE);
}

/** Estamos dentro da casca Tauri (aplicativo Windows)? */
export function isDesktop(): boolean {
  return typeof window !== "undefined" && isDesktopWindow(window);
}

/** A nuvem pode ser tentada aqui, ou é modo local declarado? */
export function cloudStatus(): CloudAvailability {
  return cloudAvailability({ desktop: isDesktop(), apiBase: API_BASE });
}
