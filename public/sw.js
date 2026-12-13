/* LouvorPro — service worker (Fase 3: offline completo)
 *
 * Depois de carregado uma vez, o culto continua sem internet:
 * - app shell (operador e projeção) em cache;
 * - arquivos estáticos do Next (/_next/static) cache-first;
 * - livros da Bíblia já abertos (/biblia/*.json) cache-first — a
 *   busca por palavra-chave (Fase 10) carrega os livros sob demanda e,
 *   depois da primeira busca completa, funciona offline;
 * - retorno do palco (Fase 11) no shell: /projecao/palco abre offline
 *   e restaura o estado pelo armazenamento local/handshake;
 * - /api/* nunca é cacheado (conta/sincronização sempre rede; offline,
 *   as alterações ficam na fila do app e sobem ao reconectar).
 */
const CACHE = "louvorpro-v5";
const SHELL = ["/", "/projecao", "/projecao/palco", "/projecao/transmissao", "/projecao/celular", "/manifest.webmanifest", "/icons/icon.svg", "/icons/icon-maskable.svg", "/brand/simbolo.svg"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  const cacheFirst =
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/biblia/") ||
    url.pathname.startsWith("/icons/") ||
    url.pathname.startsWith("/brand/");

  if (cacheFirst) {
    event.respondWith(
      caches.match(event.request).then(
        (cached) =>
          cached ??
          fetch(event.request).then((response) => {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(event.request, copy));
            return response;
          }),
      ),
    );
    return;
  }

  // Navegação e demais GETs: rede primeiro, cache como reserva offline.
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        const copy = response.clone();
        caches.open(CACHE).then((cache) => cache.put(event.request, copy));
        return response;
      })
      .catch(() =>
        caches
          .match(event.request)
          .then((cached) => cached ?? caches.match("/")),
      ),
  );
});
