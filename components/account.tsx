"use client";

import { useEffect, useRef, useState } from "react";

export type PublicAccount = { id: string; username: string; pic?: string; exp: number };

export function IgIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

function Avatar({ acc, size = 26 }: { acc: PublicAccount; size?: number }) {
  return acc.pic ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img className="avatar" src={acc.pic} alt="" width={size} height={size} />
  ) : (
    <span className="avatar avatar-fallback" style={{ width: size, height: size }}>
      {acc.username.slice(0, 1).toUpperCase()}
    </span>
  );
}

export function ConnectButton({ add = false, className = "btn btn-ig" }: { add?: boolean; className?: string }) {
  return (
    <a className={className} href={`/api/auth/login${add ? "?add=1" : ""}`}>
      <IgIcon /> {add ? "Agregar otra cuenta" : "Conectar con Instagram"}
    </a>
  );
}

export function AccountMenu({
  accounts,
  active,
  canConnect,
  onSwitch,
  onLogout,
}: {
  accounts: PublicAccount[];
  active: string | null;
  canConnect: boolean;
  onSwitch: (id: string) => void;
  onLogout: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const current = accounts.find((a) => a.id === active);

  if (!current) {
    return canConnect ? <ConnectButton className="btn btn-ig btn-sm" /> : null;
  }

  return (
    <div className="acc" ref={ref}>
      <button className="acc-btn" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <Avatar acc={current} />
        <span>@{current.username}</span>
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>
      {open && (
        <div className="acc-menu">
          <div className="acc-title">Cuentas conectadas</div>
          {accounts.map((a) => (
            <div key={a.id} className={`acc-item ${a.id === active ? "on" : ""}`}>
              <button
                className="acc-pick"
                onClick={() => {
                  onSwitch(a.id);
                  setOpen(false);
                }}
              >
                <Avatar acc={a} size={22} />
                <span>@{a.username}</span>
                {a.id === active && <span className="acc-check">✓</span>}
              </button>
              <button className="acc-out" title="Desconectar" onClick={() => onLogout(a.id)}>
                Salir
              </button>
            </div>
          ))}
          {canConnect && accounts.length < 5 && (
            <div className="acc-foot">
              <ConnectButton add className="btn btn-ghost btn-block" />
              <p className="acc-tip">
                Para sumar otra cuenta, cerrá sesión de la cuenta actual en instagram.com si Instagram te reconecta a la misma.
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
