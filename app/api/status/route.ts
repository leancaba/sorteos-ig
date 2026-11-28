import { NextResponse } from "next/server";
import { isConfigured } from "@/lib/instagram";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ configured: isConfigured() });
}
