import { Brand, FooterLinks, NetworkPill } from "../ui/ui.tsx";
import UsdcLogo from "../ui/UsdcLogo.tsx";

const STEPS = [
  ["Highlight the rows", "Name, wallet address and amount. ODSS reads only the rows you select."],
  ["Review", "Every address, amount and your balance is checked before anything is sent."],
  ["Approve once", "Sign in the Stellar wallet on your phone. Each paid row gets a link to its transaction."],
];

const FEATURES = [
  ["One transaction", "Up to 100 people paid from your wallet at once. All payments land, or none do."],
  ["Your own payroll vault", "Fund it once, then pay up to 200 rows, 50 per approval. Only your wallet controls it."],
  ["Non-custodial", "ODSS never sees your keys or holds your funds. You approve every payment."],
];

const ROWS: [name: string, address: string, amount: string, selected: boolean][] = [
  ["Ada Lovelace", "GAHY…ARVU", "1,200.00", true],
  ["Grace Hopper", "GAQ6…BGH2", "1,450.00", true],
  ["Alan Turing", "GBX3…7QKD", "980.00", true],
  ["Katherine Johnson", "GDL2…M4PA", "1,100.00", false],
  ["Hedy Lamarr", "GCQ8…ZT3N", "1,050.00", false],
  ["Margaret Hamilton", "GBW5…K2XE", "1,320.00", false],
  ["Dorothy Vaughan", "GA7R…P9LC", "990.00", false],
];

function ProductShot() {
  return (
    <div className="shot" aria-label="ODSS sidebar next to a payroll sheet" role="img">
      <div className="shot-bar"><span /><span /><span /><em>Payroll · Google Sheets</em></div>
      <div className="shot-body">
        <table className="shot-sheet">
          <thead><tr><th>Name</th><th>Wallet address</th><th className="num">Amount</th></tr></thead>
          <tbody>
            {ROWS.map(([n, a, v, sel]) => (
              <tr key={n} className={sel ? "sel" : ""}><td>{n}</td><td className="mono">{a}</td><td className="num">{v}</td></tr>
            ))}
          </tbody>
        </table>
        <aside className="shot-side">
          <div className="shot-name">ODSS</div>
          <div className="shot-card">
            <span>Wallet</span>
            <span className="mono">GASB…B5AW</span>
            <strong><UsdcLogo size={18} /> 12,480.00</strong>
          </div>
          <div className="shot-label">Pay</div>
          <div className="shot-seg"><span>Vault</span><span className="on">Wallet</span></div>
          <div className="shot-btn">Pay 3,630 USDC</div>
          <div className="shot-foot">Stellar Testnet</div>
        </aside>
      </div>
    </div>
  );
}

export default function Home() {
  return (
    <div className="home">
      <header className="topbar">
        <div className="wrap topbar-inner">
          <Brand />
          <nav className="topnav" aria-label="Main">
            <a href="#how">How it works</a>
            <a href="#features">Features</a>
            <a href="/install">Install</a>
            <a href="/support">Support</a>
          </nav>
        </div>
      </header>

      <main>
        <section className="wrap hero">
          <div className="hero-copy">
            <NetworkPill />
            <h1>Payroll in USDC, straight from Google Sheets.</h1>
            <p className="lead">Highlight the rows, review, and pay everyone in one Stellar transaction.</p>
            <div className="hero-cta">
              <a className="btn btn-primary" href="#how">See how it works</a>
              <a className="btn btn-secondary" href="/support">Get started</a>
            </div>
          </div>
          <ProductShot />
        </section>

        <section className="wrap section demo" id="demo" aria-labelledby="demo-title">
          <div className="demo-head">
            <div>
              <p className="eyebrow">Watch the workflow</p>
              <h2 id="demo-title">From highlighted rows to a confirmed payment.</h2>
              <p className="muted demo-copy">
                See how ODSS opens beside your sheet, checks the selected rows, and leaves the final signing decision in your wallet.
              </p>
            </div>
            <div className="demo-links">
              <a className="btn btn-secondary" href="/install">Post-install tips</a>
              <a className="btn btn-ghost" href="/support">Contact support</a>
            </div>
          </div>
          <div className="demo-video">
            <video controls preload="metadata" playsInline aria-label="ODSS Google Sheets payroll workflow demonstration">
              <source src="/media/odss-demo.mp4" type="video/mp4" />
              Your browser does not support the video element.
            </video>
          </div>
        </section>

        <section className="wrap section" id="how" aria-labelledby="how-title">
          <h2 id="how-title">How it works</h2>
          <ol className="steps">
            {STEPS.map(([t, b], i) => (
              <li key={t}>
                <span className="step-n">{i + 1}</span>
                <h3>{t}</h3>
                <p className="muted">{b}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="wrap section" id="features" aria-labelledby="features-title">
          <h2 id="features-title">Built for payroll</h2>
          <div className="features">
            {FEATURES.map(([t, b]) => (
              <article key={t} className="feature">
                <h3>{t}</h3>
                <p className="muted">{b}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="wrap section">
          <div className="band">
            <div>
              <h2>Open it from Extensions → ODSS.</h2>
              <p>Works with Stellar phone wallets that support WalletConnect on Testnet, such as Freighter.</p>
            </div>
            <div className="band-actions">
              <a className="btn band-btn" href="/install">Post-install guide</a>
              <a className="band-support" href="/support">Need help?</a>
            </div>
          </div>
        </section>
      </main>

      <footer className="wrap footer">
        <span className="hint">© 2026 ODSS · Runs on Stellar Testnet. Test USDC has no real value.</span>
        <FooterLinks />
      </footer>
    </div>
  );
}
