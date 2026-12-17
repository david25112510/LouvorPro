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
 *
 * Aplicativo Windows (Fase 20, decisão D29): com
 * LOUVORPRO_DESKTOP=1 o mesmo front-end vira exportação estática
 * (scripts/desktop-front.mjs monta a cópia sem app/api/** e sem
 * proxy.ts e entrega out/ para o Tauri). Sem a variável, o build
 * web é idêntico ao de sempre — headers, servidor e APIs intactos.
 * No desktop os headers HTTP não existem (não há servidor); a CSP
 * equivalente mora em src-tauri/tauri.conf.json.
 */
const desktop = process.env.LOUVORPRO_DESKTOP === "1";

const nextConfig: NextConfig = desktop
  ? {
      output: "export",
      // out/projecao/palco/index.html: a casca nativa serve a pasta
      // da rota sem depender de reescrita de URL.
      trailingSlash: true,
      images: { unoptimized: true },
      poweredByHeader: false,
    }
  : {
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
          // D31: página pública da congregação — mesmos headers do
          // administrativo (CSP fechada, sem moldura) e fora de
          // buscadores: o endereço é para quem está na igreja.
          {
            source: "/acompanhar",
            headers: [
              ...securityHeadersFor("administrativo"),
              { key: "X-Robots-Tag", value: "noindex, nofollow" },
            ],
          },
          { source: "/api/:path*", headers: securityHeadersFor("api") },
        ];
      },
    };

export default nextConfig;
