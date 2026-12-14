import { NextResponse } from "next/server";
import { currentUser } from "@/lib/server/auth";
import { checkRateLimit } from "@/lib/server/rate-limit";
import { requireChurchPermission } from "@/lib/server/churches";
import { deleteChurchSong } from "@/lib/server/data";
import {
  databaseErrorResponse, databaseUnavailable, jsonError } from "@/lib/server/http";

/** Exclui música da biblioteca da igreja (biblioteca.editar). */
export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string; songId: string }> },
) {
  try {
    const unavailable = databaseUnavailable();
    if (unavailable) return unavailable;
    const user = await currentUser();
    if (!user) return jsonError(401, "Faça login para excluir da biblioteca da igreja.");
    if ((await checkRateLimit(`escrita:${user.id}`, "escrita")).limited) {
      return jsonError(429, "Muitas alterações em pouco tempo. Aguarde um instante e tente de novo.");
    }
    const { id, songId } = await params;
    const access = await requireChurchPermission(user, id, "biblioteca.editar");
    if (!access.ok) return jsonError(access.status, access.error);
    const removed = await deleteChurchSong(id, user.id, decodeURIComponent(songId));
    if (!removed) return jsonError(404, "Música não encontrada nesta igreja.");
    return NextResponse.json({ ok: true });
  } catch (error) {
    return databaseErrorResponse(error);
  }
}
