import { NextResponse, type NextRequest } from "next/server";
import { exchangeCode, getProfile, siteOrigin, toLongLived } from "@/lib/igauth";
import { MAX_ACCOUNTS, readSession, STATE_COOKIE, writeSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const origin = siteOrigin(req);
  const sp = req.nextUrl.searchParams;
  const fail = (msg: string) => {
    const res = NextResponse.redirect(`${origin}/?authError=${encodeURIComponent(msg)}`);
    res.cookies.delete(STATE_COOKIE);
    return res;
  };

  if (sp.get("error")) {
    return fail(
      sp.get("error_reason") === "user_denied"
        ? "Cancelaste la conexión con Instagram."
        : sp.get("error_description") || "Instagram rechazó la conexión."
    );
  }

  const code = sp.get("code");
  const state = sp.get("state");
  if (!code) return fail("Instagram no devolvió el código de acceso.");
  if (!state || state !== req.cookies.get(STATE_COOKIE)?.value) {
    return fail("La conexión expiró o se abrió en otra pestaña. Probá de nuevo.");
  }

  try {
    const short = await exchangeCode(req, code);
    const { token, expiresIn } = await toLongLived(short);
    const profile = await getProfile(token);
    const now = Date.now();

    const session = readSession(req);
    const others = session.accounts.filter((a) => a.id !== profile.id);
    session.accounts = [
      { ...profile, token, exp: now + expiresIn * 1000, ref: now },
      ...others,
    ].slice(0, MAX_ACCOUNTS);
    session.active = profile.id;

    const res = NextResponse.redirect(`${origin}/?connected=${encodeURIComponent(profile.username)}`);
    writeSession(res, session);
    res.cookies.delete(STATE_COOKIE);
    return res;
  } catch (e) {
    return fail(`No se pudo conectar: ${(e as Error).message}`);
  }
}
