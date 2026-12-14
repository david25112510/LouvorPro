import { NextResponse } from "next/server";
import { currentUser } from "@/lib/server/auth";
import { checkRateLimit } from "@/lib/server/rate-limit";
import { requireChurchPermission } from "@/lib/server/churches";
import { listChurchSongs, saveChurchSong } from "@/lib/server/data";
import {
  databaseErrorResponse, databaseUnavailable, jsonError, readJson } from "@/lib/server/http";
import { firstZodError, songSchema } from "@/lib/server/validation";
import type { Song } from "@/lib/types";

/**
 * Biblioteca compartilhada da igreja. Leitura para todo membro;
 * escrita só para quem tem `biblioteca.editar` (administrador e
 * editor) — somente leitura e operador recebem 403 do servidor,
 * não só botão escondido.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const unavailable = databaseUnavailable();
    if (unavailable) return unavailable;
    const user = await currentUser();
    if (!user) return jsonError(401, "Faça login para ver a biblioteca da igreja.");
    const { id } = await params;
    const access = await requireChurchPermission(user, id, "biblioteca.ver");
    if (!access.ok) return jsonError(access.status, access.error);
    return NextResponse.json({ songs: await listChurchSongs(id) });
  } catch (error) {
    return databaseErrorResponse(error);
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const unavailable = databaseUnavailable();
    if (unavailable) return unavailable;
    const user = await currentUser();
    if (!user) return jsonError(401, "Faça login para salvar na biblioteca da igreja.");
    if ((await checkRateLimit(`escrita:${user.id}`, "escrita")).limited) {
      return jsonError(429, "Muitas alterações em pouco tempo. Aguarde um instante e tente de novo.");
    }
    const { id } = await params;
    const access = await requireChurchPermission(user, id, "biblioteca.editar");
    if (!access.ok) return jsonError(access.status, access.error);
    const parsed = songSchema.safeParse(await readJson(request));
    if (!parsed.success) return jsonError(400, firstZodError(parsed.error));
    const song = await saveChurchSong(id, user.id, parsed.data as Song);
    return NextResponse.json({ song }, { status: 201 });
  } catch (error) {
    return databaseErrorResponse(error);
  }
}
