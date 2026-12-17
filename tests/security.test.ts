import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { emailProviderConfig } from "../lib/accounts";
import {
  clientIpFromHeaders,
  contentSecurityPolicy,
  evaluateRateLimitCount,
  guardApiMutation,
  isSameOriginRequest,
  isSessionIdleExpired,
  isValidEmailWebhookUrl,
  MAX_JSON_BODY_BYTES,
  memoryRateLimit,
  RATE_LIMIT_POLICIES,
  rateLimitWindowStart,
  redactLogText,
  resetMemoryRateLimits,
  resolveEmailLinkBase,
  routeClassForPath,
  securityHeadersFor,
} from "../lib/security";
import { parseSongFile } from "../lib/song-io";
import { isValidBackgroundCss, validateThemeMediaRef } from "../lib/theme-studio";
import { parseProjectionState } from "../lib/schemas";

// Fase 17: segurança e privacidade (decisão D26). Headers/CSP por
// classe de rota, rate limit, CSRF, links de e-mail sem Host
// forjado, logs redigidos, XSS em importações e auditoria
// estática de autorização/segredos.

function headerMap(routeClass: Parameters<typeof securityHeadersFor>[0]) {
  return new Map(securityHeadersFor(routeClass).map((h) => [h.key, h.value]));
}

test("headers: administrativo não pode ser emoldurado e tem HSTS/nosniff", () => {
  const headers = headerMap("administrativo");
  assert.equal(headers.get("X-Frame-Options"), "DENY");
  assert.equal(headers.get("X-Content-Type-Options"), "nosniff");
  assert.match(headers.get("Strict-Transport-Security") ?? "", /max-age=31536000/);
  assert.match(headers.get("Permissions-Policy") ?? "", /camera=\(\)/);
  assert.match(headers.get("Permissions-Policy") ?? "", /microphone=\(self\)/);
  assert.match(headers.get("Content-Security-Policy") ?? "", /frame-ancestors 'none'/);
});

test("headers: projeção é capturável/incorporável só pela própria origem", () => {
  const headers = headerMap("projecao");
  assert.equal(headers.get("X-Frame-Options"), "SAMEORIGIN");
  assert.match(headers.get("Content-Security-Policy") ?? "", /frame-ancestors 'self'/);
  // Captura OBS/vMix é navegação de topo: nada aqui bloqueia.
  assert.equal(routeClassForPath("/projecao"), "projecao");
  assert.equal(routeClassForPath("/projecao/transmissao"), "projecao");
  assert.equal(routeClassForPath("/"), "administrativo");
  assert.equal(routeClassForPath("/privacidade"), "administrativo");
  assert.equal(routeClassForPath("/api/auth/me"), "api");
});

test("CSP: mídia externa do operador carrega, script de terceiro não", () => {
  const csp = contentSecurityPolicy("administrativo");
  // Fundo de tema https e mídia do plano http(s) da rede local.
  assert.match(csp, /img-src 'self' data: blob: https: http:/);
  // Adendo D33: media-src data: só p/ vídeo local validado da biblioteca.
  assert.match(csp, /media-src 'self' data: blob: https: http:/);
  assert.match(csp, /script-src 'self' 'unsafe-inline'/);
  assert.doesNotMatch(csp, /script-src[^;]*https:/);
  // D32: únicos hosts externos nomeados, só no administrativo
  // (busca online no Vagalume e na LRCLIB); projeção segue sem eles.
  assert.match(
    csp,
    /connect-src 'self' https:\/\/api\.vagalume\.com\.br https:\/\/lrclib\.net/,
  );
  assert.doesNotMatch(
    contentSecurityPolicy("projecao"),
    /lrclib|vagalume/,
  );
  assert.doesNotMatch(contentSecurityPolicy("api"), /lrclib|vagalume/);
  assert.match(csp, /object-src 'none'/);
  assert.match(csp, /worker-src 'self'/);
  // Sem upgrade-insecure-requests: servidor local http não quebra.
  assert.doesNotMatch(csp, /upgrade-insecure-requests/);
});

