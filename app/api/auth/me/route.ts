import { NextResponse } from "next/server";
import { currentUser } from "@/lib/server/auth";
import { isDatabaseConfigured } from "@/lib/server/db";

export async function GET() {
  return NextResponse.json({
    user: await currentUser(),
    cloudConfigured: isDatabaseConfigured(),
  });
}
