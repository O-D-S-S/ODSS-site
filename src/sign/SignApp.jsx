import { useEffect, useRef, useState } from "react";
import { Alert, Brand, Button, NetworkPill, Spinner } from "../ui/ui.jsx";
import { getWallets } from "./wallets.js";
import {
  ODSS, NET, SESSION_RE, relay, waitForRequest, describePay, describeVault,
  checkWallet, checkSigned, submitClassic,
} from "./logic.js";

const sessionId = new URLSearchParams(location.hash.slice(1)).get("s");
const short = (a) => ODSS.shortAddress(a);
const time = (d) => d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

export default function SignApp() {
  // view.kind: loading | fatal | handled | connect | pay | vault
  const [view, setView] = useState({ kind: "loading" });
  const [status, setStatusState] = useState(null); // { text, kind, link? }
  const [busyId, setBusyId] = useState(null); // wallet being used
  const [locked, setLocked] = useState(false); // a transaction was sent: no more signing
  const [done, setDone] = useState(null); // { text, kind, link? } after reporting to the sidebar
  const started = useRef(false);

  const setStatus = (text, kind = "info", link) => setStatusState(text ? { text, kind, link } : null);

  // Ask before leaving while a wallet action is running.
  useEffect(() => {
    const onLeave = (e) => { if (!done && busyId) { e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("beforeunload", onLeave);
    return () => window.removeEventListener("beforeunload", onLeave);
  }, [done, busyId]);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (!sessionId || !SESSION_RE.test(sessionId)) {
      setView({ kind: "fatal", message: "Open this page from the ODSS sidebar in Google Sheets." });
      return;
    }
    Promise.all([waitForRequest(sessionId), relay(sessionId, "result")])
      .then(([req, existing]) => {
        if (existing) { setView({ kind: "handled" }); return; }
        if (req.network && req.network !== NET.name) throw new Error("This request is for " + req.network + ", but this page signs on " + NET.name + ".");
        if (req.kind === "connect") { setView({ kind: "connect", req }); return; }
        if (req.kind === "pay" || req.kind === "vault") {
          let d;
          try { d = req.kind === "pay" ? describePay(req) : describeVault(req); } catch (e) {
            setView({ kind: req.kind, req, blocked: "This request cannot be shown safely: " + e.message });
            return;
          }
          const expired = d.expiresAt && d.expiresAt.getTime() < Date.now();
          setView({
            kind: req.kind, req, d,
            blocked: expired ? (req.kind === "pay" ? "This transaction has expired. Click Pay again in the sidebar." : "This request has expired. Start again from the sidebar.") : null,
          });
          if (!expired && d.warnings && d.warnings.length) setStatus("Warning: " + d.warnings.join(" "), "warn");
          return;
        }
        throw new Error("Unknown request.");
      })
      .catch((err) => setView({ kind: "fatal", message: err.message }));
  }, []);

  async function finish(result, text, kind = "ok", link) {
    try {
      await relay(sessionId, "result", result);
    } catch (err) {
      setStatus("Could not report back to the sidebar: " + err.message, "error");
      return;
    }
    setDone({ text, kind, link });
    setStatus(null);
    setBusyId(null);
    setTimeout(() => window.close(), 1500);
  }

  function cancel() {
    finish({ ok: false, cancelled: true, error: "Cancelled in the signing window." }, "Cancelled.", "warn");
  }

  // ---------- connect ----------

  async function onConnect(wallet) {
    setBusyId(wallet.id);
    setStatus("Pick your wallet and approve the connection…", "loading");
    let r;
    try { r = await wallet.connect(); } catch (err) { setBusyId(null); setStatus(err.message, "error"); return; }
    const problem = checkWallet(r, null);
    if (problem) { setBusyId(null); setStatus(problem, "error"); return; }
    const note = r.networkPassphrase ? "" : " (" + r.walletName + " doesn't report its network; make sure it is on Testnet)";
    await finish({ ok: true, kind: "connect", address: r.address, wallet: r.walletId }, "Connected " + r.walletName + " " + short(r.address) + "." + note);
  }

  // ---------- pay from wallet (one classic transaction) ----------

  async function onPay(wallet) {
    const { req, d } = view;
    const info = d.info;
    setBusyId(wallet.id);
    setStatus("Connecting your wallet…", "loading");
    let signed;
    try {
      const r = await wallet.connect(req.wallet);
      const problem = checkWallet(r, info.source, "the payroll wallet");
      if (problem) throw new Error(problem);
      setStatus("Approve the transaction in " + r.walletName + "…", "loading");
      signed = await wallet.sign(req.xdr, { networkPassphrase: NET.passphrase, address: info.source });
    } catch (err) {
      setBusyId(null); setStatus(err.message, "error"); return;
    }
    // From here on the tx may be on chain; never let the person sign twice.
    setLocked(true);
    try {
      const hash = await submitClassic(signed, info, (t) => setStatus(t, "loading"));
      await finish({ ok: true, kind: "pay", hash }, "Paid " + info.payments.length + " people.", "ok", NET.explorerTx + hash);
    } catch (err) {
      await finish({ ok: false, kind: "pay", hash: info.hash, error: err.message }, "Payment failed: " + err.message, "error");
    }
  }

  // ---------- vault: create, deposit, or pay in batches of up to 50 ----------

  async function onVault(wallet) {
    const { req, d } = view;
    const { items, first, source } = d;
    const results = [];
    let sent = false;
    setBusyId(wallet.id);
    setStatus("Connecting your wallet…", "loading");
    try {
      const r = await wallet.connect(req.wallet);
      const problem = checkWallet(r, source, "the vault owner");
      if (problem) throw new Error(problem);
      // Sign and send each transaction in order; stop at the first problem.
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        setStatus("Approve " + (items.length > 1 ? "batch " + (i + 1) + " of " + items.length : "the transaction") + " in " + r.walletName + "…", "loading");
        const signed = await wallet.sign(it.xdr, { networkPassphrase: NET.passphrase, address: source });
        checkSigned(signed, it.hash, source);
        // Once one batch is sent, there is no going back.
        sent = true;
        setLocked(true);
        setStatus("Sending " + (items.length > 1 ? "batch " + (i + 1) : "it") + " to Stellar " + NET.name + "…", "loading");
        const hash = await ODSS.vault.submitSoroban(signed);
        results.push({ ok: true, hash });
      }
    } catch (err) {
      if (!results.length && !sent) { setBusyId(null); setStatus(err.message, "error"); return; }
      // Some batches went through: report exactly which, so the sidebar marks only those rows.
      results.push({ ok: false, hash: items[results.length].hash, error: err.message });
      await finish({ ok: false, kind: "vault", action: first.kind, results, error: err.message },
        (results.length > 1 ? (results.length - 1) + " of " + items.length + " batches were paid. " : "") + "Stopped: " + err.message, "error");
      return;
    }
    const text = first.kind === "create-vault" ? "Vault created."
      : first.kind === "vault-deposit" ? "Deposited " + first.amount + " USDC."
      : "Paid " + d.rowCount + " people from your vault.";
    const lastHash = results.length ? results[results.length - 1].hash : null;
    await finish({ ok: true, kind: "vault", action: first.kind, results }, text, "ok", lastHash ? NET.explorerTx + lastHash : null);
  }

  // ---------- render ----------

  const picker = (onPick, preferred) => (
    <WalletPicker onPick={onPick} preferred={preferred} busyId={busyId} onCancel={cancel} />
  );

  let body;
  if (done) {
    body = <DoneState {...done} />;
  } else if (view.kind === "loading") {
    body = <Centered><Spinner label="Loading" /><span className="muted">Loading the request from your sheet…</span></Centered>;
  } else if (view.kind === "fatal") {
    body = <><Heading title="This link can't be used" /><Alert kind="error">{view.message}</Alert></>;
  } else if (view.kind === "handled") {
    body = <><Heading title="Already done" /><Alert kind="ok">This request was already handled. You can close this window.</Alert></>;
  } else if (view.kind === "connect") {
    body = (
      <>
        <Heading eyebrow="Connect" title="Connect a wallet to ODSS" lead="Pick your wallet. ODSS only reads your public address and balance; nothing is signed here." />
        {picker(onConnect)}
      </>
    );
  } else if (view.kind === "pay") {
    const d = view.d;
    body = (
      <>
        <Heading eyebrow="Pay from wallet" title="Approve payroll" lead="Check the payments below, then approve them in your wallet. They are sent together as one Stellar transaction: all succeed or none do." />
        {d && <>
          <Summary batches={[{ rows: d.rows }]} total={d.total} count={d.rows.length} />
          <Facts items={[["From", <span className="mono" title={d.source}>{short(d.source)}</span>], ["Max fee", d.feeXlm + " XLM"], d.expiresAt && ["Expires", time(d.expiresAt)]]} />
        </>}
        {view.blocked ? <Alert kind="error">{view.blocked}</Alert> : !locked && picker(onPay, view.req.wallet)}
      </>
    );
  } else if (view.kind === "vault") {
    const d = view.d;
    const k = d && d.kind;
    const heading = !d ? { eyebrow: "Vault", title: "Vault request" }
      : k === "create-vault" ? { eyebrow: "Vault", title: "Create your payroll vault", lead: "This deploys your own ODSS vault on Stellar " + NET.name + ", owned by your wallet. Only you can pay, withdraw or upgrade it. You fund it with USDC in the next step." }
      : k === "vault-deposit" ? { eyebrow: "Vault", title: "Deposit into your vault", lead: "Move " + d.first.amount + " USDC from your wallet into your ODSS vault." }
      : { eyebrow: "Pay from vault", title: "Approve payroll from your vault", lead: d.items.length === 1
          ? "Check the payments below, then approve them in your wallet. Your vault pays them in one call: all succeed or none do."
          : "Check the payments below. Your vault pays them in " + d.items.length + " batches of up to " + ODSS.vault.CONFIG.maxPaymentsPerCall + "; you approve each batch in your wallet, and each batch succeeds or fails as a whole." };
    body = (
      <>
        <Heading {...heading} />
        {d && k === "vault-deposit" && <div className="amount-hero"><span className="amount-value">{d.first.amount}</span><span className="amount-unit">USDC</span></div>}
        {d && k === "vault-pay" && <Summary batches={d.batches} total={d.total} count={d.rowCount} showBatches={d.items.length > 1} />}
        {d && <Facts items={[
          ["Vault", <span className="mono" title={d.vaultId}>{short(d.vaultId)}</span>],
          ["Wallet", <span className="mono" title={d.source}>{short(d.source)}</span>],
          ["Max fee", d.feeXlm + " XLM"],
          d.expiresAt && ["Expires", time(d.expiresAt)],
        ]} />}
        {view.blocked ? <Alert kind="error">{view.blocked}</Alert> : !locked && picker(onVault, view.req.wallet)}
      </>
    );
  }

  return (
    <div className="sign-page">
      <header className="sign-top">
        <Brand />
        <NetworkPill name={NET.name === "testnet" ? "Testnet" : NET.name} />
      </header>
      <main className="card sign-card">
        {body}
        {status && !done && <div className="status-slot"><Alert kind={status.kind}>{status.text}{status.link && <a href={status.link} target="_blank" rel="noopener">View transaction</a>}</Alert></div>}
      </main>
      <p className="sign-foot hint">ODSS never sees your keys. Your wallet shows the exact transaction before you approve it.</p>
    </div>
  );
}