test("headers: API é JSON sem cache e com CSP fechada", () => {
  const headers = headerMap("api");
  assert.equal(headers.get("Cache-Control"), "no-store");
  assert.match(headers.get("Content-Security-Policy") ?? "", /default-src 'none'/);
  assert.equal(headers.get("X-Frame-Options"), "DENY");
});

test("rate limit: janela fixa, decisão e reserva em memória", () => {
  const policy = RATE_LIMIT_POLICIES.login;
  assert.equal(rateLimitWindowStart(1_000_000, 60_000), 960_000);
  assert.equal(evaluateRateLimitCount(policy.max, policy, 0).limited, false);
  assert.equal(evaluateRateLimitCount(policy.max + 1, policy, 0).limited, true);

  resetMemoryRateLimits();
  const small = { max: 2, windowMs: 60_000 };
  assert.equal(memoryRateLimit("k", small, 0).limited, false);
  assert.equal(memoryRateLimit("k", small, 1).limited, false);
  assert.equal(memoryRateLimit("k", small, 2).limited, true);
  // Janela nova zera.
  assert.equal(memoryRateLimit("k", small, 60_000).limited, false);
  resetMemoryRateLimits();
});

test("rate limit: políticas cobrem login, cadastro, pareamento e escrita", () => {
  for (const action of [
    "login",
    "cadastro",
    "recuperacao",
    "confirmacao",
    "pareamento",
    "conviteCriar",
    "escrita",
    "exportacao",
    "exclusaoConta",
  ] as const) {
    assert.ok(RATE_LIMIT_POLICIES[action].max > 0, action);
    assert.ok(RATE_LIMIT_POLICIES[action].windowMs > 0, action);
  }
  // Escrita autenticada é generosa: sync em rajada não trava o culto.
  assert.ok(RATE_LIMIT_POLICIES.escrita.max >= 120);
});

test("CSRF: origem de outro host é recusada, mesma origem e sem Origin passam", () => {
  assert.equal(
    isSameOriginRequest({ origin: "https://evil.example", host: "louvorpro.example" }),
    false,
  );
  assert.equal(
    isSameOriginRequest({ origin: "https://louvorpro.example", host: "louvorpro.example" }),
    true,
  );
  assert.equal(isSameOriginRequest({ origin: null, host: "louvorpro.example" }), true);
  assert.equal(isSameOriginRequest({ origin: "não-é-url", host: "x" }), false);
});

test("guarda de mutação: método, tipo de conteúdo e teto de corpo", () => {
  const base = {
    origin: "https://louvorpro.example",
    host: "louvorpro.example",
    contentType: "application/json",
    contentLength: "10",
  };
  assert.equal(guardApiMutation({ ...base, method: "GET" }).ok, true);
  assert.equal(guardApiMutation({ ...base, method: "POST" }).ok, true);
  const cross = guardApiMutation({
    ...base,
    method: "POST",
    origin: "https://evil.example",
  });
  assert.deepEqual([cross.ok, !cross.ok && cross.status], [false, 403]);
  const form = guardApiMutation({
    ...base,
    method: "POST",
    contentType: "text/plain",
  });
  assert.deepEqual([form.ok, !form.ok && form.status], [false, 415]);
  const big = guardApiMutation({
    ...base,
    method: "PUT",
    contentLength: String(MAX_JSON_BODY_BYTES + 1),
  });
  assert.deepEqual([big.ok, !big.ok && big.status], [false, 413]);
  // DELETE sem corpo não exige JSON.
  assert.equal(
    guardApiMutation({
      ...base,
      method: "DELETE",
      contentType: null,
      contentLength: "0",
    }).ok,
    true,
  );
});

test("IP do cliente: validado, forjado vira sem-ip", () => {
  assert.equal(
    clientIpFromHeaders({ forwardedFor: "203.0.113.7, 10.0.0.1", realIp: null }),
    "203.0.113.7",
  );
  assert.equal(
    clientIpFromHeaders({ forwardedFor: "não-é-ip", realIp: null }),
    "sem-ip",
  );
  assert.equal(
    clientIpFromHeaders({ forwardedFor: "999.1.1.1", realIp: "198.51.100.2" }),
    "198.51.100.2",
  );
  assert.equal(clientIpFromHeaders({ forwardedFor: null, realIp: null }), "sem-ip");
});

