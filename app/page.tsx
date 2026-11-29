"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AccountMenu, ConnectButton, type PublicAccount } from "@/components/account";
import { ChipsInput, Stepper, Switch } from "@/components/controls";
import { applyRules, cleanUser, drawWinners, parseManual, parseShortcode } from "@/lib/rules";
import { REASON_LABEL, type DrawResult, type IgComment, type PostInfo, type Rules } from "@/lib/types";

const HISTORY_KEY = "sorteos-ig:history";

const DEFAULT_RULES: Rules = {
  alternates: 3,
  uniqueUsers: true,
  dedupeText: true,
  includeReplies: false,
  keywords: [],
  keywordMode: "any",
  excludeWords: [],
  minMentions: 0,
  excludeUsers: [],
};

const fmt = (n: number) => n.toLocaleString("es-AR");
const profileUrl = (u: string) => `https://www.instagram.com/${encodeURIComponent(u)}/`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type SessionInfo = {
  oauth: boolean;
  envToken: boolean;
  redirectUri: string;
  accounts: PublicAccount[];
  active: string | null;
};

async function getJson(url: string, tries = 4): Promise<any> {
  for (let i = 0; ; i++) {
    const res = await fetch(url, { cache: "no-store" });
    const data = await res.json().catch(() => ({}));
    if (res.ok) return data;
    const retryable = res.status === 429 || res.status >= 500;
    if (!retryable || i >= tries - 1) throw new Error(data?.error || `Error ${res.status}`);
    await sleep(1200 * (i + 1));
  }
}

