// Sesión guardada en una cookie cifrada (AES-256-GCM). No hace falta base de datos.
// El token de cada cuenta vive solo en esa cookie (httpOnly): el navegador no lo puede leer.
import crypto from "crypto";
import type { NextRequest, NextResponse } from "next/server";

export type Account = {
  id: string;
  username: string;
  pic?: string;
  token: string;
  exp: number; // vencimiento del token (ms)
  ref: number; // última renovación (ms)
};

export type Session = { accounts: Account[]; active?: string };

const COOKIE = "sig_session";
export const STATE_COOKIE = "sig_oauth_state";
export const MAX_ACCOUNTS = 5;

function key() {
  const secret = process.env.SESSION_SECRET || process.env.META_APP_SECRET;
  if (!secret) throw new Error("Falta META_APP_SECRET en las variables de entorno.");
  return crypto.createHash("sha256").update(`sorteos-ig:${secret}`).digest();
}

function seal(data: unknown): string {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", key(), iv);
  const enc = Buffer.concat([c.update(JSON.stringify(data), "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), enc]).toString("base64url");
}

function unseal<T>(value: string): T | null {
  try {
    const buf = Buffer.from(value, "base64url");
    const d = crypto.createDecipheriv("aes-256-gcm", key(), buf.subarray(0, 12));
    d.setAuthTag(buf.subarray(12, 28));
    const out = Buffer.concat([d.update(buf.subarray(28)), d.final()]);
    return JSON.parse(out.toString("utf8")) as T;
  } catch {
    return null;
  }
}

export function readSession(req: NextRequest): Session {
  const raw = req.cookies.get(COOKIE)?.value;
  const s = raw ? unseal<Session>(raw) : null;
  if (!s || !Array.isArray(s.accounts)) return { accounts: [] };
  const now = Date.now();
  s.accounts = s.accounts.filter((a) => a.exp > now);
  if (!s.accounts.some((a) => a.id === s.active)) s.active = s.accounts[0]?.id;
  return s;
}

export function writeSession(res: NextResponse, s: Session) {
  if (!s.accounts.length) {
    res.cookies.delete(COOKIE);
    return;
  }
  res.cookies.set(COOKIE, seal(s), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 90,
  });
}

export function activeAccount(s: Session): Account | undefined {
  return s.accounts.find((a) => a.id === s.active);
}

export function publicAccounts(s: Session) {
  return s.accounts.map(({ id, username, pic, exp }) => ({ id, username, pic, exp }));
}