function Heading({ eyebrow, title, lead }) {
  return (
    <div className="heading">
      {eyebrow && <p className="eyebrow">{eyebrow}</p>}
      <h1>{title}</h1>
      {lead && <p className="lead">{lead}</p>}
    </div>
  );
}

function Centered({ children }) {
  return <div className="centered">{children}</div>;
}

function Facts({ items }) {
  return (
    <dl className="facts">
      {items.filter(Boolean).map(([k, v]) => (
        <div key={k}><dt>{k}</dt><dd>{v}</dd></div>
      ))}
    </dl>
  );
}

function Summary({ batches, total, count, showBatches }) {
  return (
    <div className="summary-wrap">
      <table className="summary">
        <thead><tr><th className="col-n">#</th><th>Name</th><th>Wallet</th><th className="num">Amount</th></tr></thead>
        <tbody>
          {batches.map((b, bi) => [
            showBatches && <tr key={"b" + bi} className="batch"><td colSpan={4}>{b.label}</td></tr>,
            ...b.rows.map((r) => (
              <tr key={r.n}>
                <td className="col-n">{r.n}</td>
                <td>{r.name || <span className="hint">No name</span>}</td>
                <td className="mono" title={r.destination}>{short(r.destination)}</td>
                <td className="num">{r.amount}</td>
              </tr>
            )),
          ])}
        </tbody>
        <tfoot><tr><td colSpan={3}>Total · {count} payment{count === 1 ? "" : "s"}</td><td className="num">{total}</td></tr></tfoot>
      </table>
    </div>
  );
}

