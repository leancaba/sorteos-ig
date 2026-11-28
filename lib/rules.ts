import type { ExcludeReason, IgComment, Rules } from "./types";

/** minúsculas, sin acentos, espacios colapsados */
export function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** deja solo letras/números para comparar por palabra completa */
function wordsOnly(s: string): string {
  return normalize(s).replace(/[^\p{L}\p{N}@._]+/gu, " ").trim();
}

/** true si el texto contiene la palabra/frase (palabra completa, sin acentos ni mayúsculas) */
export function containsTerm(text: string, term: string): boolean {
  const t = wordsOnly(term);
  if (!t) {
    // términos sin letras (ej: emojis) -> búsqueda literal
    return text.includes(term.trim());
  }
  return ` ${wordsOnly(text)} `.includes(` ${t} `);
}

export function cleanUser(u: string): string {
  return u.trim().replace(/^@+/, "").toLowerCase();
}

export function countMentions(text: string, self: string): number {
  const found = new Set<string>();
  for (const m of text.matchAll(/@([A-Za-z0-9._]+)/g)) {
    const u = m[1].toLowerCase().replace(/\.+$/, "");
    if (u && u !== self.toLowerCase()) found.add(u);
  }
  return found.size;
}

export type RulesOutput = {
  valid: IgComment[];
  excluded: { comment: IgComment; reason: ExcludeReason }[];
  uniqueUsers: number;
};

export function applyRules(all: IgComment[], rules: Rules): RulesOutput {
  const sorted = [...all].sort((a, b) =>
    (a.timestamp || "").localeCompare(b.timestamp || "")
  );
  const excludeUsers = new Set(rules.excludeUsers.map(cleanUser).filter(Boolean));
  const keywords = rules.keywords.filter((k) => k.trim());
  const excludeWords = rules.excludeWords.filter((k) => k.trim());

  const valid: IgComment[] = [];
  const excluded: RulesOutput["excluded"] = [];
  const seenText = new Set<string>();
  const seenUser = new Set<string>();

  for (const c of sorted) {
    const user = cleanUser(c.username);
    let reason: ExcludeReason | null = null;

    if (c.isReply && !rules.includeReplies) reason = "reply";
    else if (excludeUsers.has(user)) reason = "excludedUser";
    else if (
      keywords.length &&
      !(rules.keywordMode === "all"
        ? keywords.every((k) => containsTerm(c.text, k))
        : keywords.some((k) => containsTerm(c.text, k)))
    )
      reason = "keyword";
    else if (excludeWords.some((w) => containsTerm(c.text, w))) reason = "excludedWord";
    else if (rules.minMentions > 0 && countMentions(c.text, user) < rules.minMentions)
      reason = "mentions";
    else if (rules.dedupeText && seenText.has(`${user}|${normalize(c.text)}`))
      reason = "duplicateText";
    else if (rules.uniqueUsers && seenUser.has(user)) reason = "duplicateUser";

    if (reason) {
      excluded.push({ comment: c, reason });
      continue;
    }
    seenText.add(`${user}|${normalize(c.text)}`);
    seenUser.add(user);
    valid.push(c);
  }

  return { valid, excluded, uniqueUsers: seenUser.size };
}

/** entero aleatorio criptográficamente seguro y sin sesgo en [0, n) */
function randomInt(n: number): number {
  const limit = Math.floor(0x100000000 / n) * n;
  const buf = new Uint32Array(1);
  let x: number;
  do {
    crypto.getRandomValues(buf);
    x = buf[0];
  } while (x >= limit);
  return x % n;
}

/**
 * Mezcla todas las participaciones válidas (Fisher–Yates) y toma
 * los primeros `count` usuarios distintos: ganador + suplentes en orden.
 */
export function drawWinners(valid: IgComment[], count: number): IgComment[] {
  const arr = [...valid];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  const out: IgComment[] = [];
  const seen = new Set<string>();
  for (const c of arr) {
    const u = cleanUser(c.username);
    if (seen.has(u)) continue;
    seen.add(u);
    out.push(c);
    if (out.length === count) break;
  }
  return out;
}

/** extrae el shortcode de un link de post / reel */
export function parseShortcode(url: string): string | null {
  const m = url
    .trim()
    .match(/instagram\.com\/(?:[A-Za-z0-9._]+\/)?(?:p|reel|reels|tv)\/([A-Za-z0-9_-]+)/i);
  return m ? m[1] : null;
}

/**
 * Modo manual: una línea por comentario.
 * Formatos aceptados: "usuario: comentario", "@usuario comentario",
 * CSV "usuario,comentario" o JSON [{ "username": "...", "text": "..." }]
 */
export function parseManual(input: string): IgComment[] {
  const raw = input.trim();
  if (!raw) return [];
  if (raw.startsWith("[")) {
    try {
      const data = JSON.parse(raw) as Record<string, unknown>[];
      return data
        .map((d, i) => ({
          id: `m${i}`,
          username: cleanUser(String(d.username ?? d.user ?? d.usuario ?? "")),
          text: String(d.text ?? d.comment ?? d.comentario ?? ""),
          timestamp: d.timestamp ? String(d.timestamp) : undefined,
        }))
        .filter((c) => c.username);
    } catch {
      /* sigue como texto */
    }
  }
  const out: IgComment[] = [];
  raw.split(/\r?\n/).forEach((line, i) => {
    const l = line.trim();
    if (!l) return;
    const m =
      l.match(/^@?([A-Za-z0-9._]+)\s*[:,;\t]\s*(.*)$/) || l.match(/^@?([A-Za-z0-9._]+)\s*(.*)$/);
    if (!m) return;
    out.push({
      id: `m${i}`,
      username: cleanUser(m[1]),
      text: m[2].replace(/^"(.*)"$/, "$1"),
      timestamp: String(i).padStart(8, "0"),
    });
  });
  return out;
}
