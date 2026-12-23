import { Mail } from "../ui/contact.tsx";

export default function Install() {
  return (
    <>
      <h1>Install ODSS</h1>
      <p className="updated">Post-install tips for the Google Sheets add-on</p>

      <p>
        ODSS runs from Google Sheets and uses Stellar Testnet for safe testing. Testnet XLM and USDC have no real-world value.
      </p>
      <p>
        <a className="btn btn-secondary" href="https://github.com/O-D-S-S/apps-script" target="_blank" rel="noreferrer">View Apps Script source on GitHub</a>
      </p>

      <h2>1. Add the add-on</h2>
      <ol>
        <li>Install ODSS from the Google Workspace Marketplace listing.</li>
        <li>Open a Google Sheet and choose <b>Extensions → ODSS → Open ODSS payroll</b>.</li>
        <li>Approve the Google permissions so the sidebar can work with the sheet you opened.</li>
      </ol>

      <h2>2. Prepare your sheet</h2>
      <ol>
        <li>Put a header row in row 1 with <b>Name</b>, <b>Wallet address</b>, and <b>Amount</b>.</li>
        <li>Enter one Stellar address and amount per row.</li>
        <li>Highlight the rows you want to pay.</li>
      </ol>

      <h2>3. Connect and pay</h2>
      <ol>
        <li>Set your phone wallet to <b>Testnet</b> and make sure it has test XLM and a USDC trustline.</li>
        <li>Click <b>Connect wallet</b> in the ODSS sidebar and scan the QR code with a wallet that supports WalletConnect.</li>
        <li>Read and accept the terms of service and privacy policy when the sidebar asks.</li>
        <li>Click <b>Review selected rows</b>, check every recipient and amount, then approve on your phone.</li>
        <li>After confirmation, ODSS writes the transaction link back to the sheet.</li>
      </ol>

      <h2>Keep in mind</h2>
      <p>
        ODSS never asks for your private key or recovery phrase, and it never holds your funds. You approve every transaction in your own wallet. For help, email <Mail /> or visit <a href="/support">Support</a>.
      </p>

      <h2>Install from source</h2>
      <p>
        If you are using the Apps Script files from the <a href="https://github.com/O-D-S-S/apps-script" target="_blank" rel="noreferrer">ODSS Apps Script repository</a> instead of the Marketplace listing, create a new Apps Script project, copy in <code>Code.js</code>, <code>Sidebar.html</code>, and <code>appsscript.json</code>, then save the project. Open a Google Sheet and use <b>Extensions → ODSS → Open ODSS payroll</b>.
      </p>
      <p>
        Keep <code>ODSS_SITE_URL</code> pointed at <a href="https://odss.beaconmcu.space" target="_blank" rel="noreferrer">odss.beaconmcu.space</a>. For a public Marketplace release, use a standard Google Cloud project and complete OAuth verification first.
      </p>
    </>
  );
}
