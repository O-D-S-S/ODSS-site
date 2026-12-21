// Small shared UI pieces for the ODSS pages.

export function Brand() {
  return (
    <a className="brand" href="/" aria-label="ODSS home">
      <img src="/icon-128.png" alt="" width="28" height="28" />
      ODSS
    </a>
  );
}

export function NetworkPill({ name = "Testnet" }) {
  return <span className="pill"><span className="dot" aria-hidden="true" />Stellar {name}</span>;
}

export function Spinner({ label }) {
  return <span className="spinner" role={label ? "status" : undefined} aria-label={label} />;
}

export function Button({ variant = "primary", loading = false, block = false, className = "", children, disabled, ...rest }) {
  const cls = ["btn", `btn-${variant}`, block ? "btn-block" : "", className].filter(Boolean).join(" ");
  return (
    <button type="button" className={cls} disabled={disabled || loading} aria-busy={loading || undefined} {...rest}>
      {loading && <Spinner />}
      {children}
    </button>
  );
}

const ICONS = {
  ok: <path d="M7.5 10.5 9.3 12.3 12.8 8.3M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z" />,
  error: <path d="M10 6.5v4M10 13.5h.01M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z" />,
  warn: <path d="M10 7.5v3.5M10 14h.01M8.6 3.3 2.2 14.5A1.6 1.6 0 0 0 3.6 17h12.8a1.6 1.6 0 0 0 1.4-2.5L11.4 3.3a1.6 1.6 0 0 0-2.8 0Z" />,
  info: <path d="M10 13.5V9.5M10 6.5h.01M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z" />,
};

/** kind: info | ok | warn | error | loading */
export function Alert({ kind = "info", children }) {
  const k = kind === "loading" ? "info" : kind;
  return (
    <div className={`alert alert-${k}`} role={k === "error" ? "alert" : "status"} aria-live="polite">
      {kind === "loading"
        ? <span className="icon" style={{ display: "grid", placeItems: "center", color: "var(--info)" }}><Spinner /></span>
        : <svg className="icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICONS[k]}</svg>}
      <div>{children}</div>
    </div>
  );
}
