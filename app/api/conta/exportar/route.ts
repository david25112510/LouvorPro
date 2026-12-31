import { NextResponse } from "next/server";
import { z } from "zod";
import { currentUser, findUserById, verifyPassword } from "@/lib/server/auth";
import {
  databaseErrorResponse,
  databaseUnavailable,
  jsonError,
  readJson,
} from "@/lib/server/http";
import { buildAccountDataExport } from "@/lib/server/privacy";
import { checkRateLimit } from "@/lib/server/rate-limit";

/**
 * Exportação completa dos dados da conta (LGPD art. 18, Fase 17):
 * JSON para baixar com perfil, igrejas/equipe, conteúdo pessoal,
 * sessões, dispositivos remotos, convites criados e auditoria —
 * nunca senha/token/código (só existem como hash no servidor).
 */
export async function POST(request: Request) {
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
    const parsed = z.object({ password: z.string().min(1).max(72) }).safeParse(await readJson(request));
    if (!parsed.success) return jsonError(400, "Informe sua senha para exportar os dados.");
    const account = await findUserById(user.id);
    if (!account || !(await verifyPassword(parsed.data.password, account.passwordHash))) {
      return jsonError(401, "A senha não confere.");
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
