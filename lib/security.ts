/**
 * Segurança e privacidade — núcleo puro (Fase 17 da evolução,
 * decisão D26). Nada aqui abre conexão, lê segredo ou conhece o
 * banco: são as decisões testáveis que o servidor, o
 * `next.config.ts`, o proxy e as telas compartilham.
 *
 * - headers de segurança por classe de rota (administrativo,
 *   projeção capturável e API), com CSP compatível com o telão,
 *   temas, mídia externa informada pelo operador e service worker;
 * - políticas de rate limit (janela fixa) — a execução distribuída
 *   vive em `lib/server/rate-limit.ts` (PostgreSQL) com reserva em
 *   memória do processo quando não há banco;
 * - checagem de origem (CSRF em profundidade), teto de corpo JSON e
 *   IP do cliente validado;
 * - redação de logs (sem e-mail, token, credencial de URL);
 * - base dos links de e-mail sem confiar em Host forjado;
 * - expiração de sessão por inatividade.
 *
 * A auditoria completa, a matriz de permissões e os limites
 * declarados estão em SECURITY.md; o inventário de dados pessoais
 * e os direitos LGPD, em lib/privacy.ts + docs/PRIVACY.md.
 */

// ------------------------------------------------------------ headers/CSP

export type RouteClass = "administrativo" | "projecao" | "api";

/**
 * Classe da rota para os headers:
 * - `projecao` (/projecao e saídas): janela capturada pelo OBS/vMix
 *   (fonte de navegador/janela é navegação de topo, não iframe) e
 *   que pode ser incorporada pela própria origem (prévia do
 *   operador) — `frame-ancestors 'self'`, nunca terceiros;
 * - `api` (/api/*): JSON, sem cache, CSP fechada;
 * - `administrativo`: todo o resto (operador, conta, remoto,
 *   privacidade) — não pode ser emoldurado por ninguém.
 */
export function routeClassForPath(pathname: string): RouteClass {
  if (pathname === "/api" || pathname.startsWith("/api/")) return "api";
  if (pathname === "/projecao" || pathname.startsWith("/projecao/")) {
    return "projecao";
  }
  return "administrativo";
}

/**
 * CSP do app. Decisões declaradas:
 * - `script-src 'self' 'unsafe-inline'`: o runtime/hidratação do
 *   Next injeta script inline; sem nonce por requisição (que
 *   exigiria renderização dinâmica em toda página e quebraria o
 *   shell offline do PWA) o inline continua — nenhum script de
 *   terceiros é aceito e não há `eval`/`dangerouslySetInnerHTML`
 *   no código (teste estático confere);
 * - `style-src 'unsafe-inline'`: estilos inline do React/temas;
 *   CSS de tema importado passa por lista branca
 *   (lib/theme-studio.ts), nunca `url()` arbitrário;
 * - `img-src` aceita `data:`/`blob:` só para imagem local do próprio
 *   operador já validada (logo, fundo de tema e, desde a D33, mídia
 *   da biblioteca local resolvida neste computador, inclusive GIF/
 *   WebP animado e poster) — nenhum data URL de terceiro entra: o
 *   estado é saneado por tipo/teto na leitura (lib/schemas.ts) e a
 *   página pública nunca recebe arquivo;
 * - `media-src` ganhou `data:` no adendo da D33 — única abertura
 *   nova, estritamente necessária para o vídeo local MP4/WebM da
 *   biblioteca (data URL validado por magic bytes na entrada e por
 *   tipo/teto na leitura do estado); sem ela o navegador bloquearia
 *   o próprio vídeo do operador. Nenhum host novo;
 * - `img-src`/`media-src` aceitam `https:` e `http:` porque o
 *   produto aceita fundo de tema por URL https e mídia do plano
 *   por URL http(s) da rede local (decisões das Fases 6/8) — quem
 *   carrega é o navegador da projeção e o host da mídia vê o IP
 *   dessa máquina (declarado na página de privacidade). Em página
 *   HTTPS, o navegador bloqueia mídia http por conteúdo misto;
 * - sem `upgrade-insecure-requests`: quebraria o servidor local da
 *   igreja em http://IP-da-rede e a mídia da rede local;
 * - `connect-src`: API, Bíblia e service worker são da própria
 *   origem; nenhum rastreador/analytics de terceiros. As únicas
 *   exceções, só na classe administrativa (operador), são os dois
 *   hosts da busca de música online (D32):
 *   `https://api.vagalume.com.br` (padrão; chave pessoal do
 *   operador, só no aparelho) e `https://lrclib.net` — chamadas
 *   diretas do navegador, com o termo que o operador digitar. A
 *   imagem do captcha do Vagalume (`www.vagalume.com.br`) já cabe
 *   no `img-src https:` acima. Projeção não ganha host nenhum:
 *   telão não busca letra.
 */