test("links de e-mail: APP_URL vence, Host público forjado não vira link", () => {
  assert.equal(
    resolveEmailLinkBase({
      appUrl: "https://louvorpro.example/",
      requestOrigin: "https://evil.example",
    }),
    "https://louvorpro.example",
  );
  // Sem APP_URL, origem pública da requisição NÃO é confiável.
  assert.equal(
    resolveEmailLinkBase({ appUrl: null, requestOrigin: "https://evil.example" }),
    null,
  );
  // Rede local/desenvolvimento continua funcionando.
  assert.equal(
    resolveEmailLinkBase({ appUrl: null, requestOrigin: "http://192.168.0.10:3000" }),
    "http://192.168.0.10:3000",
  );
  assert.equal(
    resolveEmailLinkBase({ appUrl: "http://louvorpro.example", requestOrigin: null }),
    null,
  );
});

test("webhook de e-mail: só https (http só local)", () => {
  assert.equal(isValidEmailWebhookUrl("https://exemplo.org/hook"), true);
  assert.equal(isValidEmailWebhookUrl("http://exemplo.org/hook"), false);
  assert.equal(isValidEmailWebhookUrl("http://localhost:8080/hook"), true);
  assert.equal(
    emailProviderConfig({
      EMAIL_PROVIDER: "webhook",
      EMAIL_WEBHOOK_URL: "http://exemplo.org/hook",
    }).kind,
    "nenhum",
  );
});

test("logs redigidos: sem e-mail, credencial em URL nem token", () => {
  const redacted = redactLogText(
    "falha para maria@igreja.org em postgresql://user:senha@host/db token=abc123 Bearer xyz",
  );
  assert.doesNotMatch(redacted, /maria@igreja\.org/);
  assert.doesNotMatch(redacted, /senha/);
  assert.doesNotMatch(redacted, /abc123/);
  assert.doesNotMatch(redacted, /Bearer xyz/);
});

test("sessão morre por inatividade longa mesmo dentro da validade", () => {
  const now = new Date("2026-12-13T12:00:00Z");
  assert.equal(
    isSessionIdleExpired({
      createdAt: "2026-11-20T12:00:00Z",
      lastSeenAt: "2026-12-12T12:00:00Z",
      now,
    }),
    false,
  );
  assert.equal(
    isSessionIdleExpired({
      createdAt: "2026-11-20T12:00:00Z",
      lastSeenAt: "2026-11-25T12:00:00Z",
      now,
    }),
    true,
  );
});

// ------------------------------------------------------------- XSS/importação

test("XSS: letra importada com script continua texto, nunca HTML", () => {
  const file = JSON.stringify({
    app: "louvorpro",
    kind: "musica",
    version: 1,
    exportedAt: "2026-12-13T00:00:00.000Z",
    songs: [
      {
        id: "x1",
        title: "<script>alert(1)</script>",
        phrases: [{ id: "p1", text: "<img src=x onerror=alert(1)>" }],
        createdAt: "2026-12-13T00:00:00.000Z",
        updatedAt: "2026-12-13T00:00:00.000Z",
      },
    ],
  });
  const result = parseSongFile(file);
  assert.equal(result.ok, true);
  if (result.ok) {
    // O dado é preservado como texto; a renderização é React
    // (sem dangerouslySetInnerHTML — auditoria estática abaixo).
    assert.equal(result.songs[0]?.title, "<script>alert(1)</script>");
  }
});

test("XSS: tema importado não injeta CSS nem mídia com esquema perigoso", () => {
  assert.equal(
    isValidBackgroundCss("linear-gradient(red, blue); background:url(javascript:alert(1))"),
    false,
  );
  assert.equal(isValidBackgroundCss("url(https://evil.example/x.png)"), false);
  assert.equal(validateThemeMediaRef("javascript:alert(1)").ok, false);
  assert.equal(validateThemeMediaRef("data:text/html,<script>1</script>").ok, false);
  assert.equal(validateThemeMediaRef("https://exemplo.org/fundo.mp4").ok, true);
});

