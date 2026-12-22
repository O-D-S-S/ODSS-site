import { Mail } from "../ui/contact.tsx";

export default function Support() {
  return (
    <>
      <h1>Support</h1>
      <p className="updated">Email <Mail /> and we will reply as soon as we can.</p>

      <p>New to ODSS? Start with the <a href="/install">post-install tips</a>, then return here if you need help.</p>

      <h2>Getting started</h2>
      <ul>
        <li>In Google Sheets, open <b>Extensions → ODSS → Open ODSS payroll</b>.</li>
        <li>Put a header row in row 1 with <b>Name</b>, <b>Wallet address</b> and <b>Amount</b> (any order).</li>
        <li>Set your phone wallet to <b>Testnet</b>, click <b>Connect wallet</b> and scan the QR code with it.</li>
        <li>Highlight the rows to pay, click <b>Review selected rows</b>, then <b>Pay</b>, and approve on your phone.</li>
      </ul>

      <h2>Common issues</h2>
      <ul>
        <li><b>Which wallets work:</b> phone wallets that support WalletConnect on Testnet, such as Freighter. Browser
          extensions can't be used, because they don't run inside Google's sidebar.</li>
        <li><b>The wallet doesn't show the request:</b> open the wallet app and check it is on Testnet. If nothing
          appears, click Cancel in the sidebar and connect again.</li>
        <li><b>The wallet says it can't verify the site:</b> the sidebar runs on a Google address, so some wallets show
          this. Check the addresses and amounts before you approve.</li>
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
