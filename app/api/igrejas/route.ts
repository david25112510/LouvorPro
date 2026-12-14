import { NextResponse } from "next/server";
import { currentUser } from "@/lib/server/auth";
import { checkRateLimit } from "@/lib/server/rate-limit";
import {
  createChurch,
  listMyChurches,
  verifiedEmailGate,
} from "@/lib/server/churches";
import {
  databaseErrorResponse, databaseUnavailable, jsonError, readJson } from "@/lib/server/http";
import { createChurchSchema, firstZodError } from "@/lib/server/validation";

/** Igrejas das quais a conta faz parte (com o papel em cada uma). */
export async function GET() {
  try {
    const unavailable = databaseUnavailable();
    if (unavailable) return unavailable;
    const user = await currentUser();
    if (!user) return jsonError(401, "Faça login para ver suas igrejas.");
    return NextResponse.json({ churches: await listMyChurches(user.id) });
  } catch (error) {
    return databaseErrorResponse(error);
  }
}

/** Cria a igreja; quem cria nasce administrador. */
export async function POST(request: Request) {
  try {
    const unavailable = databaseUnavailable();
    if (unavailable) return unavailable;
    const user = await currentUser();
    if (!user) return jsonError(401, "Faça login para criar uma igreja.");
    if ((await checkRateLimit(`escrita:${user.id}`, "escrita")).limited) {
      return jsonError(429, "Muitas alterações em pouco tempo. Aguarde um instante e tente de novo.");
    }
    const gate = verifiedEmailGate(user);
    if (gate) return jsonError(403, gate);
    const parsed = createChurchSchema.safeParse(await readJson(request));
    if (!parsed.success) return jsonError(400, firstZodError(parsed.error));
    const church = await createChurch(user, parsed.data.name);
    return NextResponse.json({ church }, { status: 201 });
  } catch (error) {
    return databaseErrorResponse(error);
  }
}
