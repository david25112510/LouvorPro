import { NextResponse } from "next/server";
import {
  createSession,
  findUserByEmail,
  rateLimited,
  verifyPassword,
} from "@/lib/server/auth";
import {
  databaseErrorResponse, databaseUnavailable, jsonError, readJson } from "@/lib/server/http";
import { credentialsSchema, firstZodError } from "@/lib/server/validation";

// Hash descartável para o tempo de resposta não revelar se o e-mail existe.
const DUMMY_HASH = "$2b$12$abcdefghijklmnopqrstuuVzvGVvGVvGVvGVvGVvGVvGVvGVvGVvG";

export async function POST(request: Request) {
  try {
    const unavailable = databaseUnavailable();
    if (unavailable) return unavailable;
    const parsed = credentialsSchema.safeParse(await readJson(request));
    if (!parsed.success) return jsonError(400, firstZodError(parsed.error));
    const { email, password } = parsed.data;
    if (rateLimited(`login:${email}`)) {
      return jsonError(429, "Muitas tentativas. Aguarde alguns minutos e tente de novo.");
    }
    const user = await findUserByEmail(email);
    const ok = await verifyPassword(password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !ok) return jsonError(401, "E-mail ou senha inválidos.");
    await createSession(user.id);
    return NextResponse.json({
      user: { id: user.id, name: user.name, email: user.email },
    });
  } catch (error) {
    return databaseErrorResponse(error);
  }
}
