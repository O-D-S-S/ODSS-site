import { Mail, UPDATED } from "../ui/contact.tsx";

export default function Privacy() {
  return (
    <>
      <h1>Privacy policy</h1>
      <p className="updated">Last updated {UPDATED}</p>

      <p>
        ODSS is a Google Sheets add-on that pays people in USDC on the Stellar test network (Testnet). This policy
        covers the add-on and this website, odss.beaconmcu.space. It explains what data ODSS uses, why, where it goes
        and how it is protected.
      </p>

      <h2>Summary</h2>
      <ul>
        <li>Your spreadsheet and everything in it belong to you. ODSS does not collect or keep a copy.</li>
        <li>ODSS has no database and no server of its own that receives your sheet data.</li>
        <li>Names stay in your sheet and the ODSS sidebar. Wallet addresses and amounts leave them only to check and
          make the payments you ask for.</li>
        <li>You approve every transaction in your own wallet. ODSS never has your private keys or your funds.</li>
        <li>ODSS does not sell your data, use it for advertising or use it to train AI models.</li>
        <li>ODSS has no user accounts, no ads and no analytics of its own.</li>
      </ul>

      <h2>Google user data ODSS accesses</h2>
      <p>ODSS asks Google for two permissions (OAuth scopes) and no others:</p>
      <ul>
        <li>
          <code>https://www.googleapis.com/auth/spreadsheets.currentonly</code>: read and change the spreadsheet you
          open ODSS in, and only that one. ODSS needs it to read the rows you want to pay and to write the payment
          link back.
        </li>
        <li>
          <code>https://www.googleapis.com/auth/script.container.ui</code>: show the ODSS sidebar next to your sheet.
        </li>
      </ul>

      <h3>What ODSS reads</h3>
      <p>
        ODSS reads your sheet when you click Review selected rows or Check again, and when it records a payment. The add-on's code, running on
        Google's servers, reads the header row to find the right columns, then the block of cells that holds the rows
        you highlighted. It passes only these to the sidebar in your browser: the name, wallet address, amount and
        payment status of each highlighted row, whether a filter hides it, the row and column numbers, and the sheet's name and ID
        number.
      </p>
      <p>
        To warn you before you pay someone twice, that code also reads the wallet address and "ODSS tx" columns of the whole
        sheet. It passes on only the row and payment status of an earlier payment to a wallet you highlighted. When it
        records a payment, it checks that each row still holds the wallet that was paid.
      </p>

      <h3>What ODSS writes</h3>
      <p>
        After a payment is confirmed, ODSS writes the date and a link to the transaction in an "ODSS tx" column, which
        it adds if your sheet does not have one. It changes nothing else in your sheet.
      </p>

      <h3>What ODSS does not access</h3>
      <p>
        ODSS does not ask for, and cannot read, your other spreadsheets, your Drive files, your email, your contacts,
        your calendar, or your Google name, email address or profile.
      </p>

      <h2>How the data is used</h2>
      <p>ODSS uses the rows you highlight only to do what you ask in the sidebar:</p>
      <ul>
        <li>show you the list of people and amounts to review;</li>
        <li>warn you about rows that may already have been paid;</li>
        <li>check that each wallet address is valid and can receive the payment;</li>
        <li>build the transaction that you approve in your wallet;</li>
        <li>record the finished payment in your sheet.</li>
      </ul>

      <h2>Where the data goes</h2>
      <p>
        ODSS does not share Google user data with anyone except as needed to make the payment you ask for. Names are
        never sent to any of the services below.
      </p>
      <ul>
        <li>
          <b>Stellar Testnet servers</b> (Horizon and Soroban RPC): receive the wallet addresses, to check that they
          can be paid, and the transaction, which contains the addresses and amounts.
        </li>
        <li>
          <b>WalletConnect</b> (run by Reown): passes the transaction, which contains the addresses and amounts, from the
          sidebar to your phone wallet. The messages are end-to-end encrypted, so WalletConnect cannot read them. It
          can see connection details such as your IP address, and its software may send it technical diagnostics.
        </li>
        <li>
          <b>Your wallet app</b>: shows you the transaction so you can approve or reject it. It has its own privacy
          policy.
        </li>
        <li>
          <b>The public Stellar blockchain</b>: records each transaction you approve. See "Blockchain records are
          public" below.
        </li>
      </ul>
      <p>
        The sidebar's code and this website are hosted on Vercel, which keeps standard server logs such as IP address,
        browser type and the file requested. Your sheet data is not sent to Vercel. Links to the block explorer
        (stellar.expert) and test-funds pages open those sites only when you click them.
      </p>

      <h2>Data protection</h2>
      <p>
        Names, wallet addresses and pay amounts can be sensitive, so ODSS treats all the sheet data it reads as
        sensitive. These are the measures that protect it.
      </p>

      <h3>No copies of your data</h3>
      <p>
        ODSS has no database and no backend server. The rows you review are held in the sidebar's memory in your
        browser while you use it, and are gone when you close it. The people who run ODSS cannot see your sheet, your
        rows or your saved wallet address.
      </p>

      <h3>Encryption in transit</h3>
      <p>
        All connections ODSS makes are encrypted with HTTPS (TLS) or secure WebSockets: between the sidebar and Google,
        this website, the Stellar servers and WalletConnect. Messages between the sidebar and your wallet are also
        end-to-end encrypted by WalletConnect.
      </p>

      <h3>Encryption at rest</h3>
      <p>
        Your spreadsheet and your saved wallet address stay in Google's systems, where Google encrypts stored data. ODSS
        stores no sheet data anywhere else.
      </p>

      <h3>Access controls</h3>
      <ul>
        <li>ODSS asks for the smallest spreadsheet permission that works: the open spreadsheet only, not all your
          files.</li>
        <li>It runs as you, with your own Google permissions. It cannot open a sheet that you cannot open, and it does
          not change who your sheet is shared with.</li>
        <li>Your saved wallet address is kept in storage that Google keeps separate for each user, so other people using
          the same sheet do not see it through ODSS.</li>
        <li>The part of the add-on that runs on Google's servers contacts no outside service.</li>
      </ul>

      <h3>Private keys and signing</h3>
      <p>
        Transactions are signed inside your own wallet app, connected through WalletConnect. ODSS never asks for,
        receives or stores your private key or recovery phrase, and cannot sign for you. Before sending a transaction,
        the sidebar checks that your wallet signed exactly the one you reviewed. If it was changed, it is not sent.
      </p>

      <h3>Your funds and your vault</h3>
      <p>
        You can pay straight from your wallet or from a payroll vault. A vault is a smart contract on Stellar that your
        wallet creates and owns. The contract itself lets only its owner pay from it, withdraw from it or upgrade it.
        ODSS has no key or admin access to your vault and cannot move or freeze your funds.
      </p>

      <h3>Error logs</h3>
      <p>
        If the add-on's code on Google's servers fails, Google may log a technical error for the ODSS project. ODSS does
        not put names, wallet addresses or amounts in its error messages, and Google deletes these logs after their
        retention period.
      </p>

      <h3>Your part</h3>
      <p>
        Share your sheet only with people who should see its pay details, keep your Google account and phone secure, and
        click Disconnect when you use a shared computer.
      </p>

      <h2>Blockchain records are public</h2>
      <p>
        Every transaction you approve is recorded on the Stellar blockchain. The paying address or vault, the receiving
        addresses, the amounts and the time are visible to anyone, permanently for as long as the network keeps them.
        Payments
        from a vault also record a code made from the sheet's ID number and the row's number, address and amount, which lets
        the vault refuse to pay the same row twice within 20 hours. ODSS cannot hide, change or delete any of this. ODSS never writes names to the blockchain, but someone who knows which
        address belongs to a person can see the payments to it.
      </p>

      <h2>Storage, retention and deletion</h2>
      <ul>
        <li>
          <b>Your sheet, including the "ODSS tx" column:</b> stays in your Google account until you change or delete it.
        </li>
        <li>
          <b>Rows you review:</b> kept only in the open sidebar. ODSS keeps no copy.
        </li>
        <li>
          <b>Your wallet's public address and wallet type:</b> saved in your own Google Apps Script user properties so
          the sidebar remembers them. Clicking Disconnect in the sidebar deletes them.
        </li>
        <li>
          <b>Your acceptance of the terms:</b> kept in your browser's storage with your wallet's public address and the
          date of the terms, until you click Disconnect or clear your browser's site data.
        </li>
        <li>
          <b>The WalletConnect connection:</b> kept in your browser's storage until you click Disconnect, it expires, or
          you clear your browser's site data.
        </li>
        <li>
          <b>Emails you send us:</b> we receive your address and what you write, and use them only to help you. You can
          ask us to delete them.
        </li>
      </ul>

      <h3>How to remove ODSS and its access</h3>
      <ol>
        <li>In the ODSS sidebar, click <b>Disconnect</b>. Do this first, because it deletes your saved wallet
          address.</li>
        <li>In Google Sheets, open <b>Extensions → Add-ons → Manage add-ons</b> and uninstall ODSS.</li>
        <li>
          Open{" "}
          <a href="https://myaccount.google.com/connections" target="_blank" rel="noreferrer">
            your Google Account's third-party connections</a>, choose ODSS and remove its access.
        </li>
        <li>If you wish, delete the "ODSS tx" column from your sheet.</li>
      </ol>
      <p>
        If you have a vault, withdraw your funds before you leave. Removing the add-on does not close the vault, and your
        wallet still owns it.
      </p>

      <h2>Google Limited Use disclosure</h2>
      <p>
        ODSS's use and transfer to any other app of information received from Google APIs will adhere to the{" "}
        <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noreferrer">
          Google API Services User Data Policy</a>, including the Limited Use requirements. In particular:
      </p>
      <ul>
        <li>ODSS uses Google user data only to provide the payroll features you see in the sidebar.</li>
        <li>ODSS transfers it only as needed to provide those features, as listed under "Where the data goes".</li>
        <li>ODSS does not sell it, or use or transfer it for advertising, credit checks or lending.</li>
        <li>ODSS does not use it to develop, improve or train AI or machine learning models.</li>
        <li>No one at ODSS reads it. ODSS gives its team no way to access it.</li>
      </ul>

      <h2>Changes to this policy</h2>
      <p>
        If ODSS changes how it handles data, we will update this page and the date at the top.
      </p>

      <h2>Privacy and security contact</h2>
      <p>
        For privacy questions, data requests or to report a security problem, email <Mail />. Never send us your private
        key or recovery phrase.
      </p>
    </>
  );
}
