// Solo se usa desde las rutas /api (servidor): el token nunca llega al navegador.
import type { NextRequest } from "next/server";
import { activeAccount, readSession } from "./session";
import type { IgComment, PostInfo } from "./types";

const VERSION = process.env.IG_API_VERSION || "v27.0";
const MAX_MEDIA_PAGES = 60; // 60 x 100 = hasta 6000 publicaciones recorridas

export class IgError extends Error {
  status: number;
  constructor(message: string, status = 500) {
    super(message);
    this.status = status;
  }
}

export type Creds = { token: string; base: string; userId: string; username?: string };

/** Cuenta conectada con el botón (cookie) o, si no hay, el token fijo de las variables de entorno */
export function getCreds(req: NextRequest): Creds {
  const acc = activeAccount(readSession(req));
  if (acc) {
    return { token: acc.token, base: `https://graph.facebook.com/${VERSION}`, userId: acc.id, username: acc.username };
  }
  if (process.env.IG_ACCESS_TOKEN) {
    const host = (process.env.IG_GRAPH_HOST || "graph.facebook.com").replace(/^https?:\/\//, "");
    const userId = process.env.IG_USER_ID || (host.includes("graph.instagram.com") ? "me" : "");
    if (!userId) throw new IgError("Falta configurar IG_USER_ID en las variables de entorno.", 500);
    return { token: process.env.IG_ACCESS_TOKEN, base: `https://${host}/${VERSION}`, userId };
  }
  throw new IgError("Conectá una cuenta de Instagram para cargar comentarios.", 401);
}

async function igGet(creds: Creds, path: string, params: Record<string, string>) {
  const qs = new URLSearchParams({ ...params, access_token: creds.token });
  let res: Response;
  try {
    res = await fetch(`${creds.base}/${path}?${qs}`, { cache: "no-store" });
  } catch {
    throw new IgError("No se pudo conectar con Instagram. Probá de nuevo en un momento.", 502);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data?.error) {
    const code = data?.error?.code;
    let msg: string = data?.error?.message || `Error ${res.status} de Instagram`;
    if (code === 190)
      msg = creds.username
        ? `El acceso de @${creds.username} ya no es válido. Tocá "Salir" en esa cuenta y volvé a conectarla.`
        : "El token de Instagram venció o es inválido. Generá uno nuevo.";
    else if (code === 4 || code === 17 || code === 32 || code === 613)
      msg = "Instagram limitó las consultas por un rato. Esperá unos minutos y reintentá.";
    throw new IgError(msg, res.status >= 400 && res.status < 600 ? res.status : 502);
  }
  return data;
}

function shortcodeFromPermalink(p?: string) {
  return p?.match(/\/(?:p|reel|reels|tv)\/([A-Za-z0-9_-]+)/)?.[1];
}

/** Busca la publicación (de la cuenta conectada) que corresponde al shortcode */
export async function findMedia(creds: Creds, shortcode: string): Promise<PostInfo> {
  const fields =
    "id,permalink,caption,comments_count,media_type,media_url,thumbnail_url,timestamp,username";
  let after: string | undefined;

  for (let page = 0; page < MAX_MEDIA_PAGES; page++) {
    const params: Record<string, string> = { fields, limit: "100" };
    if (after) params.after = after;
    const data = await igGet(creds, `${creds.userId}/media`, params);

    for (const m of data.data || []) {
      if (shortcodeFromPermalink(m.permalink) === shortcode) {
        return {
          id: m.id,
          permalink: m.permalink,
          caption: m.caption,
          commentsCount: m.comments_count,
          mediaType: m.media_type,
          thumbnail: m.thumbnail_url || (m.media_type !== "VIDEO" ? m.media_url : undefined),
          username: m.username,
          timestamp: m.timestamp,
        };
      }
    }
    if (!data.paging?.next || !data.paging?.cursors?.after) break;
    after = data.paging.cursors.after;
  }
  throw new IgError(
    `No encontré esa publicación en la cuenta${creds.username ? ` @${creds.username}` : " conectada"}. Solo se pueden leer comentarios de publicaciones propias: cambiá de cuenta o usá "Pegar comentarios".`,
    404
  );
}

/** Trae UNA página de comentarios (el cliente va pidiendo páginas hasta terminar) */
export async function getCommentsPage(
  creds: Creds,
  mediaId: string,
  after?: string,
  withReplies = true
): Promise<{ comments: IgComment[]; next: string | null }> {
  const fields = withReplies
    ? "id,text,username,timestamp,like_count,replies.limit(100){id,text,username,timestamp,like_count}"
    : "id,text,username,timestamp,like_count";
  const params: Record<string, string> = { fields, limit: "50" };
  if (after) params.after = after;

  const data = await igGet(creds, `${mediaId}/comments`, params);
  const comments: IgComment[] = [];

  for (const c of data.data || []) {
    comments.push({
      id: c.id,
      username: c.username || "",
      text: c.text || "",
      timestamp: c.timestamp,
      likeCount: c.like_count,
    });
    for (const r of c.replies?.data || []) {
      comments.push({
        id: r.id,
        username: r.username || "",
        text: r.text || "",
        timestamp: r.timestamp,
        likeCount: r.like_count,
        isReply: true,
        parentId: c.id,
      });
    }
  }

  const next = data.paging?.next && data.paging?.cursors?.after ? data.paging.cursors.after : null;
  return { comments, next };
}