test("XSS: mídia do plano com esquema perigoso é removida na leitura", () => {
  const state = parseProjectionState({
    phrase: "Amém",
    nextPhrase: "",
    songTitle: "Teste",
    themeIndex: 0,
    wordMs: 420,
    emergency: false,
    phraseKey: "k1",
    updatedAt: 1,
    planItem: {
      itemId: "i1",
      kind: "image",
      title: "Mídia",
      mediaRef: "javascript:alert(1)",
    },
  });
  assert.ok(state);
  assert.equal(state?.planItem?.mediaRef, undefined);
});

// ------------------------------------------------------- auditoria estática

function readTree(dir: string, extensions: string[]): { path: string; text: string }[] {
  const out: { path: string; text: string }[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...readTree(path, extensions));
    else if (extensions.some((ext) => entry.name.endsWith(ext))) {
      out.push({ path, text: readFileSync(path, "utf8") });
    }
  }
  return out;
}

test("auditoria estática: sem innerHTML/eval nem segredo no código", () => {
  const files = [
    ...readTree("app", [".ts", ".tsx"]),
    ...readTree("components", [".ts", ".tsx"]),
    ...readTree("lib", [".ts"]),
    ...readTree("hooks", [".ts"]),
  ];
  for (const file of files) {
    assert.doesNotMatch(file.text, /dangerouslySetInnerHTML\s*[:=]/, file.path);
    assert.doesNotMatch(file.text, /\beval\s*\(/, file.path);
    assert.doesNotMatch(file.text, /new Function\s*\(/, file.path);
    assert.doesNotMatch(file.text, /-----BEGIN [A-Z ]*PRIVATE KEY-----/, file.path);
    assert.doesNotMatch(file.text, /\bghp_[A-Za-z0-9]{20,}/, file.path);
    assert.doesNotMatch(file.text, /\bsk_live_[A-Za-z0-9]{10,}/, file.path);
  }
});

test("auditoria estática: toda rota mutável exige autenticação ou é pública declarada", () => {
  // Rotas públicas por desenho (sem sessão): autenticação em si,
  // confirmação/recuperação por token de uso único, pareamento
  // por código + aprovação e entrada da letra no celular por
  // código curto (D31, somente leitura depois). Todas têm rate
  // limit próprio.
  const publicRoutes = new Set([
    "app/api/auth/login/route.ts",
    "app/api/auth/register/route.ts",
    "app/api/auth/recuperar/route.ts",
    "app/api/auth/redefinir/route.ts",
    "app/api/auth/confirmar/route.ts",
    "app/api/auth/logout/route.ts",
    "app/api/remoto/parear/route.ts",
    "app/api/acompanhar/entrar/route.ts",
  ]);
  const authMarkers =
    /currentUser|currentSession|resolveOperator|resolveRemoteDevice|resolveFollowOperator/;
  const routes = readTree("app/api", [".ts"]).filter((file) =>
    file.path.endsWith("route.ts"),
  );
  assert.ok(routes.length >= 30);
  for (const route of routes) {
    const mutating = /export async function (POST|PUT|PATCH|DELETE)/.test(route.text);
    if (!mutating) continue;
    if (publicRoutes.has(route.path)) {
      // Pública mutável precisa de rate limit (logout é idempotente
      // e só apaga a própria sessão: exceção declarada).
      if (!route.path.endsWith("logout/route.ts")) {
        assert.match(route.text, /checkRateLimit/, route.path);
      }
      continue;
    }
    assert.match(route.text, authMarkers, `${route.path} sem autenticação`);
  }
});

test("auditoria estática: rotas de igreja conferem permissão no servidor", () => {
  const routes = readTree("app/api/igrejas", [".ts"]).filter((file) =>
    file.path.endsWith("route.ts"),
  );
  for (const route of routes) {
    if (route.path === "app/api/igrejas/route.ts") continue; // lista/cria as próprias
    assert.match(
      route.text,
      /requireChurchPermission/,
      `${route.path} sem requireChurchPermission`,
    );
  }
});

test("service worker: link com token nunca entra no cache", () => {
  const sw = readFileSync("public/sw.js", "utf8");
  assert.match(sw, /searchParams\.has\("token"\)/);
  assert.match(sw, /startsWith\("\/api\/"\)/);
});
