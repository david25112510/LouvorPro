import { z } from "zod";
import { NextResponse } from "next/server";
import { currentUser } from "@/lib/server/auth";
import { getSetlist, saveSetlist } from "@/lib/server/data";
import {
  databaseErrorResponse, databaseUnavailable, jsonError, readJson } from "@/lib/server/http";
import { firstZodError, setlistSchema } from "@/lib/server/validation";


const bodySchema = z.object({ setlist: setlistSchema });

export async function GET() {
  try {
    const unavailable = databaseUnavailable();
    if (unavailable) return unavailable;
    const user = await currentUser();
    if (!user) return jsonError(401, "Faça login para acessar o setlist.");
    return NextResponse.json({ setlist: await getSetlist(user.id) });
  } catch (error) {
    return databaseErrorResponse(error);
  }
}

export async function PUT(request: Request) {
  try {
    const unavailable = databaseUnavailable();
    if (unavailable) return unavailable;
    const user = await currentUser();
    if (!user) return jsonError(401, "Faça login para salvar o setlist.");
    const parsed = bodySchema.safeParse(await readJson(request));
    if (!parsed.success) return jsonError(400, firstZodError(parsed.error));
    return NextResponse.json({ setlist: await saveSetlist(user.id, parsed.data.setlist) });
  } catch (error) {
    return databaseErrorResponse(error);
  }
}
