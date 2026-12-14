import { NextResponse } from "next/server";
import { currentUser } from "@/lib/server/auth";
import {
  databaseErrorResponse,
  databaseUnavailable,
  jsonError,
} from "@/lib/server/http";
import { buildAccountDataExport } from "@/lib/server/privacy";
import { checkRateLimit } from "@/lib/server/rate-limit";

/**
 * Exportação completa dos dados da conta (LGPD art. 18, Fase 17):
 * JSON para baixar com perfil, igrejas/equipe, conteúdo pessoal,
 * sessões, dispositivos remotos, convites criados e auditoria —
 * nunca senha/token/código (só existem como hash no servidor).
 */
export async function GET() {
  try {
    const unavailable = databaseUnavailable();
    if (unavailable) return unavailable;
    const user = await currentUser();
    if (!user) return jsonError(401, "Faça login para exportar seus dados.");
    if (
      (await checkRateLimit(`exportar:${user.id}`, "exportacao")).limited
    ) {
      return jsonError(
        429,
        "Muitas exportações em pouco tempo. Aguarde um pouco e tente de novo.",
      );
    }
    const { fileName, data } = await buildAccountDataExport(user.id);
    return new NextResponse(JSON.stringify(data, null, 2), {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${fileName}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return databaseErrorResponse(error);
  }
}
