import { NextResponse } from "next/server";
import { paginationMeta, parsePaginationParams } from "@/lib/database";
import { currentUser } from "@/lib/server/auth";
import { checkRateLimit } from "@/lib/server/rate-limit";
import { countSongs, listSongs, saveSong } from "@/lib/server/data";
import {
  databaseErrorResponse,
  databaseUnavailable,
  jsonError,
  readJson,
} from "@/lib/server/http";
import { firstZodError, songSchema } from "@/lib/server/validation";

/**
 * Biblioteca da conta. Sem parâmetros, devolve tudo (cliente antigo
 * e sincronização); com `?limit=&offset=`, pagina com teto de 500
 * e devolve os metadados da página (Fase 15).
 */
export async function GET(request: Request) {
  try {
    const unavailable = databaseUnavailable();
    if (unavailable) return unavailable;
    const user = await currentUser();
    if (!user) return jsonError(401, "Faça login para acessar suas músicas.");
    const parsed = parsePaginationParams(new URL(request.url).searchParams);
    if (!parsed.ok) return jsonError(400, parsed.error);
    if (!parsed.pagination) {
      return NextResponse.json({ songs: await listSongs(user.id) });
    }
    const [songs, total] = await Promise.all([
      listSongs(user.id, parsed.pagination),
      countSongs(user.id),
    ]);
    return NextResponse.json({
      songs,
      pagination: paginationMeta(parsed.pagination, total),
    });
  } catch (error) {
    return databaseErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const unavailable = databaseUnavailable();
    if (unavailable) return unavailable;
    const user = await currentUser();
    if (!user) return jsonError(401, "Faça login para salvar músicas.");
    if ((await checkRateLimit(`escrita:${user.id}`, "escrita")).limited) {
      return jsonError(429, "Muitas alterações em pouco tempo. Aguarde um instante e tente de novo.");
    }
    const parsed = songSchema.safeParse(await readJson(request));
    if (!parsed.success) return jsonError(400, firstZodError(parsed.error));
    return NextResponse.json(
      { song: await saveSong(user.id, parsed.data) },
      { status: 201 },
    );
  } catch (error) {
    return databaseErrorResponse(error);
  }
}
