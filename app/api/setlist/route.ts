import { NextResponse } from "next/server";
import { z } from "zod";
import { currentUser } from "@/lib/server/auth";
import { getSetlist, saveSetlist } from "@/lib/server/data";
import { databaseUnavailable, jsonError, readJson } from "@/lib/server/http";
import { firstZodError } from "@/lib/server/validation";

const bodySchema = z.object({ setlist: z.array(z.string().max(120)).max(500) });

export async function GET() {
  const unavailable = databaseUnavailable();
  if (unavailable) return unavailable;
  const user = await currentUser();
  if (!user) return jsonError(401, "Faça login para acessar o setlist.");
  return NextResponse.json({ setlist: await getSetlist(user.id) });
}

export async function PUT(request: Request) {
  const unavailable = databaseUnavailable();
  if (unavailable) return unavailable;
  const user = await currentUser();
  if (!user) return jsonError(401, "Faça login para salvar o setlist.");
  const parsed = bodySchema.safeParse(await readJson(request));
  if (!parsed.success) return jsonError(400, firstZodError(parsed.error));
  return NextResponse.json({ setlist: await saveSetlist(user.id, parsed.data.setlist) });
}
