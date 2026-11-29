// Login oficial "Instagram API with Instagram Login" (OAuth).
import type { NextRequest } from "next/server";

const VERSION = process.env.IG_API_VERSION || "v23.0";
export const SCOPES = ["instagram_business_basic", "instagram_business_manage_comments"];

export function oauthConfigured() {
  return Boolean(process.env.IG_APP_ID && process.env.IG_APP_SECRET);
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

export function authorizeUrl(req: NextRequest, state: string, forceLogin: boolean) {
  const p = new URLSearchParams({
    client_id: process.env.IG_APP_ID || "",
    redirect_uri: redirectUri(req),
    response_type: "code",
    scope: SCOPES.join(","),
    state,
    enable_fb_login: "0",
  });
  if (forceLogin) {
    p.set("force_reauth", "true");
    p.set("force_authentication", "1");
  }
  return `https://www.instagram.com/oauth/authorize?${p}`;
}

async function readJson(res: Response) {
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data?.error || data?.error_message) {
    const msg =
      data?.error_message || data?.error?.message || (typeof data?.error === "string" ? data.error : "") || `Error ${res.status}`;
    throw new Error(msg);
  }
  return data;
}

/** code -> token corto (1 h) */
export async function exchangeCode(req: NextRequest, code: string) {
  const body = new URLSearchParams({
    client_id: process.env.IG_APP_ID || "",
    client_secret: process.env.IG_APP_SECRET || "",
    grant_type: "authorization_code",
    redirect_uri: redirectUri(req),
    code,
  });
  const data = await readJson(await fetch("https://api.instagram.com/oauth/access_token", { method: "POST", body }));
  const row = Array.isArray(data?.data) ? data.data[0] : data;
  if (!row?.access_token) throw new Error("Instagram no devolvió un token.");
  return row.access_token as string;
}

/** token corto -> token largo (60 días) */
export async function toLongLived(shortToken: string) {
  const p = new URLSearchParams({
    grant_type: "ig_exchange_token",
    client_secret: process.env.IG_APP_SECRET || "",
    access_token: shortToken,
  });
  const data = await readJson(await fetch(`https://graph.instagram.com/access_token?${p}`));
  return { token: data.access_token as string, expiresIn: Number(data.expires_in) || 60 * 24 * 3600 };
}

/** renueva un token largo por otros 60 días (necesita tener más de 24 h) */
export async function refreshToken(token: string) {
  const p = new URLSearchParams({ grant_type: "ig_refresh_token", access_token: token });
  const data = await readJson(await fetch(`https://graph.instagram.com/refresh_access_token?${p}`));
  return { token: data.access_token as string, expiresIn: Number(data.expires_in) || 60 * 24 * 3600 };
}

export async function getProfile(token: string) {
  const p = new URLSearchParams({ fields: "user_id,username,profile_picture_url", access_token: token });
  const data = await readJson(await fetch(`https://graph.instagram.com/${VERSION}/me?${p}`));
  return {
    id: String(data.user_id || data.id),
    username: String(data.username || ""),
    pic: data.profile_picture_url as string | undefined,
  };
}
