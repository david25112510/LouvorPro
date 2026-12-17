/* LouvorPro — service worker (Fase 14: offline-first profissional)
 *
 * Depois de carregado uma vez, o culto continua sem internet:
 * - app shell (operador, projeção em todas as saídas, retorno,
 *   transmissão local, celular e remoto na mesma máquina) em cache;
 * - arquivos estáticos do Next (/_next/static) cache-first;
 * - livros da Bíblia (/biblia/*.json) cache-first — "Preparar para
 *   offline" baixa os 66 livros antes do culto;
 * - /api/* nunca é cacheado (conta/sincronização sempre rede; offline,
 *   as alterações ficam na fila persistida do app e sobem ao reconectar).
 *
 * Atualização segura: a versão nova instala em segundo plano e ESPERA.
 * Ela nunca assume sozinha no meio do culto (sem skipWaiting na
 * instalação, sem reload forçado): o app mostra um banner discreto
 * "nova versão disponível — atualizar quando puder" e só manda
 * SKIP_WAITING quando o operador confirma, fora do modo culto.
 * Ativar a versão nova limpa só os caches antigos do LouvorPro —
 * dados do usuário (localStorage/IndexedDB) nunca são apagados aqui.
 *
 * O nome do cache espelha APP_CACHE_NAME em lib/offline.ts (teste
 * confere os dois lados).
 *
 * Fase 18: o preparo offline também guarda os arquivos estáticos
 * (/_next/static) referenciados pelo HTML de cada rota do shell —
 * painéis sob demanda são pré-carregados pelo app antes do preparo
 * e caem no cache-first abaixo. Link com token/código continua
 * fora do cache (regra da Fase 17, espelhada em shouldCacheUrl).
 */
const CACHE = "louvorpro-v11";
const CACHE_PREFIX = "louvorpro-";
const SHELL = [
  "/",
  "/projecao",
  "/projecao/palco",
  "/projecao/transmissao",
  "/projecao/celular",
  "/remoto",
  "/plano/imprimir",
  "/manifest.webmanifest",
  "/icons/icon.svg",
  "/icons/icon-maskable.svg",
  "/brand/simbolo.svg",
];

self.addEventListener("install", (event) => {
  // Sem skipWaiting: a versão nova espera a confirmação do operador
  // (ou a próxima abertura do app, fora de uso ao vivo).
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(SHELL)),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  const data = event.data || {};
  if (data.type === "SKIP_WAITING") {
    // Só chega aqui com confirmação explícita do operador.
    self.skipWaiting();
    return;
  }
  if (data.type === "PRECACHE_OFFLINE" && Array.isArray(data.urls)) {
    // Saneamento P1-5: preparo confiável — cada arquivo é baixado
    // com retry, conferido no cache depois de guardar, e o
    // resultado volta item a item (progresso + relatório final).
    // "Pronto" só existe com todos os obrigatórios confirmados.
    const requestId = typeof data.requestId === "string" ? data.requestId : "";
    const urls = data.urls.filter(
      (url) =>
        typeof url === "string" &&
        url.startsWith("/") &&
        !url.startsWith("//") &&
        !url.startsWith("/api/") &&
        !url.includes("token=") &&
        !url.includes("codigo="),
    );
    const post = (message) => {
      if (event.source) event.source.postMessage({ requestId, ...message });
    };
    event.waitUntil(
      caches.open(CACHE).then(async (cache) => {
        const results = [];
        let done = 0;
        const addWithRetry = async (url) => {
          let lastError = "falha de rede";
          for (let attempt = 0; attempt < 3; attempt += 1) {
            try {
              await cache.add(url);
              // Integridade: só conta se estiver mesmo no cache.
              const stored = await cache.match(url);
              if (stored) return { url, ok: true };
              lastError = "não ficou no cache";
            } catch (error) {
              lastError =
                error && error.message ? String(error.message) : "falha de rede";
            }
          }
          return { url, ok: false, error: lastError };
        };
        for (const url of urls) {
          results.push(await addWithRetry(url));
          done += 1;
          post({ type: "PRECACHE_PROGRESS", done, total: urls.length });
        }
        // Estáticos referenciados pelo HTML das rotas do shell.
        const assets = new Set();
        for (const url of urls) {
          if (url.includes(".")) continue;
          try {
            const response = await cache.match(url);
            if (!response) continue;
            const html = await response.clone().text();
            for (const match of html.matchAll(
              /\/_next\/static\/[A-Za-z0-9._~%/-]+\.(?:js|css|woff2?)/g,
            )) {
              assets.add(match[0]);
            }
          } catch {
            // Rota sem HTML guardado já consta como falha acima.
          }
        }
        const assetResults = [];
        for (const asset of assets) {
          assetResults.push(await addWithRetry(asset));
        }
        post({
          type: "PRECACHE_DONE",
          results,
          assetResults,
          total: urls.length + assets.size,
        });
      }),
    );
    return;
  }
  if (data.type === "LIMPAR_CACHES_ANTIGOS") {
    // Limpeza segura sob demanda: só caches antigos do LouvorPro.
    event.waitUntil(
      caches
        .keys()
        .then((keys) =>
          Promise.all(
            keys
              .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE)
              .map((key) => caches.delete(key)),
          ),
        )
        .then(() => {
          if (event.source) {
            event.source.postMessage({ type: "CACHES_LIMPOS" });
          }
        }),
    );
  }
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;
  // D31: página pública da letra no celular nunca entra no cache
  // (endereço com a sala da igreja; letra é sempre rede).
  if (url.pathname === "/acompanhar") return;
  // Link com token (confirmar/redefinir/convite) nunca entra no
  // cache: a chave guardaria o token no Cache Storage (Fase 17).
  if (url.searchParams.has("token") || url.searchParams.has("codigo")) return;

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
            if (response.ok) {
              const copy = response.clone();
              caches.open(CACHE).then((cache) => cache.put(event.request, copy));
            }
            return response;
          }),
      ),
    );
    return;
  }

  // Navegação e demais GETs: rede primeiro, cache como reserva offline.
  // Sem rede e sem cache da rota, cai para a casca da própria rota
  // (projeção abre projeção, não o operador) e só então para "/".
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(event.request, copy));
        }
        return response;
      })
      .catch(() =>
        caches
          .match(event.request)
          .then(
            (cached) =>
              cached ??
              caches
                .match(url.pathname)
                .then((shell) => shell ?? caches.match("/")),
          ),
      ),
  );
});
