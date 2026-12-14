import type { NextConfig } from "next";

/**
 * Headers de segurança (auditoria da Fase 1 da evolução).
 * CSP restritiva compatível com o app: scripts/estilos do próprio Next
 * (inline permitido para o runtime/hidratação), fonte embutida no build,
 * imagens data: (grão do telão) e blob: (canvas), conexão só com a
 * própria origem (API e Bíblia são locais).
 */
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  {
    key: "Permissions-Policy",
    value: "camera=(), geolocation=(), microphone=(self), fullscreen=(self)",
  },
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob:",
      "font-src 'self' data:",
      "connect-src 'self'",
      "media-src 'self' blob:",
      "worker-src 'self'",
      "manifest-src 'self'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join("; "),
  },
];

const nextConfig: NextConfig = {
  // Fase 15: Prisma 7 + adapter pg rodam fora do bundle (o cliente
  // é gerado no build e o pool é do processo do servidor).
  serverExternalPackages: ["@prisma/client", "@prisma/adapter-pg", "pg"],
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
