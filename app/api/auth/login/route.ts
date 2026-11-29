import crypto from "crypto";
import { NextResponse, type NextRequest } from "next/server";
import { authorizeUrl, oauthConfigured, siteOrigin } from "@/lib/igauth";
import { STATE_COOKIE } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  if (!oauthConfigured()) {
    const msg = "Faltan IG_APP_ID e IG_APP_SECRET en las variables de entorno de Vercel.";
    return NextResponse.redirect(`${siteOrigin(req)}/?authError=${encodeURIComponent(msg)}`);
  }
  const state = crypto.randomBytes(16).toString("hex");
  const forceLogin = req.nextUrl.searchParams.get("add") === "1";
  const res = NextResponse.redirect(authorizeUrl(req, state, forceLogin));
  res.cookies.set(STATE_COOKIE, state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 600,
  });
  return res;
}
