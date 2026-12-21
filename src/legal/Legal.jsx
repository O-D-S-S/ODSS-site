import { Brand, NetworkPill } from "../ui/ui.jsx";

// Replace with the address that answers ODSS support mail before submitting to the Marketplace.
export const SUPPORT_EMAIL = "contact@beaconmcu.space";
const UPDATED = "21 December 2026";

const Mail = () => <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>;

function Privacy() {
  return (
    <>
      <h1>Privacy policy</h1>
      <p className="updated">Last updated {UPDATED}</p>

      <p>
        ODSS is a Google Sheets add-on that pays people in USDC on the Stellar test network (Testnet).
        This page explains what data it uses and why. ODSS has no user accounts, no analytics and no ads.
      </p>

      <h2>Google user data ODSS accesses</h2>
      <ul>
        <li>
          <b>The spreadsheet you open ODSS in, and only that one</b> (scope <code>spreadsheets.currentonly</code>).
          When you click Review, ODSS reads the header row and the rows you highlighted: name, wallet address
          and amount. After a payment is confirmed, it writes a link to the transaction in an "ODSS tx" column.
        </li>
        <li>
          <b>The sidebar</b> (scope <code>script.container.ui</code>), to show ODSS next to your sheet.
        </li>
        <li>
          <b>Your connected wallet's public address</b> and wallet type are saved in your own Google Apps Script
          user properties, so the sidebar remembers them. Disconnect deletes them.
        </li>
      </ul>
      <p>ODSS does not read other files, your email, your contacts or your Google profile.</p>

      <h2>How the data is used</h2>
      <p>
        The rows are used only to build the payment you asked for. Wallets cannot run inside Google's frame, so
        the sidebar opens a small ODSS signing window on this site. To show you what you are approving, the
        transaction, payee names, addresses and amounts are passed to it through a short-lived relay on our host:
        each entry is stored for at most 15 minutes and then deleted automatically. Nothing else is stored on our
        servers.
      </p>
      <p>
        Payments are recorded on the Stellar blockchain, which is public: the paying address, the receiving
        addresses, the amounts and the time are visible to anyone. Names are never written to the blockchain.
      </p>

      <h2>What ODSS never does</h2>
      <ul>
        <li>It never sees or stores your private keys or recovery phrases. Signing happens in your wallet.</li>
        <li>It never holds your funds. Your vault is a contract that only your wallet controls.</li>
        <li>It does not sell, share or transfer Google user data, and does not use it for advertising or to train
          AI models.</li>
      </ul>
      <p>
        ODSS's use of information received from Google APIs adheres to the{" "}
        <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noreferrer">
          Google API Services User Data Policy</a>, including the Limited Use requirements.
      </p>

      <h2>Other services</h2>
      <p>
        The sidebar and signing window talk to the public Stellar Testnet servers (Horizon and Soroban RPC) to read
        balances and submit transactions, and load the Inter font from Google Fonts. The wallet you choose (for
        example Freighter, xBull, LOBSTR or Albedo) has its own privacy policy. This site is hosted on Vercel, which
        keeps standard server logs.
      </p>

      <h2>Removing your data</h2>
      <p>
        Click Disconnect in the sidebar to delete the saved wallet address, and delete the "ODSS tx" column from
        your sheet if you wish. Uninstalling the add-on removes its access. Records on the blockchain cannot be
        deleted by anyone.
      </p>

      <h2>Contact</h2>
      <p>Questions about privacy: <Mail />.</p>
    </>
  );
}

function Terms() {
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

function Support() {
  return (
    <>
      <h1>Support</h1>
      <p className="updated">Email <Mail /> and we will reply as soon as we can.</p>

      <p>New to ODSS? Start with the <a href="/install">post-install tips</a>, then return here if you need help.</p>

      <h2>Getting started</h2>
      <ul>
        <li>In Google Sheets, open <b>Extensions → ODSS → Open ODSS payroll</b>.</li>
        <li>Put a header row in row 1 with <b>Name</b>, <b>Wallet address</b> and <b>Amount</b> (any order).</li>
        <li>Click <b>Connect wallet</b>, pick your wallet in the ODSS window and set it to <b>Testnet</b>.</li>
        <li>Highlight the rows to pay, click <b>Review selected rows</b>, then <b>Pay</b>.</li>
      </ul>

      <h2>Common issues</h2>
      <ul>
        <li><b>The ODSS window does not open:</b> allow pop-ups for docs.google.com, then click Show in the sidebar.</li>
        <li><b>"Not funded":</b> fund your testnet address with Friendbot (the link appears in the sidebar).</li>
        <li><b>"No USDC trustline":</b> add USDC to your wallet, then get test USDC from{" "}
          <a href="https://faucet.circle.com" target="_blank" rel="noreferrer">Circle's faucet</a>.</li>
        <li><b>A row is rejected:</b> the address must be a Stellar account (starts with G) that has a USDC trustline.</li>
        <li><b>Wrong wallet:</b> use the change-wallet button at the top of the sidebar.</li>
      </ul>

      <h2>Include when you write</h2>
      <p>Your wallet's public address (never your secret key), what you clicked, and the message the sidebar showed.</p>
    </>
  );
}

function Install() {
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
        <li>Click <b>Connect wallet</b> in the ODSS sidebar and select a supported Stellar wallet.</li>
        <li>Set the wallet to <b>Testnet</b> and make sure it has test XLM and a USDC trustline.</li>
        <li>Click <b>Review selected rows</b>, check every recipient and amount, then approve in your wallet.</li>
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

const PAGES = { privacy: Privacy, terms: Terms, support: Support, install: Install };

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

export default function Legal({ page }) {
  const Page = PAGES[page] || Support;
  return (
    <div className="home">
      <header className="topbar">
        <div className="wrap topbar-inner">
          <Brand />
          <NetworkPill />
        </div>
      </header>
      <main className="wrap legal"><Page /></main>
      <footer className="wrap footer">
        <span className="hint">ODSS runs on Stellar Testnet. Payments use test USDC and have no real value.</span>
        <FooterLinks />
      </footer>
    </div>
  );
}
