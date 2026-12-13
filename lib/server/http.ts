import { NextResponse } from "next/server";
import { classifyDatabaseError } from "../database";
import { isDatabaseConfigured } from "./db";

export function jsonError(status: number, error: string): NextResponse {
  return NextResponse.json({ error }, { status });
}

/** Sem banco configurado, a conta fica indisponível — mas o modo local segue. */
export function databaseUnavailable(): NextResponse | null {
  if (isDatabaseConfigured()) return null;
  return jsonError(
    503,
    "A conta na nuvem ainda não foi configurada neste servidor (falta DATABASE_URL). O app continua funcionando em modo local.",
  );
}

/**
 * Erro de banco vira resposta em linguagem simples (Fase 15): o
 * operador lê o que aconteceu e o que fazer, sem host/SQL/credencial
 * vazando, e o modo local/offline nunca é derrubado por isso. O
 * detalhe técnico fica só no log do servidor.
 */
export function databaseErrorResponse(error: unknown): NextResponse {
  const classified = classifyDatabaseError(error);
  console.error(
    `[louvorpro] erro de banco (${classified.kind}):`,
    error instanceof Error ? error.message : error,
  );
  return jsonError(classified.status, classified.message);
}

export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}
