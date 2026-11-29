import { NextResponse, type NextRequest } from "next/server";
import { exchangeCode, getAssignedAccounts, siteOrigin } from "@/lib/igauth";
import { MAX_ACCOUNTS, readSession, STATE_COOKIE, writeSession } from "@/lib/session";

export const dynamic = "force-dynamic";

const TEN_YEARS = 10 * 365 * 24 * 3600 * 1000;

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
        ? "Cancelaste la conexión."
        : sp.get("error_description") || "Meta rechazó la conexión."
    );
  }

  const code = sp.get("code");
  const state = sp.get("state");
  if (!code) return fail("Meta no devolvió el código de acceso.");
  if (!state || state !== req.cookies.get(STATE_COOKIE)?.value) {
    return fail("La conexión expiró o se abrió en otra pestaña. Probá de nuevo.");
  }

  try {
    const { token, expiresIn } = await exchangeCode(req, code);
    const igAccounts = await getAssignedAccounts(token);
    if (!igAccounts.length) {
      return fail(
        "No se compartió ninguna cuenta de Instagram. Volvé a conectar y, en la pantalla de Meta, marcá la cuenta de Instagram."
      );
    }

    const now = Date.now();
    const exp = expiresIn ? now + expiresIn * 1000 : now + TEN_YEARS;
    const session = readSession(req);
    const newIds = new Set(igAccounts.map((a) => a.id));
    session.accounts = [
      ...igAccounts.map((a) => ({ ...a, token, exp, ref: now })),
      ...session.accounts.filter((a) => !newIds.has(a.id)),
    ].slice(0, MAX_ACCOUNTS);
    session.active = igAccounts[0].id;

    const names = igAccounts.map((a) => a.username).join(", @");
    const res = NextResponse.redirect(`${origin}/?connected=${encodeURIComponent(names)}`);
    writeSession(res, session);
    res.cookies.delete(STATE_COOKIE);
    return res;
  } catch (e) {
    return fail(`No se pudo conectar: ${(e as Error).message}`);
  }
}