export function contentSecurityPolicy(routeClass: RouteClass): string {
  if (routeClass === "api") {
    return ["default-src 'none'", "frame-ancestors 'none'", "sandbox"].join(
      "; ",
    );
  }
  const frameAncestors =
    routeClass === "projecao" ? "frame-ancestors 'self'" : "frame-ancestors 'none'";
  return [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https: http:",
    "font-src 'self' data:",
    routeClass === "administrativo"
      ? "connect-src 'self' https://api.vagalume.com.br https://lrclib.net"
      : "connect-src 'self'",
    "media-src 'self' data: blob: https: http:",
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    frameAncestors,
  ].join("; ");
}

export interface SecurityHeader {
  key: string;
  value: string;
}

/**
 * Headers de uma classe de rota. HSTS vai sem `includeSubDomains`
 * de propósito: subdomínio que ainda sirva HTTP não pode ser
 * quebrado por esta decisão — o navegador só honra HSTS recebido
 * sob HTTPS, então o servidor local em HTTP não é afetado.
 */
export function securityHeadersFor(routeClass: RouteClass): SecurityHeader[] {
  const headers: SecurityHeader[] = [
    { key: "Content-Security-Policy", value: contentSecurityPolicy(routeClass) },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    {
      key: "X-Frame-Options",
      value: routeClass === "projecao" ? "SAMEORIGIN" : "DENY",
    },
    {
      key: "Permissions-Policy",
      value: [
        "camera=()",
        "geolocation=()",
        "payment=()",
        "usb=()",
        "serial=()",
        "bluetooth=()",
        // Microfone é do áudio reativo ao bumbo (opt-in do operador);
        // tela cheia e captura são do telão/transmissão.
        "microphone=(self)",
        "fullscreen=(self)",
        "display-capture=(self)",
        "autoplay=(self)",
      ].join(", "),
    },
    { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
    { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
    { key: "X-Permitted-Cross-Domain-Policies", value: "none" },
    {
      key: "Strict-Transport-Security",
      value: "max-age=31536000",
    },
  ];
  if (routeClass === "api") {
    // Resposta de conta/dados nunca fica em cache compartilhado nem
    // no navegador além da memória da aba.
    headers.push({ key: "Cache-Control", value: "no-store" });
  }
  return headers;
}

// ------------------------------------------------------------- rate limit

export interface RateLimitPolicy {
  /** Tentativas permitidas dentro da janela. */
  max: number;
  windowMs: number;
}

const MINUTE = 60_000;

/**
 * Limites por ação (Fase 17). Autenticação e pareamento são
 * apertados; escrita autenticada é generosa para nunca travar o
 * culto (sync em rajada ao reconectar), mas corta abuso e laço
 * defeituoso. O heartbeat do operador remoto não entra aqui: é
 * polling autenticado do próprio culto, com comandos limitados à
 * parte (lib/remote.ts).
 */
export const RATE_LIMIT_POLICIES = {
  login: { max: 10, windowMs: 15 * MINUTE },
  cadastro: { max: 10, windowMs: 15 * MINUTE },
  recuperacao: { max: 5, windowMs: 15 * MINUTE },
  redefinicao: { max: 10, windowMs: 15 * MINUTE },
  confirmacao: { max: 10, windowMs: 15 * MINUTE },
  reenvioConfirmacao: { max: 3, windowMs: 15 * MINUTE },
  trocaSenha: { max: 5, windowMs: 15 * MINUTE },
  trocaEmail: { max: 5, windowMs: 15 * MINUTE },
  pareamento: { max: 10, windowMs: 15 * MINUTE },
  conviteCriar: { max: 30, windowMs: 15 * MINUTE },
  conviteAceitar: { max: 20, windowMs: 15 * MINUTE },
  escrita: { max: 300, windowMs: MINUTE },
  escritaPesada: { max: 60, windowMs: MINUTE },
  exportacao: { max: 10, windowMs: 60 * MINUTE },
  // D31: código curto da letra no celular — por IP e por sala
  // (a sala é o teto que protege o código de 6 dígitos mesmo com
  // muitos IPs; o IP não trava a congregação atrás do NAT da igreja
  // em tentativas legítimas com erro de digitação).
  acompanharCodigoIp: { max: 15, windowMs: 15 * MINUTE },
  acompanharCodigoSala: { max: 30, windowMs: 15 * MINUTE },
  exclusaoConta: { max: 5, windowMs: 60 * MINUTE },
} as const satisfies Record<string, RateLimitPolicy>;

export type RateLimitAction = keyof typeof RATE_LIMIT_POLICIES;

/** Início da janela fixa alinhada que contém `now`. */
export function rateLimitWindowStart(now: number, windowMs: number): number {
  return Math.floor(now / windowMs) * windowMs;
}

export interface RateLimitDecision {
  limited: boolean;
  /** Contagem já incluindo esta tentativa. */
  count: number;
  retryAfterMs: number;
}

/** Decisão pura a partir da contagem da janela (já incrementada). */
export function evaluateRateLimitCount(
  count: number,
  policy: RateLimitPolicy,
  now: number,
): RateLimitDecision {
  const windowEnd = rateLimitWindowStart(now, policy.windowMs) + policy.windowMs;
  return {
    limited: count > policy.max,
    count,
    retryAfterMs: Math.max(0, windowEnd - now),
  };
}

// Reserva em memória do processo (sem banco ou banco indisponível):
// mesma semântica de janela fixa do limite distribuído.
const memoryBuckets = new Map<string, { count: number; windowStart: number }>();

export function memoryRateLimit(
  key: string,
  policy: RateLimitPolicy,
  now: number = Date.now(),
): RateLimitDecision {
  const windowStart = rateLimitWindowStart(now, policy.windowMs);
  const bucket = memoryBuckets.get(key);
  if (!bucket || bucket.windowStart !== windowStart) {
    if (memoryBuckets.size > 5000) {
      for (const [candidate, entry] of memoryBuckets) {
        if (entry.windowStart < windowStart) memoryBuckets.delete(candidate);
      }
    }
    memoryBuckets.set(key, { count: 1, windowStart });
    return evaluateRateLimitCount(1, policy, now);
  }
  bucket.count += 1;
  return evaluateRateLimitCount(bucket.count, policy, now);
}

/** Só para testes: zera a reserva em memória. */
export function resetMemoryRateLimits(): void {
  memoryBuckets.clear();
}

// ------------------------------------------------------------ CSRF/origem

/**
 * Defesa em profundidade contra CSRF nas mutações da API: cookies
 * já são `sameSite=lax` e o corpo é JSON (preflight cross-origin),
 * mas requisição de navegador com `Origin` de outro host é
 * recusada de qualquer forma. Sem `Origin` (cliente não-navegador)
 * passa — CSRF é ataque de navegador, e a autenticação continua
 * exigida pela rota.
 */
export function isSameOriginRequest(input: {
  origin: string | null;
  host: string | null;
}): boolean {
  if (!input.origin) return true;
  if (!input.host) return false;
  try {
    return new URL(input.origin).host === input.host;
  } catch {
    return false;
  }
}

/** Teto do corpo JSON da API (snapshot grande cabe; abuso, não). */
export const MAX_JSON_BODY_BYTES = 10 * 1024 * 1024;

export type MutationGuardResult =
  | { ok: true }
  | { ok: false; status: 403 | 413 | 415; error: string };

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/**
 * Guarda pura das mutações `/api/*` (executada no proxy): origem,
 * tipo de conteúdo JSON quando há corpo e teto de tamanho pelo
 * `Content-Length` declarado (o teto real é conferido de novo ao
 * ler o corpo, lib/server/http.ts).
 */
export function guardApiMutation(input: {
  method: string;
  origin: string | null;
  host: string | null;
  contentType: string | null;
  contentLength: string | null;
}): MutationGuardResult {
  if (!MUTATING_METHODS.has(input.method.toUpperCase())) return { ok: true };
  if (!isSameOriginRequest(input)) {
    return { ok: false, status: 403, error: "Origem não permitida." };
  }
  const declared = Number(input.contentLength);
  const hasBody = Number.isFinite(declared) ? declared > 0 : false;
  if (Number.isFinite(declared) && declared > MAX_JSON_BODY_BYTES) {
    return {
      ok: false,
      status: 413,
      error: "O envio é grande demais. Divida em partes menores e tente de novo.",
    };
  }
  if (
    hasBody &&
    !(input.contentType ?? "").toLowerCase().startsWith("application/json")
  ) {
    return {
      ok: false,
      status: 415,
      error: "Formato de envio não aceito.",
    };
  }
  return { ok: true };
}

// --------------------------------------------------------------------- IP

const IPV4 = /^(?:\d{1,3}\.){3}\d{1,3}$/;
const IPV6 = /^[0-9a-fA-F:]{2,45}$/;

/**
 * IP do cliente para a chave do rate limit. Atrás do proxy da
 * Vercel, o primeiro salto do `x-forwarded-for` é o cliente; fora
 * de proxy confiável esse cabeçalho pode ser forjado — por isso o
 * valor é validado como IP e os limites por e-mail/conta (que não
 * dependem de IP) continuam valendo. IP nunca é gravado: a chave
 * do limite distribuído é hasheada antes de ir ao banco.
 */
export function clientIpFromHeaders(headers: {
  forwardedFor: string | null;
  realIp: string | null;
}): string {
  const candidates = [
    headers.forwardedFor?.split(",")[0]?.trim(),
    headers.realIp?.trim(),
  ];
  for (const candidate of candidates) {
    if (!candidate || candidate.length > 45) continue;
    if (IPV4.test(candidate)) {
      if (candidate.split(".").every((part) => Number(part) <= 255)) {
        return candidate;
      }
      continue;
    }
    if (candidate.includes(":") && IPV6.test(candidate)) return candidate;
  }
  return "sem-ip";
}

// ------------------------------------------------------- links de e-mail

function isLocalHost(hostname: string): boolean {
  return (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "::1" ||
    hostname === "[::1]" ||
    /^192\.168\.\d{1,3}\.\d{1,3}$/.test(hostname) ||
    /^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(hostname) ||
    /^172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}$/.test(hostname) ||
    hostname.endsWith(".local")
  );
}

/**
 * Base dos links enviados por e-mail (confirmação/recuperação),
 * sem confiar em `Host` forjado (envenenamento de link: o token
 * iria para o domínio do atacante):
 * 1. `APP_URL` válida (https, ou http só em rede local) vence;
 * 2. sem `APP_URL`, a origem da requisição só é aceita em
 *    desenvolvimento/rede local;
 * 3. em produção pública sem `APP_URL`, devolve `null` e o e-mail
 *    não é enviado — o limite é declarado na tela, ninguém recebe
 *    link para domínio errado. Configurar `APP_URL` é passo do
 *    mantenedor (.env.example).
 */
export function resolveEmailLinkBase(input: {
  appUrl: string | null | undefined;
  requestOrigin: string | null | undefined;
}): string | null {
  const configured = input.appUrl?.trim().replace(/\/+$/, "");
  if (configured) {
    try {
      const url = new URL(configured);
      if (url.protocol === "https:") return configured;
      if (url.protocol === "http:" && isLocalHost(url.hostname)) {
        return configured;
      }
      return null;
    } catch {
      return null;
    }
  }
  if (input.requestOrigin) {
    try {
      const url = new URL(input.requestOrigin);
      if (isLocalHost(url.hostname)) return url.origin;
    } catch {
      return null;
    }
  }
  return null;
}

/** URL de webhook de e-mail aceitável (https; http só local). */
export function isValidEmailWebhookUrl(value: string | null | undefined): boolean {
  if (!value?.trim()) return false;
  try {
    const url = new URL(value.trim());
    if (url.protocol === "https:") return true;
    return url.protocol === "http:" && isLocalHost(url.hostname);
  } catch {
    return false;
  }
}

// ------------------------------------------------------------------- logs

/**
 * Redação para log de servidor: erro de banco/provedor pode trazer
 * host, usuário, e-mail ou credencial embutida em URL. O log guarda
 * o tipo do problema, nunca dado pessoal nem segredo.
 */
export function redactLogText(text: string): string {
  return text
    .replace(
      /([a-z][a-z0-9+.-]*:\/\/)[^/@\s]+@/gi,
      "$1[redigido]@",
    )
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[e-mail]")
    .replace(
      /\b(password|senha|token|secret|authorization|cookie)\b\s*[:=]\s*\S+/gi,
      "$1=[redigido]",
    )
    .replace(/\bBearer\s+\S+/gi, "Bearer [redigido]")
    .slice(0, 500);
}

// ---------------------------------------------------------------- sessões

/** Sessão morre por validade (30 dias) ou inatividade longa. */
export const SESSION_IDLE_DAYS = 14;

export function isSessionIdleExpired(input: {
  createdAt: Date | string;
  lastSeenAt: Date | string | null | undefined;
  now?: Date;
}): boolean {
  const now = (input.now ?? new Date()).getTime();
  const lastSeen = input.lastSeenAt
    ? new Date(input.lastSeenAt).getTime()
    : new Date(input.createdAt).getTime();
  if (Number.isNaN(lastSeen)) return true;
  return now - lastSeen > SESSION_IDLE_DAYS * 24 * 60 * 60 * 1000;
}
