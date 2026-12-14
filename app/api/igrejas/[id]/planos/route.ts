import { NextResponse } from "next/server";
import { currentUser } from "@/lib/server/auth";
import { checkRateLimit } from "@/lib/server/rate-limit";
import { requireChurchPermission } from "@/lib/server/churches";
import { listChurchServices, saveChurchService } from "@/lib/server/data";
import {
  databaseErrorResponse, databaseUnavailable, jsonError, readJson } from "@/lib/server/http";
import { firstZodError, servicePlanSchema } from "@/lib/server/validation";
import type { ServicePlan } from "@/lib/types";

/**
 * Plano de culto compartilhado da igreja. Leitura para todo
 * membro; escrita só para `plano.editar` (administrador e
 * operador) — editor de biblioteca e somente leitura recebem
 * 403 do servidor.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const unavailable = databaseUnavailable();
    if (unavailable) return unavailable;
    const user = await currentUser();
    if (!user) return jsonError(401, "Faça login para ver o plano da igreja.");
    const { id } = await params;
    const access = await requireChurchPermission(user, id, "plano.ver");
    if (!access.ok) return jsonError(access.status, access.error);
    return NextResponse.json({ services: await listChurchServices(id) });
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
    if (!user) return jsonError(401, "Faça login para salvar o plano da igreja.");
    if ((await checkRateLimit(`escrita:${user.id}`, "escrita")).limited) {
      return jsonError(429, "Muitas alterações em pouco tempo. Aguarde um instante e tente de novo.");
    }
    const { id } = await params;
    const access = await requireChurchPermission(user, id, "plano.editar");
    if (!access.ok) return jsonError(access.status, access.error);
    const parsed = servicePlanSchema.safeParse(await readJson(request));
    if (!parsed.success) return jsonError(400, firstZodError(parsed.error));
    const service = await saveChurchService(
      id,
      user.id,
      parsed.data as ServicePlan,
    );
    return NextResponse.json({ service }, { status: 201 });
  } catch (error) {
    return databaseErrorResponse(error);
  }
}
