import { Mail, UPDATED } from "../ui/contact.tsx";

export default function Terms() {
  return (
    <>
      <h1>Terms of service</h1>
      <p className="updated">Last updated {UPDATED}</p>

      <p>
        These terms cover the ODSS add-on for Google Sheets and this website, odss.beaconmcu.space. The
        sidebar asks you to accept them when you connect a wallet. By accepting them, or by installing or using ODSS, you
        agree to them. If you do not agree, do not use ODSS.
      </p>

      <h2>What ODSS does</h2>
      <p>
        ODSS is software that helps you pay people in USDC on Stellar from a Google Sheet. It reads the rows you
        highlight, checks them, builds a transaction for you to approve in your own wallet, sends the approved
        transaction to Stellar, and writes a link to it in your sheet.
      </p>
      <p>
        ODSS runs in your Google Sheet and your browser. It has no database and no backend server that holds your data,
        and it has no user accounts. ODSS is not a bank, a wallet, an exchange, a payment processor or a payroll or tax
        adviser.
      </p>

      <h2>Testnet only</h2>
      <p>
        ODSS currently works only on the Stellar test network (Testnet). It is not available on the Stellar main network
        (Mainnet), where assets have real value. Test XLM and test USDC have no monetary value, and the network can be
        reset at any time, which erases balances, vaults and transactions. Do not use ODSS to pay real wages, and do not
        send real funds to addresses or vaults used with ODSS.
      </p>

      <h2>Your wallet and keys</h2>
      <p>
        You connect your own wallet app through WalletConnect and approve every transaction there. The wallet is not
        part of ODSS and has its own terms. You are responsible for your wallet, your phone, your private keys and your
        recovery phrase. ODSS never asks for your keys and cannot recover them. If you lose them, you lose access to
        your wallet and to any vault it owns.
      </p>

      <h2>No custody of funds</h2>
      <p>
        ODSS never holds, controls or has access to your funds. Payments come straight from your wallet or from your own
        payroll vault.
      </p>

      <h2>Payroll vaults</h2>
      <ul>
        <li>A vault is a smart contract on Stellar that your wallet creates and owns. Each wallet can create one
          through ODSS.</li>
        <li>Only the vault's owner can pay from it, withdraw from it, upgrade it or start moving it to a new owner. ODSS
          cannot do any of these for you.</li>
        <li>Anyone can deposit into a vault, but only its owner can take funds out.</li>
        <li>Uninstalling ODSS does not close your vault or move its funds. Withdraw them first if you plan to stop using
          ODSS.</li>
        <li>Smart contracts can contain bugs. You use a vault at your own risk.</li>
      </ul>

      <h2>Your payments</h2>
      <ul>
        <li>You are responsible for the rows you pay. Check every name, address and amount, and check that a row has not
          already been paid, before you approve.</li>
        <li>A payment that has gone through cannot be reversed by ODSS or anyone else. Only the person who received it
          can send it back.</li>
        <li>All payments in one transaction succeed or fail together. A larger vault payroll is split into several
          transactions, so some can succeed when a later one fails.</li>
        <li>If ODSS says a payment may have gone through, check the transaction link before you try again.</li>
        <li>Stellar charges a small network fee in XLM, paid from your wallet. ODSS does not charge a fee.</li>
        <li>Transactions are public and permanent on the blockchain.</li>
      </ul>

      <h2>Your data and your responsibilities</h2>
      <p>
        Your sheet and its contents belong to you. ODSS uses them only as described in the{" "}
        <a href="/privacy">privacy policy</a>. You are responsible for having the right to use the personal details in
        your sheet, for who you share the sheet with, and for following the employment, tax, payment and privacy laws
        that apply to you.
      </p>

      <h2>Acceptable use</h2>
      <p>
        Do not use ODSS for anything unlawful, including fraud, money laundering or paying people or places under
        sanctions. Do not interfere with ODSS, its users or the services it relies on.
      </p>

      <h2>Services ODSS relies on</h2>
      <p>
        ODSS depends on services we do not control: Google Sheets, the Stellar network, WalletConnect, your wallet app
        and our hosting provider. Their own terms apply to them. ODSS may stop working if one of them changes or is
        unavailable.
      </p>

      <h2>Stopping</h2>
      <p>
        You can stop using ODSS at any time. The <a href="/privacy">privacy policy</a> explains how to disconnect your
        wallet, uninstall the add-on and remove its access to your Google account. We may change, pause or end ODSS.
        Your wallet and your vault stay under your control on Stellar if that happens.
      </p>

      <h2>No warranty</h2>
      <p>
        ODSS is provided "as is" and "as available", without warranties of any kind. We do not promise that it will
        always work or be free of errors.
      </p>

      <h2>Limit of liability</h2>
      <p>
        To the extent the law allows, we are not liable for lost funds, lost keys, failed, wrong or duplicate payments,
        or other losses arising from the use of ODSS, including those caused by Google, Stellar, WalletConnect, wallets
        or hosting providers.
      </p>

      <h2>Changes</h2>
      <p>
        We may update ODSS and these terms. The date above shows the latest version. When the terms
        change, the sidebar asks you to accept them again.
      </p>

      <h2>Contact</h2>
      <p>Questions about these terms: <Mail />.</p>
    </>
  );
}
