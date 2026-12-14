import type { NextConfig } from "next";
import { securityHeadersFor } from "./lib/security";

/**
 * Headers de segurança por classe de rota (Fase 17, decisão D26;
 * decisões e limites em lib/security.ts e SECURITY.md):
 * - administrativo (operador/conta/remoto): não pode ser
 *   emoldurado, CSP fechada com mídia externa informada pelo
 *   operador;
 * - projeção (/projecao e saídas): janela capturada pelo
 *   OBS/vMix (navegação de topo) e incorporável só pela própria
 *   origem (prévia do operador) — terceiros, nunca;
 * - API (/api/*): JSON sem cache e CSP `default-src 'none'`.
 * A ordem importa: regras mais específicas vêm depois e vencem
 * nas chaves repetidas.
 */
const nextConfig: NextConfig = {
  // Fase 15: Prisma 7 + adapter pg rodam fora do bundle (o cliente
  // é gerado no build e o pool é do processo do servidor).
  serverExternalPackages: ["@prisma/client", "@prisma/adapter-pg", "pg"],
  // Não anunciar a tecnologia do servidor em header.
  poweredByHeader: false,
  async headers() {
    return [
      { source: "/:path*", headers: securityHeadersFor("administrativo") },
      { source: "/projecao", headers: securityHeadersFor("projecao") },
      { source: "/projecao/:path*", headers: securityHeadersFor("projecao") },
      { source: "/api/:path*", headers: securityHeadersFor("api") },
    ];
  },
};

export default nextConfig;
