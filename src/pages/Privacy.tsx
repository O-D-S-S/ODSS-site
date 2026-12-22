import { Mail, UPDATED } from "../ui/contact.tsx";

export default function Privacy() {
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
          user properties, so the sidebar remembers them. Disconnect deletes them. Your browser also keeps the
          WalletConnect session between the sidebar and your phone until you disconnect or it expires.
        </li>
      </ul>
      <p>ODSS does not read other files, your email, your contacts or your Google profile.</p>

      <h2>How the data is used</h2>
      <p>
        The rows are used only to build the payment you asked for, inside the sidebar in your own browser. ODSS has
        no server that receives or stores them. To let you approve, the sidebar sends the transaction (addresses and
        amounts, not names) to your phone wallet through WalletConnect, encrypted between the sidebar and your
        wallet.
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
        The sidebar talks to the public Stellar Testnet servers (Horizon and Soroban RPC) to read balances and submit
        transactions, and loads the Inter font from Google Fonts. WalletConnect (run by Reown) connects the sidebar to
        your wallet and sees connection details such as your IP address. The wallet you choose has its own privacy
        policy. This site is hosted on Vercel, which keeps standard server logs.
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
