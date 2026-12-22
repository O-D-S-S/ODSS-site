import { Mail, UPDATED } from "../ui/contact.tsx";

export default function Terms() {
  return (
    <>
      <h1>Terms of service</h1>
      <p className="updated">Last updated {UPDATED}</p>

      <p>By installing or using ODSS you agree to these terms.</p>

      <h2>Testnet only</h2>
      <p>
        ODSS currently runs on the Stellar test network. Test XLM and test USDC have no monetary value and can
        be reset by the network at any time. Do not send real funds to addresses used with ODSS.
      </p>

      <h2>You stay in control</h2>
      <p>
        ODSS is non-custodial. You approve every transaction in your own wallet and you are responsible for the
        rows you pay: check names, addresses and amounts before you approve. Blockchain payments cannot be
        reversed by ODSS or anyone else.
      </p>

      <h2>Acceptable use</h2>
      <p>Do not use ODSS for anything unlawful, or to interfere with the service or other users.</p>

      <h2>No warranty</h2>
      <p>
        ODSS is provided "as is", without warranties of any kind. To the extent the law allows, we are not liable
        for lost funds, failed or duplicate payments, or other losses arising from its use, including outages of
        Google, Stellar, wallets or hosting providers.
      </p>

      <h2>Changes</h2>
      <p>
        We may update ODSS and these terms. The date above shows the latest version; continuing to use ODSS means
        you accept it.
      </p>

      <h2>Contact</h2>
      <p><Mail /></p>
    </>
  );
}
