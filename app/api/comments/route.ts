import { NextResponse, type NextRequest } from "next/server";
import { getCommentsPage, getCreds, IgError } from "@/lib/instagram";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const mediaId = sp.get("mediaId");
  const after = sp.get("after") || undefined;
  const replies = sp.get("replies") !== "0";

  if (!mediaId || !/^[0-9_]+$/.test(mediaId)) {
    return NextResponse.json({ error: "ID de publicación inválido." }, { status: 400 });
  }
  try {
    const page = await getCommentsPage(getCreds(req), mediaId, after, replies);
    return NextResponse.json(page);
  } catch (e) {
    const err = e as IgError;
    return NextResponse.json({ error: err.message }, { status: err.status || 500 });
  }
}
