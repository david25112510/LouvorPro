import { NextResponse } from "next/server";
import { createSession, findUserByEmail, hashPassword, rateLimited } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";
import { databaseUnavailable, jsonError, readJson } from "@/lib/server/http";
import { credentialsSchema, firstZodError } from "@/lib/server/validation";

export async function POST(request: Request) {
  const unavailable = databaseUnavailable();
  if (unavailable) return unavailable;
  const parsed = credentialsSchema.safeParse(await readJson(request));
  if (!parsed.success) return jsonError(400, firstZodError(parsed.error));
  const { name, email, password } = parsed.data;
  if (rateLimited(`register:${email}`)) {
    return jsonError(429, "Muitas tentativas. Aguarde alguns minutos e tente de novo.");
  }
  if (await findUserByEmail(email)) {
    return jsonError(409, "Já existe uma conta com este e-mail. Faça login.");
  }
  const db = await getDb();
  const user = (await db.user.create({
    data: { name: name || null, email, passwordHash: await hashPassword(password) },
    select: { id: true, name: true, email: true },
  })) as { id: string; name: string | null; email: string };
  await createSession(user.id);
  return NextResponse.json({ user }, { status: 201 });
}
