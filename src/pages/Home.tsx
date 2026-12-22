import ExplainerVideo from "../ui/ExplainerVideo.tsx";
import PayrollDemo from "../ui/PayrollDemo.tsx";
import PhoneApproval from "../ui/PhoneApproval.tsx";
import { Brand, FooterLinks, NetworkPill } from "../ui/ui.tsx";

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
        <section className="hero">
          <div className="wrap hero-inner">
            <div className="hero-copy">
              <NetworkPill />
              <h1>Payroll in USDC, straight from Google Sheets.</h1>
              <p className="lead">Highlight the rows, review, and pay everyone in one Stellar transaction.</p>
              <div className="hero-cta">
                <a className="btn btn-light" href="#how">See how it works</a>
                <a className="btn btn-outline" href="/support">Get started</a>
              </div>
            </div>
            <PhoneApproval />
          </div>
        </section>

        <section className="wrap section split demo" id="demo" aria-labelledby="demo-title">
          <div className="split-head">
            <h2 id="demo-title">From highlighted rows to a confirmed payment.</h2>
            <p className="lead">
              See how ODSS opens beside your sheet, checks the selected rows, and leaves the final signing decision in your wallet.
            </p>
            <div className="demo-links">
              <a className="btn btn-secondary" href="/install">Post-install tips</a>
              <a className="btn btn-ghost" href="/support">Contact support</a>
            </div>
          </div>
          <PayrollDemo />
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

        <ExplainerVideo />

        <section className="wrap section split" id="features" aria-labelledby="features-title">
          <div className="split-head">
            <h2 id="features-title">Built for payroll</h2>
          </div>
          <div className="features">
            {FEATURES.map(([t, b]) => (
              <article key={t} className="feature">
                <h3>{t}</h3>
                <p className="muted">{b}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="band">
          <div className="wrap band-inner">
            <div>
              <h2>Open it from Extensions → ODSS.</h2>
              <p>Works with Stellar phone wallets that support WalletConnect on Testnet, such as Freighter.</p>
            </div>
            <div className="band-actions">
              <a className="btn btn-light" href="/install">Post-install guide</a>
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
