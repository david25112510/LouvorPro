import { NextResponse } from "next/server";
import { verificationRequired } from "@/lib/accounts";
import { currentUser } from "@/lib/server/auth";
import { isDatabaseConfigured } from "@/lib/server/db";
import { isEmailConfigured } from "@/lib/server/email";

export async function GET() {
  return NextResponse.json({
    user: await currentUser(),
    cloudConfigured: isDatabaseConfigured(),
    // Fase 16: a tela declara o limite quando não há provedor.
    emailConfigured: isEmailConfigured(),
    verificationRequired: verificationRequired(process.env),
  });
}
