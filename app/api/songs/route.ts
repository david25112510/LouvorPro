import { NextResponse } from "next/server";
import { currentUser } from "@/lib/server/auth";
import { listSongs, saveSong } from "@/lib/server/data";
import { databaseUnavailable, jsonError, readJson } from "@/lib/server/http";
import { firstZodError, songSchema } from "@/lib/server/validation";

export async function GET() {
  const unavailable = databaseUnavailable();
  if (unavailable) return unavailable;
  const user = await currentUser();
  if (!user) return jsonError(401, "Faça login para acessar suas músicas.");
  return NextResponse.json({ songs: await listSongs(user.id) });
}

export async function POST(request: Request) {
  const unavailable = databaseUnavailable();
  if (unavailable) return unavailable;
  const user = await currentUser();
  if (!user) return jsonError(401, "Faça login para salvar músicas.");
  const parsed = songSchema.safeParse(await readJson(request));
  if (!parsed.success) return jsonError(400, firstZodError(parsed.error));
  return NextResponse.json({ song: await saveSong(user.id, parsed.data) }, { status: 201 });
}
