import { useEffect, useRef, useState } from "react";
import UsdcLogo from "./UsdcLogo.tsx";

const PEOPLE = [
  ["Ada Lovelace", "GAHY…ARVU", "1,200.00"],
  ["Grace Hopper", "GAQ6…BGH2", "1,450.00"],
  ["Alan Turing", "GBX3…7QKD", "980.00"],
  ["Katherine Johnson", "GDL2…M4PA", "1,100.00"],
  ["Hedy Lamarr", "GCQ8…ZT3N", "1,050.00"],
  ["Margaret Hamilton", "GBW5…K2XE", "1,320.00"],
  ["Dorothy Vaughan", "GA7R…P9LC", "990.00"],
  ["Annie Easley", "GCT4…W8RD", "1,280.00"],
];
const PAID = 3; // the first three rows are the ones paid

// What is on screen at each step. Steps 1 to 3 highlight one row each.
const SIDEBAR = 4, PRESS = 5, APPROVE = 6, DONE = 7;
const DURATIONS = [1200, 350, 350, 900, 1700, 400, 1800, 4000];

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** A looping picture of one payroll: highlight rows, open ODSS, pay, confirmed. */
export default function PayrollDemo() {
  const [still] = useState(reducedMotion); // show the finished payment, without movement
  const [step, setStep] = useState(still ? DONE : 0);
  const [paused, setPaused] = useState(false);
  const [visible, setVisible] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setVisible(!!entry?.isIntersecting), { threshold: 0.25 });
    if (root.current) observer.observe(root.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (still || paused || !visible) return;
    const timer = setTimeout(() => setStep((step + 1) % DURATIONS.length), DURATIONS[step]);
    return () => clearTimeout(timer);
  }, [step, still, paused, visible]);

  const done = step === DONE;
  return (
    <div className="demo-anim" ref={root}>
      <div
        className={"shot demo-shot" + (step >= SIDEBAR ? " open" : "")}
        role="img"
        aria-label="Three payroll rows are highlighted, the ODSS sidebar opens, Pay is pressed, and the payment is confirmed."
      >
        <div className="shot-bar"><span /><span /><span /><em>Payroll · Google Sheets</em></div>
        <div className="demo-body">
          <div className="demo-sheet">
            <table className="shot-sheet">
              <thead><tr><th>Name</th><th className="demo-address">Wallet address</th><th className="num">Amount</th><th>ODSS tx</th></tr></thead>
              <tbody>
                {PEOPLE.map(([name, address, amount], i) => (
                  <tr key={name} className={i < PAID && step > i ? "sel" : ""}>
                    <td>{name}</td>
                    <td className="mono demo-address">{address}</td>
                    <td className="num">{amount}</td>
                    <td><span className={"demo-tx" + (done && i < PAID ? " on" : "")}>Paid · a20f…</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="demo-side">
            <div className="shot-side">
              <div className="shot-name">ODSS</div>
              <div className="shot-card">
                <span>Wallet</span>
                <span className="mono">GASB…B5AW</span>
                <strong><UsdcLogo size={20} /> {done ? "8,850.00" : "12,480.00"}</strong>
              </div>
              <div className="shot-label">Pay from wallet</div>
              <div className="demo-total"><span>3 rows</span><span>3,630 USDC</span></div>
              <div className={"shot-btn demo-pay" + (step === PRESS ? " press" : "") + (step >= APPROVE ? " off" : "")}>Pay 3,630 USDC</div>
              <div className="demo-status">
                <div className={"demo-note" + (step === APPROVE ? " on" : "")}><i className="spinner" />Approve on your phone…</div>
                <div className={"demo-note demo-ok" + (done ? " on" : "")}>
                  <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="10" /><path d="m5.8 10.4 2.8 2.8 5.6-6" /></svg>
                  Payment confirmed
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
      {!still && (
        <button type="button" className="demo-toggle" onClick={() => setPaused(!paused)}>
          {paused ? "Play animation" : "Pause animation"}
        </button>
      )}
    </div>
  );
}
