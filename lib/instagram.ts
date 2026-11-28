// Solo se usa desde las rutas /api (servidor): el token nunca llega al navegador.
import type { IgComment, PostInfo } from "./types";

const HOST = (process.env.IG_GRAPH_HOST || "graph.facebook.com").replace(/^https?:\/\//, "");
const VERSION = process.env.IG_API_VERSION || "v23.0";
const BASE = `https://${HOST}/${VERSION}`;
const MAX_MEDIA_PAGES = 60; // 60 x 100 = hasta 6000 publicaciones recorridas

export class IgError extends Error {
  status: number;
  constructor(message: string, status = 500) {
    super(message);
    this.status = status;
  }
}

function config() {
  const token = process.env.IG_ACCESS_TOKEN;
  const userId = process.env.IG_USER_ID || (HOST.includes("graph.instagram.com") ? "me" : "");
  if (!token) throw new IgError("Falta configurar IG_ACCESS_TOKEN en las variables de entorno.", 500);
  if (!userId) throw new IgError("Falta configurar IG_USER_ID en las variables de entorno.", 500);
  return { token, userId };
}

export function isConfigured() {
  return Boolean(
    process.env.IG_ACCESS_TOKEN &&
      (process.env.IG_USER_ID || HOST.includes("graph.instagram.com"))
  );
}

async function igGet(path: string, params: Record<string, string>) {
  const { token } = config();
  const qs = new URLSearchParams({ ...params, access_token: token });
  const res = await fetch(`${BASE}/${path}?${qs}`, { cache: "no-store" });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data?.error) {
    const code = data?.error?.code;
    let msg: string = data?.error?.message || `Error ${res.status} de Instagram`;
    if (code === 190) msg = "El token de Instagram venció o es inválido. Generá uno nuevo.";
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
export async function findMedia(shortcode: string): Promise<PostInfo> {
  const { userId } = config();
  const fields =
    "id,permalink,caption,comments_count,media_type,media_url,thumbnail_url,timestamp,username";
  let after: string | undefined;

  for (let page = 0; page < MAX_MEDIA_PAGES; page++) {
    const params: Record<string, string> = { fields, limit: "100" };
    if (after) params.after = after;
    const data = await igGet(`${userId}/media`, params);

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
    "No encontré esa publicación en la cuenta conectada. Solo se pueden leer comentarios de publicaciones propias (usá el modo 'Pegar comentarios' para otros casos).",
    404
  );
}

/** Trae UNA página de comentarios (el cliente va pidiendo páginas hasta terminar) */
export async function getCommentsPage(
  mediaId: string,
  after?: string,
  withReplies = true
): Promise<{ comments: IgComment[]; next: string | null }> {
  const fields = withReplies
    ? "id,text,username,timestamp,like_count,replies.limit(100){id,text,username,timestamp,like_count}"
    : "id,text,username,timestamp,like_count";
  const params: Record<string, string> = { fields, limit: "50" };
  if (after) params.after = after;

  const data = await igGet(`${mediaId}/comments`, params);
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
