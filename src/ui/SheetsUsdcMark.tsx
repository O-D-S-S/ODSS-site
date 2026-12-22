import UsdcLogo from "./UsdcLogo.tsx";

/** A spreadsheet icon with the USDC coin joined to its corner. */
export default function SheetsUsdcMark() {
  return (
    <div className="hero-mark">
      <svg className="hero-mark-sheet" viewBox="0 0 240 312" aria-hidden="true">
        <path d="M24 0h136l80 80v208a24 24 0 0 1-24 24H24a24 24 0 0 1-24-24V24A24 24 0 0 1 24 0Z" fill="#188038" />
        <path d="M160 0l80 80h-60a20 20 0 0 1-20-20V0Z" fill="#0d5c28" />
        <path fillRule="evenodd" d="M56 128h128a8 8 0 0 1 8 8v112a8 8 0 0 1-8 8H56a8 8 0 0 1-8-8V136a8 8 0 0 1 8-8Zm8 16v24h48v-24Zm64 0v24h48v-24Zm-64 40v16h48v-16Zm64 0v16h48v-16Zm-64 32v24h48v-24Zm64 0v24h48v-24Z" fill="#fff" />
      </svg>
      <div className="hero-mark-coin"><UsdcLogo size={96} /></div>
    </div>
  );
}
