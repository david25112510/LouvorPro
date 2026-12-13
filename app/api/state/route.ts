import { NextResponse } from "next/server";
import { currentUser } from "@/lib/server/auth";
import { getSnapshot, replaceSnapshot } from "@/lib/server/data";
import { databaseUnavailable, jsonError, readJson } from "@/lib/server/http";
import { firstZodError, snapshotSchema } from "@/lib/server/validation";
import type { SyncSnapshot } from "@/lib/sync";

export async function GET() {
  const unavailable = databaseUnavailable();
  if (unavailable) return unavailable;
  const user = await currentUser();
  if (!user) return jsonError(401, "Faça login para sincronizar.");
  return NextResponse.json({ snapshot: await getSnapshot(user.id) });
}

export async function PUT(request: Request) {
  const unavailable = databaseUnavailable();
  if (unavailable) return unavailable;
  const user = await currentUser();
  if (!user) return jsonError(401, "Faça login para sincronizar.");
  const parsed = snapshotSchema.safeParse(await readJson(request));
  if (!parsed.success) return jsonError(400, firstZodError(parsed.error));
  // Fase 8: snapshot de cliente antigo vem sem os campos de tema
  // (undefined no schema) e a gravação preserva os temas da nuvem.
  const snapshot = await replaceSnapshot(user.id, parsed.data as SyncSnapshot);
  return NextResponse.json({ snapshot });
}
