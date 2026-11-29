import { NextResponse, type NextRequest } from "next/server";
import { oauthConfigured, redirectUri } from "@/lib/igauth";
import { publicAccounts, readSession, writeSession } from "@/lib/session";

export const dynamic = "force-dynamic";

/** Estado de la conexión */
export async function GET(req: NextRequest) {
  const session = readSession(req);
  return NextResponse.json({
    oauth: oauthConfigured(),
    envToken: Boolean(process.env.IG_ACCESS_TOKEN),
    redirectUri: redirectUri(req),
    accounts: publicAccounts(session),
    active: session.active ?? null,
  });
}

/** { action: "switch" | "logout", id } */
export async function POST(req: NextRequest) {
  const { action, id } = (await req.json().catch(() => ({}))) as { action?: string; id?: string };
  const session = readSession(req);

  if (action === "switch" && session.accounts.some((a) => a.id === id)) {
    session.active = id;
  } else if (action === "logout") {
    session.accounts = session.accounts.filter((a) => a.id !== id);
    if (session.active === id) session.active = session.accounts[0]?.id;
  } else {
    return NextResponse.json({ error: "Acción inválida." }, { status: 400 });
  }

  const res = NextResponse.json({ accounts: publicAccounts(session), active: session.active ?? null });
  writeSession(res, session);
  return res;
}
