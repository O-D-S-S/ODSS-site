import { Brand, NetworkPill } from "../ui/ui.jsx";

const FEATURES = [
  {
    title: "Pay from your wallet",
    body: "Highlight up to 100 rows and send every payment in one Stellar transaction. All of them land, or none do.",
  },
  {
    title: "Or from your own vault",
    body: "Each wallet gets its own on-chain payroll vault. Fund it once, then pay up to 200 rows, 50 per approval.",
  },
  {
    title: "You keep the keys",
    body: "ODSS never holds funds or keys. Every payment is shown in full and approved in your own wallet.",
  },
];

const STEPS = [
  ["Open ODSS in your sheet", "Extensions → ODSS opens the sidebar next to your payroll sheet."],
  ["Connect your wallet", "A small ODSS window opens where you pick Freighter, xBull, LOBSTR, Albedo or another Stellar wallet."],
  ["Highlight and review", "Select the rows with name, wallet address and amount. ODSS checks every address and your balance."],
  ["Approve and pay", "Approve in your wallet. Each paid row gets a link to its transaction."],
];

export default function Home() {
  return (
    <div className="home">
      <header className="topbar">
        <div className="wrap topbar-inner">
          <Brand />
          <NetworkPill />
        </div>
      </header>

      <main>
        <section className="wrap"><div className="hero">
          <p className="eyebrow">Google Sheets add-on · USDC on Stellar</p>
          <h1>Run payroll from the spreadsheet you already use.</h1>
          <p className="lead">
            Highlight the rows, review the totals, approve once in your wallet. ODSS turns your sheet into
            a single, verifiable USDC payout on the Stellar network.
          </p>
          <div className="hero-note">
            <span className="hint">Open it from <b>Extensions → ODSS</b> in Google Sheets. This site hosts the secure signing window the add-on opens.</span>
          </div>
        </div></section>

        <section className="wrap features" aria-label="Features">
          {FEATURES.map((f) => (
            <article key={f.title} className="card feature">
              <h3>{f.title}</h3>
              <p className="muted">{f.body}</p>
            </article>
          ))}
        </section>

        <section className="wrap how" aria-labelledby="how-title">
          <h2 id="how-title">How it works</h2>
          <ol className="steps">
            {STEPS.map(([t, b], i) => (
              <li key={t}>
                <span className="step-n" aria-hidden="true">{i + 1}</span>
                <div>
                  <h3>{t}</h3>
                  <p className="muted">{b}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>
      </main>

      <footer className="wrap footer">
        <span className="hint">ODSS runs on Stellar Testnet. Payments use test USDC and have no real value.</span>
      </footer>
    </div>
  );
}
