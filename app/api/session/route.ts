import { NextResponse, type NextRequest } from "next/server";
import { oauthConfigured, redirectUri, refreshToken } from "@/lib/igauth";
import { publicAccounts, readSession, writeSession } from "@/lib/session";

export const dynamic = "force-dynamic";

const DAY = 24 * 3600 * 1000;

/** Estado de la conexión. De paso renueva los tokens que tengan más de 7 días. */
export async function GET(req: NextRequest) {
  const session = readSession(req);
  let changed = false;

  await Promise.all(
    session.accounts.map(async (a) => {
      if (Date.now() - a.ref < 7 * DAY) return;
      try {
        const r = await refreshToken(a.token);
        a.token = r.token;
        a.exp = Date.now() + r.expiresIn * 1000;
        a.ref = Date.now();
        changed = true;
      } catch {
        /* si falla, se reintenta en la próxima visita */
      }
    })
  );

  const res = NextResponse.json({
    oauth: oauthConfigured(),
    envToken: Boolean(process.env.IG_ACCESS_TOKEN),
    redirectUri: redirectUri(req),
    accounts: publicAccounts(session),
    active: session.active ?? null,
  });
  if (changed) writeSession(res, session);
  return res;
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
