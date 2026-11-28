import { NextResponse } from "next/server";
import { findMedia, IgError } from "@/lib/instagram";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request) {
  const shortcode = new URL(req.url).searchParams.get("shortcode");
  if (!shortcode || !/^[A-Za-z0-9_-]+$/.test(shortcode)) {
    return NextResponse.json({ error: "Link de publicación inválido." }, { status: 400 });
  }
  try {
    const post = await findMedia(shortcode);
    return NextResponse.json({ post });
  } catch (e) {
    const err = e as IgError;
    return NextResponse.json({ error: err.message }, { status: err.status || 500 });
  }
}
