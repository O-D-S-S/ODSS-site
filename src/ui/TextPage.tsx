import type { ReactNode } from "react";
import { Brand, FooterLinks, NetworkPill } from "./ui.tsx";

/** Header and footer around every page except the home page. */
export default function TextPage({ children }: { children: ReactNode }) {
  return (
    <div className="home">
      <header className="topbar">
        <div className="wrap topbar-inner">
          <Brand />
          <NetworkPill />
        </div>
      </header>
      <main className="wrap legal">{children}</main>
      <footer className="wrap footer">
        <span className="hint">ODSS runs on Stellar Testnet. Payments use test USDC and have no real value.</span>
        <FooterLinks />
      </footer>
    </div>
  );
}
