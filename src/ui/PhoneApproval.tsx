import SheetsUsdcMark from "./SheetsUsdcMark.tsx";
import UsdcLogo from "./UsdcLogo.tsx";

const PAYMENTS = [
  ["Ada Lovelace", "AL", "1,200.00"],
  ["Grace Hopper", "GH", "1,450.00"],
  ["Alan Turing", "AT", "980.00"],
];

/** Hero picture: the payroll waiting for approval on a phone, the joined icons, and what each person receives. */
export default function PhoneApproval() {
  return (
    <div className="hero-visual" role="img" aria-label="Spreadsheet and USDC icons joined together, next to a phone wallet asking to approve one payment of 3,630 USDC to three people.">
      <div className="phone">
        <SheetsUsdcMark />
        <div className="phone-screen">
          <span className="phone-notch" />
          <div className="phone-from"><img src="/icon-128.png" alt="" />ODSS payroll</div>
          <div className="phone-title">Approve payment?</div>
          <div className="phone-amount"><UsdcLogo size={32} />3,630.00</div>
          <div className="phone-list">
            {PAYMENTS.map(([name, , amount]) => <div key={name}><span>{name}</span><span>{amount}</span></div>)}
          </div>
          <div className="phone-actions"><span>Reject</span><span className="on">Approve</span></div>
          <div className="phone-net">One transaction on Stellar Testnet</div>
        </div>
      </div>
      <div className="receipts">
        {PAYMENTS.map(([name, initials, amount]) => (
          <div className="receipt" key={name}>
            <i>{initials}</i>
            <div><span>{name}</span><strong>+{amount} USDC</strong></div>
          </div>
        ))}
      </div>
    </div>
  );
}
