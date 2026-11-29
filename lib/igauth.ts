// Login "Instagram API with Unified Login" (Facebook Login for Business con configuración).
// Docs: https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-unified-login
import type { NextRequest } from "next/server";

export const API_VERSION = process.env.IG_API_VERSION || "v27.0";
const GRAPH = `https://graph.facebook.com/${API_VERSION}`;

export function oauthConfigured() {
  return Boolean(process.env.META_APP_ID && process.env.META_APP_SECRET && process.env.META_CONFIG_ID);
}

/** URL pública de la web (para armar la dirección de retorno del login) */
export function siteOrigin(req: NextRequest) {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/+$/, "");
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
  const proto = req.headers.get("x-forwarded-proto") || (host?.startsWith("localhost") ? "http" : "https");
  return host ? `${proto}://${host}` : new URL(req.url).origin;
}

export function redirectUri(req: NextRequest) {
  return `${siteOrigin(req)}/api/auth/callback`;
}

export function authorizeUrl(req: NextRequest, state: string, rerequest: boolean) {
  const p = new URLSearchParams({
    client_id: process.env.META_APP_ID || "",
    redirect_uri: redirectUri(req),
    config_id: process.env.META_CONFIG_ID || "",
    response_type: "code",
    override_default_response_type: "true",
    state,
  });
  if (rerequest) p.set("auth_type", "rerequest");
  return `https://www.facebook.com/${API_VERSION}/dialog/oauth?${p}`;
}

async function graphGet(path: string, params: Record<string, string>) {
  const res = await fetch(`${GRAPH}/${path}?${new URLSearchParams(params)}`, { cache: "no-store" });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data?.error) throw new Error(data?.error?.message || `Error ${res.status}`);
  return data;
}

/** code -> token de usuario del sistema (SUAT) */
export async function exchangeCode(req: NextRequest, code: string) {
  const base = {
    client_id: process.env.META_APP_ID || "",
    client_secret: process.env.META_APP_SECRET || "",
    code,
  };
  let data;
  try {
    data = await graphGet("oauth/access_token", { ...base, redirect_uri: redirectUri(req) });
  } catch (e) {
    // algunas configuraciones no aceptan redirect_uri en el canje: reintento sin él
    try {
      data = await graphGet("oauth/access_token", base);
    } catch {
      throw e;
    }
  }
  if (!data?.access_token) throw new Error("Meta no devolvió un token.");
  const expiresIn = Number(data.expires_in) || 0; // 0 = no vence
  return { token: data.access_token as string, expiresIn };
}

export type IgAccountInfo = { id: string; username: string; pic?: string };

/** Cuentas de Instagram que se compartieron con la app en el login */
export async function getAssignedAccounts(token: string): Promise<IgAccountInfo[]> {
  let rows: { id: string; username?: string; profile_picture_url?: string }[] = [];
  try {
    const d = await graphGet("me/assigned_instagram_accounts", {
      fields: "id,username,profile_picture_url",
      access_token: token,
    });
    rows = d.data || [];
  } catch {
    const d = await graphGet("me/assigned_instagram_accounts", { access_token: token });
    rows = d.data || [];
  }

  return Promise.all(
    rows.map(async (r) => {
      if (r.username) return { id: String(r.id), username: r.username, pic: r.profile_picture_url };
      try {
        const u = await graphGet(String(r.id), { fields: "username,profile_picture_url", access_token: token });
        return { id: String(r.id), username: u.username || String(r.id), pic: u.profile_picture_url };
      } catch {
        return { id: String(r.id), username: String(r.id) };
      }
    })
  );
}
