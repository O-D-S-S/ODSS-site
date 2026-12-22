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

export function FooterLinks() {
  return (
    <nav aria-label="Legal">
      <a href="/privacy">Privacy</a>
      <a href="/terms">Terms</a>
      <a href="/install">Install</a>
      <a href="/support">Support</a>
    </nav>
  );
}
