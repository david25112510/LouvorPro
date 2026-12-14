import { NextResponse } from "next/server";
import { classifyHealth } from "@/lib/database";
import { getDb, isDatabaseConfigured } from "@/lib/server/db";

/**
 * Saúde do app e do banco (Fase 15) — para conferir a nuvem depois
 * de ligar o Neon/Vercel e para monitoramento simples.
 *
 * Não expõe dado nenhum: nem contagens, nem host, nem versão.
 * - nuvem desligada (sem DATABASE_URL): 200, `database: "desligado"`
 *   — estado válido, o app roda em modo local;
 * - banco configurado e respondendo: 200, `database: "ok"`;
 * - banco configurado e mudo: 503, `database: "erro"`.
 */
export async function GET() {
  const configured = isDatabaseConfigured();
  let reachable = false;
  let latencyMs: number | null = null;
  if (configured) {
    const startedAt = Date.now();
    try {
      const db = await getDb();
      await Promise.race([
        db.$queryRaw`SELECT 1`,
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error("timeout")), 3_000),
        ),
      ]);
      reachable = true;
      latencyMs = Date.now() - startedAt;
    } catch {
      reachable = false;
    }
  }
  const health = classifyHealth({ configured, reachable });
  return NextResponse.json(
    {
      ok: health.ok,
      database: health.status,
      ...(latencyMs !== null ? { databaseLatencyMs: latencyMs } : {}),
      serverTime: Date.now(),
    },
    {
      status: health.httpStatus,
      headers: { "Cache-Control": "no-store" },
    },
  );
}