function WalletPicker({ onPick, preferred, busyId, onCancel }) {
  const [avail, setAvail] = useState({});
  const wallets = getWallets();
  useEffect(() => {
    wallets.forEach((w) => w.available().then((ok) => setAvail((a) => ({ ...a, [w.id]: ok }))));
  }, []);
  const anyBusy = !!busyId;
  return (
    <div className="picker">
      <p className="picker-label">Approve with</p>
      <ul className="wallets">
        {wallets.map((w) => {
          const ok = avail[w.id];
          const checking = ok === undefined && !w.comingSoon;
          const note = w.comingSoon ? "Coming soon"
            : checking ? "Loading wallets…"
            : !ok ? "Could not load; reload this page"
            : preferred && w.id === "kit" ? "Uses " + preferred + " (the wallet you connected) first"
            : w.note || "";
          const disabled = w.comingSoon || !ok || anyBusy;
          return (
            <li key={w.id}>
              <button type="button" className={"wallet-option" + (busyId === w.id ? " is-busy" : "")} disabled={disabled} onClick={() => onPick(w)} aria-busy={busyId === w.id || undefined}>
                <span className="wallet-icon" aria-hidden="true">{w.id === "beacon" ? "B" : <WalletGlyph />}</span>
                <span className="wallet-text">
                  <span className="wallet-label">{w.label}</span>
                  <span className="wallet-note">{note}</span>
                </span>
                {w.comingSoon ? <span className="soon">Soon</span>
                  : busyId === w.id || checking ? <Spinner />
                  : <svg className="chev" viewBox="0 0 20 20" aria-hidden="true"><path d="M8 5l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>}
              </button>
            </li>
          );
        })}
      </ul>
      <Button variant="ghost" onClick={onCancel} disabled={anyBusy}>Cancel</Button>
    </div>
  );
}

function WalletGlyph() {
  return (
    <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
      <path d="M3 6.5A2.5 2.5 0 0 1 5.5 4H15v3" /><path d="M3 6.5v8A2.5 2.5 0 0 0 5.5 17H17V7H5.5A2.5 2.5 0 0 1 3 6.5Z" /><circle cx="13.5" cy="12" r="1" fill="currentColor" />
    </svg>
  );
}

function DoneState({ text, kind, link }) {
  return (
    <div className={"done done-" + kind}>
      <span className="done-icon" aria-hidden="true">
        {kind === "ok"
          ? <svg viewBox="0 0 24 24"><path d="M6 12.5l4 4 8-9" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
          : <svg viewBox="0 0 24 24"><path d="M12 7v6M12 17h.01" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /></svg>}
      </span>
      <h1>{text}</h1>
      {link && <a href={link} target="_blank" rel="noopener">View on stellar.expert</a>}
      <p className="hint">You can close this window; the sidebar has the result.</p>
    </div>
  );
}
