import { NextResponse } from "next/server";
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

export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}
