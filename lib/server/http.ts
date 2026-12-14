import { NextResponse } from "next/server";
import { classifyDatabaseError } from "../database";
import { MAX_JSON_BODY_BYTES, redactLogText } from "../security";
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
 * detalhe técnico fica só no log do servidor — redigido (Fase 17):
 * sem e-mail, token nem credencial embutida em URL.
 */
export function databaseErrorResponse(error: unknown): NextResponse {
  const classified = classifyDatabaseError(error);
  console.error(
    `[louvorpro] erro de banco (${classified.kind}):`,
    redactLogText(error instanceof Error ? error.message : String(error)),
  );
  return jsonError(classified.status, classified.message);
}

/**
 * Lê o corpo JSON com teto de tamanho (Fase 17): corpo gigante ou
 * inválido vira `null` e a validação da rota responde 400 em
 * pt-BR — nunca um erro interno vazando detalhe. O teto pelo
 * Content-Length é conferido antes no proxy; aqui vale o tamanho
 * real lido (cobre envio sem comprimento declarado).
 */
export async function readJson(request: Request): Promise<unknown> {
  try {
    const text = await request.text();
    if (!text || text.length > MAX_JSON_BODY_BYTES) return null;
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}
