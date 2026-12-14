import { NextResponse, type NextRequest } from "next/server";
import { guardApiMutation } from "./lib/security";

/**
 * Guarda das mutações da API (Fase 17, decisão D26): defesa em
 * profundidade contra CSRF (Origin de outro host é recusada —
 * cookies já são sameSite=lax e o corpo é JSON), tipo de conteúdo
 * JSON quando há corpo e teto de tamanho declarado. A decisão
 * pura e testada vive em lib/security.ts; aqui só a fiação.
 * Leituras (GET) e páginas não passam por aqui.
 */
export function proxy(request: NextRequest) {
  const result = guardApiMutation({
    method: request.method,
    origin: request.headers.get("origin"),
    host: request.headers.get("host"),
    contentType: request.headers.get("content-type"),
    contentLength: request.headers.get("content-length"),
  });
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error },
      { status: result.status, headers: { "Cache-Control": "no-store" } },
    );
  }
  return NextResponse.next();
}

export const config = {
  matcher: "/api/:path*",
};