export default function Home() {
  const [sess, setSess] = useState<SessionInfo | null>(null);
  const [notice, setNotice] = useState("");
  const [copiedUri, setCopiedUri] = useState(false);
  const [mode, setMode] = useState<"ig" | "manual">("ig");
  const [url, setUrl] = useState("");
  const [manual, setManual] = useState("");
  const [post, setPost] = useState<PostInfo | null>(null);
  const [comments, setComments] = useState<IgComment[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const cancelRef = useRef(false);

  const [rules, setRules] = useState<Rules>(DEFAULT_RULES);
  const set = <K extends keyof Rules>(k: K, v: Rules[K]) => setRules((r) => ({ ...r, [k]: v }));

  const [rolling, setRolling] = useState<string | null>(null);
  const [result, setResult] = useState<DrawResult | null>(null);
  const [history, setHistory] = useState<DrawResult[]>([]);
  const [copied, setCopied] = useState(false);

  const [listTab, setListTab] = useState<"valid" | "excluded">("valid");
  const [query, setQuery] = useState("");

  useEffect(() => {
    fetch("/api/session", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => setSess(d))
      .catch(() => setSess({ oauth: false, envToken: false, redirectUri: "", accounts: [], active: null }));

    const sp = new URLSearchParams(window.location.search);
    if (sp.get("authError")) setError(sp.get("authError") || "");
    if (sp.get("connected")) setNotice(`Cuenta @${sp.get("connected")} conectada.`);
    if (sp.has("authError") || sp.has("connected")) window.history.replaceState(null, "", "/");
    try {
      setHistory(JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]"));
    } catch {}
  }, []);

  const filtered = useMemo(() => applyRules(comments, rules), [comments, rules]);
  const hasReplies = useMemo(() => comments.some((c) => c.isReply), [comments]);
  const totalWanted = 1 + rules.alternates;

  /* ---------- cuentas ---------- */

  async function sessionAction(action: "switch" | "logout", id: string) {
    const r = await fetch("/api/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, id }),
    });
    const d = await r.json();
    if (r.ok) {
      setSess((s) => (s ? { ...s, accounts: d.accounts, active: d.active } : s));
      setError("");
      setNotice("");
      if (action === "switch") {
        setPost(null);
        setComments([]);
        setResult(null);
      }
    }
  }

  const activeAcc = sess?.accounts.find((a) => a.id === sess.active);
  const canLoadIg = Boolean(activeAcc || sess?.envToken);

  /* ---------- carga ---------- */

  async function loadFromInstagram() {
    setError("");
    const sc = parseShortcode(url);
    if (!sc) {
      setError("Pegá un link válido de una publicación o reel (ej: https://www.instagram.com/p/ABC123/).");
      return;
    }
    cancelRef.current = false;
    setLoading(true);
    setPost(null);
    setComments([]);
    setResult(null);
    try {
      const { post } = await getJson(`/api/media?shortcode=${sc}`);
      setPost(post);
      if (post.username) {
        setRules((r) =>
          r.excludeUsers.includes(cleanUser(post.username))
            ? r
            : { ...r, excludeUsers: [...r.excludeUsers, cleanUser(post.username)] }
        );
      }
      const all: IgComment[] = [];
      let after: string | null = null;
      do {
        if (cancelRef.current) break;
        const qs: string = `mediaId=${post.id}&replies=1${after ? `&after=${encodeURIComponent(after)}` : ""}`;
        const page: { comments: IgComment[]; next: string | null } = await getJson(`/api/comments?${qs}`);
        all.push(...page.comments);
        setComments([...all]);
        after = page.next;
      } while (after);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  function loadManual() {
    setError("");
    const parsed = parseManual(manual);
    if (!parsed.length) {
      setError("No pude leer comentarios. Usá una línea por comentario: usuario: comentario");
      return;
    }
    setPost(null);
    setResult(null);
    setComments(parsed);
  }

  /* ---------- sorteo ---------- */

  function runDraw() {
    const pool = filtered.valid;
    if (!pool.length) return;
    setResult(null);
    const names = pool.map((c) => c.username);
    const iv = setInterval(() => {
      setRolling("@" + names[Math.floor(Math.random() * names.length)]);
    }, 70);

    setTimeout(() => {
      clearInterval(iv);
      const winners = drawWinners(pool, totalWanted);
      const res: DrawResult = {
        id: crypto.randomUUID().slice(0, 8).toUpperCase(),
        date: new Date().toISOString(),
        permalink: post?.permalink || (mode === "ig" ? url : undefined),
        postUser: post?.username,
        validCount: pool.length,
        totalCount: comments.length,
        winners,
      };
      setRolling(null);
      setResult(res);
      const next = [res, ...history].slice(0, 20);
      setHistory(next);
      try {
        localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
      } catch {}
    }, 2200);
  }

  function resultText(r: DrawResult) {
    const lines = [
      `Sorteo #${r.id}`,
      ...(r.permalink ? [`Publicación: ${r.permalink}`] : []),
      `Fecha: ${new Date(r.date).toLocaleString("es-AR")}`,
      `Participaciones válidas: ${fmt(r.validCount)} (de ${fmt(r.totalCount)} comentarios)`,
      "",
      `🏆 Ganador/a: @${r.winners[0]?.username}`,
      ...r.winners.slice(1).map((w, i) => `Suplente ${i + 1}: @${w.username}`),
    ];
    return lines.join("\n");
  }

  async function copyResult() {
    if (!result) return;
    await navigator.clipboard.writeText(resultText(result));
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  }

  function exportCsv() {
    const esc = (s: string) => `"${(s || "").replace(/"/g, '""')}"`;
    const rows = [
      "usuario,comentario,fecha,estado",
      ...filtered.valid.map((c) => [esc(c.username), esc(c.text), esc(c.timestamp || ""), "válido"].join(",")),
      ...filtered.excluded.map(({ comment: c, reason }) =>
        [esc(c.username), esc(c.text), esc(c.timestamp || ""), esc(REASON_LABEL[reason])].join(",")
      ),
    ];
    const blob = new Blob(["﻿" + rows.join("\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `participantes-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  /* ---------- lista ---------- */

  const listItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    const base =
      listTab === "valid"
        ? filtered.valid.map((c) => ({ c, reason: null as string | null }))
        : filtered.excluded.map((e) => ({ c: e.comment, reason: REASON_LABEL[e.reason] }));
    const m = q
      ? base.filter(({ c }) => c.username.toLowerCase().includes(q) || c.text.toLowerCase().includes(q))
      : base;
    return { total: m.length, items: m.slice(0, 400) };
  }, [filtered, listTab, query]);

  const progressPct =
    post?.commentsCount && post.commentsCount > 0
      ? Math.min(100, (comments.length / post.commentsCount) * 100)
      : null;

  const ready = comments.length > 0 && !loading;

  return (
    <main className="wrap">
      <header className="top">
        <div className="brand">
          <div className="brand-mark" aria-hidden>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
              <path d="M12 2l2.9 7.1L22 12l-7.1 2.9L12 22l-2.9-7.1L2 12l7.1-2.9z" />
            </svg>
          </div>
          Sorteos IG
        </div>
        {sess && (
          <AccountMenu
            accounts={sess.accounts}
            active={sess.active}
            canConnect={sess.oauth}
            onSwitch={(id) => sessionAction("switch", id)}
            onLogout={(id) => sessionAction("logout", id)}
          />
        )}
      </header>

      <section className="hero">
        <h1>Sorteá entre los comentarios de tu publicación.</h1>
        <p>Sin límite de comentarios. Filtrá duplicados, exigí una respuesta correcta y elegí ganador + hasta 5 suplentes en orden.</p>
      </section>

      {/* 1 · Publicación */}
      <section className="card">
        <div className="card-head">
          <div className="card-title">
            <span className="step">01</span> Publicación
          </div>
          <div className="seg" role="tablist">
            <button className={mode === "ig" ? "on" : ""} onClick={() => setMode("ig")}>
              Desde Instagram
            </button>
            <button className={mode === "manual" ? "on" : ""} onClick={() => setMode("manual")}>
              Pegar comentarios
            </button>
          </div>
        </div>

        {mode === "ig" && sess && !canLoadIg ? (
          sess.oauth ? (
            <div className="connect">
              <h3>Conectá tu cuenta de Instagram</h3>
              <p>Iniciás sesión en la pantalla oficial de Meta (con Instagram o Facebook) y elegís la cuenta. Tiene que ser profesional (Empresa o Creador).</p>
              <ConnectButton />
            </div>
          ) : (
            <div className="setup">
              <div className="rule-label">Falta configurar el login con Instagram</div>
              <ol>
                <li>
                  En Vercel → Settings → Environment Variables cargá <code>META_APP_ID</code>, <code>META_APP_SECRET</code> y <code>META_CONFIG_ID</code> y hacé Redeploy (ver README).
                </li>
                <li>En tu app de Meta → API setup with Unified login → “URL de redirección”, registrá esta URL:</li>
              </ol>
              <div className="copy-row">
                <code>{sess.redirectUri}</code>
                <button
                  className="btn btn-sm"
                  onClick={async () => {
                    await navigator.clipboard.writeText(sess.redirectUri);
                    setCopiedUri(true);
                    setTimeout(() => setCopiedUri(false), 1500);
                  }}
                >
                  {copiedUri ? "¡Copiada!" : "Copiar"}
                </button>
              </div>
              <p className="hint">Mientras tanto podés usar “Pegar comentarios”.</p>
            </div>
          )
        ) : mode === "ig" ? (
          <>
            <form
              className="row"
              onSubmit={(e) => {
                e.preventDefault();
                if (!loading) loadFromInstagram();
              }}
            >
              <input
                className="input"
                placeholder="https://www.instagram.com/p/…"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                inputMode="url"
              />
              {loading ? (
                <button type="button" className="btn" onClick={() => (cancelRef.current = true)}>
                  Detener
                </button>
              ) : (
                <button type="submit" className="btn btn-primary" disabled={!url.trim()}>
                  Cargar comentarios
                </button>
              )}
            </form>
            <p className="hint">
              {activeAcc
                ? `Publicaciones y reels de @${activeAcc.username}. Para otra cuenta, cambiala arriba a la derecha.`
                : "Funciona con publicaciones y reels de la cuenta conectada."}
            </p>
          </>
        ) : (
          <>
            <textarea
              className="textarea"
              placeholder={"usuario1: me encanta!\n@usuario2 la respuesta es B @amiga\nusuario3, quiero ganar"}
              value={manual}
              onChange={(e) => setManual(e.target.value)}
            />
            <div className="row" style={{ marginTop: 10, justifyContent: "space-between", alignItems: "center" }}>
              <span className="hint" style={{ margin: 0 }}>
                Una línea por comentario: <code>usuario: comentario</code>. También acepta CSV o JSON.
              </span>
              <button className="btn btn-primary" onClick={loadManual} disabled={!manual.trim()}>
                Usar estos comentarios
              </button>
            </div>
          </>
        )}

        {notice && !error && <div className="success">{notice}</div>}
        {error && <div className="error">{error}</div>}

        {post && (
          <div className="post">
            {post.thumbnail ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img className="post-thumb" src={post.thumbnail} alt="" />
            ) : (
              <div className="post-thumb" />
            )}
            <div className="post-meta">
              <div className="post-user">@{post.username}</div>
              <div className="post-cap">{post.caption || "Sin descripción"}</div>
            </div>
            <span className="pill">
              {fmt(comments.length)}
              {post.commentsCount ? ` / ${fmt(post.commentsCount)}` : ""}
            </span>
          </div>
        )}
        {!post && mode === "manual" && comments.length > 0 && (
          <p className="hint">{fmt(comments.length)} comentarios cargados.</p>
        )}

        {loading && (
          <div className={`progress ${progressPct === null ? "indeterminate" : ""}`}>
            <div style={{ width: `${progressPct ?? 30}%` }} />
          </div>
        )}
      </section>

      {/* 2 · Reglas */}
      <section className="card">
        <div className="card-head">
          <div className="card-title">
            <span className="step">02</span> Reglas
          </div>
          <button className="btn btn-ghost small" onClick={() => setRules({ ...DEFAULT_RULES, excludeUsers: rules.excludeUsers })}>
            Restablecer
          </button>
        </div>

        <div className="rules">
          <div className="rule">
            <div>
              <div className="rule-label">Suplentes</div>
              <div className="rule-desc">Siempre hay 1 ganador. Los suplentes salen en orden.</div>
            </div>
            <Stepper value={rules.alternates} min={0} max={5} onChange={(v) => set("alternates", v)} />
          </div>

          <div className="rule">
            <div>
              <div className="rule-label">Filtrar usuarios duplicados</div>
              <div className="rule-desc">Cada usuario participa una sola vez, aunque comente muchas veces.</div>
            </div>
            <Switch label="Filtrar usuarios duplicados" on={rules.uniqueUsers} onChange={(v) => set("uniqueUsers", v)} />
          </div>

          {!rules.uniqueUsers && (
            <div className="rule">
              <div>
                <div className="rule-label">Ignorar comentarios repetidos</div>
                <div className="rule-desc">Si alguien copia y pega el mismo comentario, cuenta una vez.</div>
              </div>
              <Switch label="Ignorar comentarios repetidos" on={rules.dedupeText} onChange={(v) => set("dedupeText", v)} />
            </div>
          )}

          <div className="rule">
            <div>
              <div className="rule-label">Incluir respuestas</div>
              <div className="rule-desc">
                Contar también las respuestas dentro de otros comentarios{hasReplies ? "" : " (si las hay)"}.
              </div>
            </div>
            <Switch label="Incluir respuestas" on={rules.includeReplies} onChange={(v) => set("includeReplies", v)} />
          </div>

          <div className="rule stack">
            <div className="rule-top">
              <div>
                <div className="rule-label">Respuesta correcta / palabras obligatorias</div>
                <div className="rule-desc">Ignora mayúsculas y acentos. Enter para agregar.</div>
              </div>
              <div className="seg">
                <button className={rules.keywordMode === "any" ? "on" : ""} onClick={() => set("keywordMode", "any")}>
                  Alguna
                </button>
                <button className={rules.keywordMode === "all" ? "on" : ""} onClick={() => set("keywordMode", "all")}>
                  Todas
                </button>
              </div>
            </div>
            <ChipsInput values={rules.keywords} onChange={(v) => set("keywords", v)} placeholder="Ej: Messi, opción B…" />
          </div>

          <div className="rule stack">
            <div>
              <div className="rule-label">Palabras excluidas</div>
              <div className="rule-desc">Descarta comentarios que las contengan (ej. respuestas incorrectas).</div>
            </div>
            <ChipsInput values={rules.excludeWords} onChange={(v) => set("excludeWords", v)} placeholder="Ej: opción A…" />
          </div>

          <div className="rule">
            <div>
              <div className="rule-label">Menciones mínimas</div>
              <div className="rule-desc">Cantidad de @amigos distintos que debe etiquetar.</div>
            </div>
            <Stepper value={rules.minMentions} min={0} max={10} onChange={(v) => set("minMentions", v)} />
          </div>

          <div className="rule stack">
            <div>
              <div className="rule-label">Excluir cuentas</div>
              <div className="rule-desc">La cuenta dueña del post se agrega sola. Sumá empleados, la marca, etc.</div>
            </div>
            <ChipsInput
              values={rules.excludeUsers}
              onChange={(v) => set("excludeUsers", v)}
              placeholder="usuario"
              prefix="@"
              normalize={cleanUser}
            />
          </div>
        </div>
      </section>

      {/* 3 · Sorteo */}
      {comments.length > 0 && (
        <>
          <div className="summary">
            <div className="stat">
              <b>{fmt(comments.length)}</b>
              <span>comentarios</span>
            </div>
            <div className="stat accent">
              <b>{fmt(filtered.valid.length)}</b>
              <span>participaciones válidas</span>
            </div>
            <div className="stat">
              <b>{fmt(filtered.uniqueUsers)}</b>
              <span>usuarios únicos</span>
            </div>
          </div>

          {!rolling && !result && (
            <>
              <button className="btn btn-primary btn-xl" disabled={!ready || !filtered.valid.length} onClick={runDraw}>
                {loading ? "Cargando comentarios…" : `Sortear ganador${rules.alternates ? ` + ${rules.alternates} suplente${rules.alternates > 1 ? "s" : ""}` : ""}`}
              </button>
              {ready && filtered.uniqueUsers < totalWanted && filtered.valid.length > 0 && (
                <p className="hint center">
                  Hay {filtered.uniqueUsers} usuario(s) válido(s): se van a sortear menos suplentes de los pedidos.
                </p>
              )}
              {ready && !filtered.valid.length && (
                <p className="hint center">Ningún comentario cumple las reglas. Revisá los filtros.</p>
              )}
            </>
          )}

          {rolling && (
            <section className="card roller">
              <div className="roller-name">{rolling}</div>
              <div className="roller-sub">Sorteando entre {fmt(filtered.valid.length)} participaciones…</div>
            </section>
          )}

          {result && result.winners.length > 0 && (
            <section className="card">
              <div className="winner">
                <div className="winner-label">Ganador/a</div>
                <a className="winner-name" href={profileUrl(result.winners[0].username)} target="_blank" rel="noreferrer">
                  @{result.winners[0].username}
                </a>
                <p className="winner-comment">“{result.winners[0].text}”</p>
              </div>

              {result.winners.length > 1 && (
                <ol className="alts">
                  {result.winners.slice(1).map((w, i) => (
                    <li key={w.id} style={{ animationDelay: `${0.12 * (i + 1)}s` }}>
                      <span className="alt-n">S{i + 1}</span>
                      <div className="alt-body">
                        <a className="alt-user" href={profileUrl(w.username)} target="_blank" rel="noreferrer">
                          @{w.username}
                        </a>
                        <div className="alt-text">{w.text}</div>
                      </div>
                    </li>
                  ))}
                </ol>
              )}

              <div className="foot-actions">
                <button className="btn" onClick={copyResult}>
                  {copied ? "¡Copiado!" : "Copiar resultado"}
                </button>
                <button className="btn" onClick={runDraw}>
                  Volver a sortear
                </button>
              </div>
              <p className="hint center small">
                Sorteo #{result.id} · {new Date(result.date).toLocaleString("es-AR")} · {fmt(result.validCount)} participaciones
              </p>
            </section>
          )}

          {/* Participantes */}
          <section className="card" style={{ marginTop: 16 }}>
            <details className="collapse">
              <summary>Ver participantes</summary>
              <div className="row" style={{ alignItems: "center" }}>
                <div className="seg">
                  <button className={listTab === "valid" ? "on" : ""} onClick={() => setListTab("valid")}>
                    Válidos ({fmt(filtered.valid.length)})
                  </button>
                  <button className={listTab === "excluded" ? "on" : ""} onClick={() => setListTab("excluded")}>
                    Excluidos ({fmt(filtered.excluded.length)})
                  </button>
                </div>
                <input className="input" placeholder="Buscar usuario o texto…" value={query} onChange={(e) => setQuery(e.target.value)} style={{ padding: "8px 12px" }} />
                <button className="btn" onClick={exportCsv}>
                  CSV
                </button>
              </div>
              <div className="list">
                {listItems.items.map(({ c, reason }) => (
                  <div key={c.id} className={`list-item ${c.isReply ? "reply" : ""}`}>
                    <div style={{ minWidth: 0 }}>
                      <span className="u">@{c.username}</span> <span className="t">{c.text}</span>
                    </div>
                    {reason && <span className="r">{reason}</span>}
                  </div>
                ))}
                {!listItems.items.length && <div className="list-item muted">Sin resultados.</div>}
              </div>
              {listItems.total > listItems.items.length && (
                <p className="hint">Mostrando 400 de {fmt(listItems.total)}. Usá el buscador o exportá el CSV.</p>
              )}
            </details>
          </section>
        </>
      )}

      {/* Historial */}
      {history.length > 0 && (
        <section className="card">
          <details className="collapse">
            <summary>Sorteos anteriores</summary>
            {history.map((h) => (
              <div className="history-item" key={h.id + h.date}>
                <div style={{ minWidth: 0 }}>
                  <div>
                    <b>@{h.winners[0]?.username}</b>
                    {h.winners.length > 1 && (
                      <span className="muted"> · suplentes: {h.winners.slice(1).map((w) => "@" + w.username).join(", ")}</span>
                    )}
                  </div>
                  <div className="muted small">
                    #{h.id} · {new Date(h.date).toLocaleString("es-AR")}
                    {h.permalink && (
                      <>
                        {" · "}
                        <a href={h.permalink} target="_blank" rel="noreferrer">
                          ver post
                        </a>
                      </>
                    )}
                  </div>
                </div>
              </div>
            ))}
            <button
              className="btn btn-ghost small"
              style={{ marginTop: 8 }}
              onClick={() => {
                setHistory([]);
                localStorage.removeItem(HISTORY_KEY);
              }}
            >
              Borrar historial
            </button>
          </details>
        </section>
      )}
    </main>
  );
}
