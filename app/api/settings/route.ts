import { NextResponse } from "next/server";
import { currentUser } from "@/lib/server/auth";
import { getSettings, saveSettings } from "@/lib/server/data";
import { databaseUnavailable, jsonError, readJson } from "@/lib/server/http";
import { firstZodError, settingsSchema } from "@/lib/server/validation";

export async function GET() {
  const unavailable = databaseUnavailable();
  if (unavailable) return unavailable;
  const user = await currentUser();
  if (!user) return jsonError(401, "Faça login para acessar as preferências.");
  return NextResponse.json({ settings: await getSettings(user.id) });
}

export async function PUT(request: Request) {
  const unavailable = databaseUnavailable();
  if (unavailable) return unavailable;
  const user = await currentUser();
  if (!user) return jsonError(401, "Faça login para salvar as preferências.");
  const parsed = settingsSchema.safeParse(await readJson(request));
  if (!parsed.success) return jsonError(400, firstZodError(parsed.error));
  return NextResponse.json({ settings: await saveSettings(user.id, parsed.data) });
}
