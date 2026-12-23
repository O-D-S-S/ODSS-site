// The sidebar's markup, styled with Tailwind. main.ts finds the parts by id and shows or hides them with the hidden attribute.
const icon = (paths: string) =>
  `<svg class="size-4" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;

export const COPY_ICON = icon('<rect x="5.5" y="5.5" width="8" height="8" rx="1.5"/><path d="M10.5 5.5V4A1.5 1.5 0 0 0 9 2.5H4A1.5 1.5 0 0 0 2.5 4v5A1.5 1.5 0 0 0 4 10.5h1.5"/>');
export const DONE_ICON = icon('<path d="m3 8.5 3.2 3.2L13 5"/>');

const BUTTON = "h-[34px] rounded-md border px-3 text-[13px] leading-none font-medium";
const PLAIN = `${BUTTON} border-edge bg-white enabled:hover:bg-soft`;
const PRIMARY = `${BUTTON} w-full border-ink bg-ink text-white enabled:hover:bg-[#333]`;
const SMALL = "h-7 rounded-md border border-edge bg-white px-2.5 text-xs leading-none font-medium enabled:hover:bg-soft";
const HEADING = "text-[13px] font-semibold";
const BIG = "mt-0.5 flex items-center gap-1.5 text-2xl leading-tight font-medium tracking-[-0.02em] tabular-nums [&_.coin]:size-5 [&_.coin]:flex-none";
const SUB = "mt-1 flex flex-wrap items-center gap-1 text-xs [&_.coin]:size-3.5 [&_.coin]:flex-none";
const CARD = "min-w-0 rounded-xl bg-ink px-3.5 pt-3.5 pb-3 text-white";
const SEGMENT = "relative cursor-pointer px-3 py-[5px] text-xs font-medium has-checked:bg-ink has-checked:text-white has-disabled:cursor-not-allowed has-disabled:opacity-40 "
  + "has-focus-visible:outline-2 has-focus-visible:-outline-offset-2 has-focus-visible:outline-ink";

// Grey bars in the shape of what is still loading.
const bar = (size: string) => `<span class="block animate-pulse rounded bg-current/15 motion-reduce:animate-none ${size}"></span>`;
export const AMOUNT_LOADING = bar("my-1 h-[22px] w-32");
export const SMALL_LOADING = bar("my-0.5 h-3 w-24");

const tool = (id: string, label: string, paths: string) =>
  `<button id="${id}" class="grid size-7 place-items-center rounded-md enabled:hover:bg-soft" title="${label}" aria-label="${label}">${icon(paths)}</button>`;

const arrow = (id: string, label: string, paths: string) =>
  `<button id="${id}" class="absolute top-2.5 right-2.5 grid size-7 place-items-center rounded-md hover:bg-white/15" title="${label}" aria-label="${label}">${icon(paths)}</button>`;
const dot = (id: string, label: string) =>
  `<button id="${id}" class="group grid size-5 place-items-center" title="${label}" aria-label="${label}"><span class="size-2 rounded-full border border-ink group-aria-[current=true]:bg-ink"></span></button>`;

const moveButton = (id: string, label: string, paths: string) =>
  `<button id="${id}" class="group flex w-16 flex-col items-center gap-1 rounded-md text-xs font-medium"><span class="grid size-10 place-items-center rounded-full border border-edge group-enabled:group-hover:bg-soft">${icon(paths)}</span>${label}</button>`;

export const VIEW = `
<div class="flex min-h-screen flex-col px-3.5 py-3 has-[#msg:not([hidden])]:pb-36">
  <header class="mb-1.5 flex h-7 items-center">
    <span class="flex items-center gap-2 text-[17px] font-extrabold tracking-[-0.01em]"><img id="logo" class="size-[22px] rounded-[5px]" alt="">ODSS</span>
    <div id="walletTools" class="ml-auto flex gap-0.5" hidden>
      ${tool("refreshBtn", "Refresh", '<path d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9"/><path d="M13.5 2.5v3h-3"/>')}
      ${tool("changeBtn", "Change wallet", '<path d="M2.5 5h10M10 2.5 12.5 5 10 7.5"/><path d="M13.5 11h-10M6 8.5 3.5 11 6 13.5"/>')}
      ${tool("disconnectBtn", "Disconnect", '<path d="M6 13.5H3.5a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1H6"/><path d="M10.5 11 13.5 8l-3-3M13.5 8H6"/>')}
    </div>
  </header>

  <section class="py-3.5">
    <div id="walletLoading" class="${CARD}" aria-label="Loading">
      <h2 class="${HEADING} mb-1">Wallet</h2>
      <div class="flex h-6 items-center">${SMALL_LOADING}</div>
      <div class="${BIG}">${AMOUNT_LOADING}</div>
      <div class="${SUB}">${SMALL_LOADING}</div>
    </div>
    <div id="noWallet" hidden>
      <button id="connectBtn" class="${PRIMARY}">Connect wallet</button>
      <p class="${SUB}">Scan with a phone wallet on Testnet.</p>
    </div>
    <div id="hasWallet" hidden>
      <div id="cards" class="grid w-[calc(200%+14px)] grid-cols-2 gap-3.5 transition-transform duration-300 ease-out motion-reduce:transition-none data-[card=vault]:translate-x-[calc(-50%-7px)]">
        <div id="walletCard" class="${CARD} relative [&_.mark]:stroke-ink">
          <h2 class="${HEADING} mb-1">Wallet</h2>
          ${arrow("walletArrow", "Show payroll vault", '<path d="M3 8h10M9 4l4 4-4 4"/>')}
          <div class="flex h-6 items-center gap-1">
            <span id="walletAddr" class="font-mono text-xs"></span>
            <button id="copyBtn" class="grid size-6 place-items-center rounded-md hover:bg-white/15" title="Copy address" aria-label="Copy wallet address">${COPY_ICON}</button>
            <span id="copied" class="text-xs" role="status"></span>
          </div>
          <div id="usdcBal" class="${BIG}">${AMOUNT_LOADING}</div>
          <div id="xlmBal" class="${SUB}">${SMALL_LOADING}</div>
        </div>
        <div id="vaultCard" class="${CARD} relative" inert>
          <h2 class="${HEADING} mb-1">Payroll vault</h2>
          ${arrow("vaultArrow", "Show wallet", '<path d="M13 8H3M7 4 3 8l4 4"/>')}
          <div id="vaultLoading" aria-label="Loading">
            <div class="flex h-6 items-center">${SMALL_LOADING}</div>
            <div class="${BIG}">${AMOUNT_LOADING}</div>
          </div>
          <div id="noVault" hidden>
            <p class="mb-2 text-xs">You don't have a payroll vault yet.</p>
            <button id="createVaultBtn" class="${SMALL} text-ink">Create vault</button>
          </div>
          <div id="vaultHas" hidden>
            <div id="vaultAddr" class="flex h-6 items-center font-mono text-xs"></div>
            <div id="vaultBal" class="${BIG}"></div>
            <button id="updateVaultBtn" class="${SMALL} mt-1.5 text-ink" title="Adds protection against paying the same row twice. Your vault's address and balance stay the same." hidden>Update vault</button>
          </div>
          <div id="vaultNote" class="text-xs" hidden></div>
        </div>
      </div>
      <div class="mt-2 -mb-2 flex justify-center">${dot("walletDot", "Wallet card")}${dot("vaultDot", "Payroll vault card")}</div>
    </div>
  </section>

  <div id="mainView">
    <div id="moveButtons" class="flex justify-center gap-6 pb-3.5" hidden>
      ${moveButton("depositBtn", "Deposit", '<path d="M8 2.5v7M5 6.5l3 3 3-3M2.5 10.5v2a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1v-2"/>')}
      ${moveButton("withdrawBtn", "Withdraw", '<path d="M8 9.5v-7M5 5.5l3-3 3 3M2.5 10.5v2a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1v-2"/>')}
    </div>

    <section class="py-3.5">
      <div class="mb-2.5 flex items-center justify-between">
        <h2 class="${HEADING}">Pay</h2>
        <div class="inline-flex overflow-hidden rounded-md border border-edge" role="radiogroup" aria-label="Pay from">
          <label class="${SEGMENT}" title="Up to 200 rows, 50 per approval"><input type="radio" name="payFrom" value="vault" id="fromVault" class="pointer-events-none absolute opacity-0">Vault</label>
          <label class="${SEGMENT} border-l border-edge" title="Up to 100 rows, one approval"><input type="radio" name="payFrom" value="wallet" id="fromWallet" class="pointer-events-none absolute opacity-0" checked>Wallet</label>
        </div>
      </div>
      <button id="reviewBtn" class="${PLAIN} w-full">Review selected rows</button>
    </section>
  </div>

  <section id="review" class="border-t border-line py-3.5" hidden>
    <div class="flex h-7 items-center justify-between">
      <h2 id="reviewTitle" class="${HEADING}">Review</h2>
      <button id="backBtn" class="${SMALL}">Back</button>
    </div>
    <div class="mt-1 max-h-60 overflow-auto"><table class="w-full text-xs"><tbody id="payTable"></tbody></table></div>
    <ul id="problems" class="mt-2 text-xs"></ul>
    <label id="confirmRow" class="mt-2.5 flex cursor-pointer items-start gap-2 text-xs font-medium" hidden><input type="checkbox" id="confirmBox" class="mt-0.5 size-3.5 flex-none accent-ink">I checked the rows marked ! above and want to pay them.</label>
    <button id="payBtn" class="${PRIMARY} mt-2.5" disabled>Pay</button>
    <button id="recheckBtn" class="${PLAIN} mt-2.5 w-full" hidden>Check again</button>
  </section>

  <footer class="mt-auto pt-3.5 text-center text-[11px]">Stellar Testnet</footer>
</div>
<dialog id="movePanel" class="slide-up fixed inset-x-0 top-auto bottom-0 m-0 w-full max-w-none rounded-t-2xl bg-white text-ink" aria-labelledby="moveTitle">
  <form id="moveForm" class="px-4 pt-3.5 pb-4" novalidate>
    <div class="flex h-7 items-center justify-between">
      <h2 id="moveTitle" class="text-[15px] font-semibold"></h2>
      <button type="button" id="moveClose" class="-mr-1 grid size-7 place-items-center rounded-md hover:bg-soft" title="Close" aria-label="Close">${icon('<path d="m4 4 8 8M12 4l-8 8"/>')}</button>
    </div>
    <p id="moveHint" class="mt-0.5 text-xs"></p>
    <div class="mt-3 flex h-11 items-center rounded-lg border border-edge pr-1.5 pl-3 focus-within:border-ink">
      <input id="moveAmt" class="min-w-0 flex-1 text-lg font-medium tabular-nums outline-none" placeholder="0" aria-label="Amount in USDC" aria-describedby="moveError" inputmode="decimal" autocomplete="off">
      <button type="button" id="moveMax" class="h-7 rounded-md bg-soft px-2.5 text-xs font-medium hover:bg-line">Max</button>
    </div>
    <p id="moveAvailable" class="mt-1.5 text-xs tabular-nums"></p>
    <p id="moveError" class="mt-1.5 text-xs font-medium" role="alert"></p>
    <button id="moveSubmit" class="${PRIMARY} mt-3 h-10"></button>
  </form>
</dialog>
<dialog id="termsPanel" class="slide-up fixed inset-x-0 top-auto bottom-0 m-0 w-full max-w-none rounded-t-2xl bg-white text-ink" aria-labelledby="termsTitle">
  <form method="dialog" class="px-4 pt-3.5 pb-4">
    <h2 id="termsTitle" class="text-[15px] font-semibold">Accept the terms to continue</h2>
    <p class="mt-1.5 text-xs">Please read the <a href="https://odss.beaconmcu.space/terms" target="_blank" rel="noreferrer">terms of service</a> and <a href="https://odss.beaconmcu.space/privacy" target="_blank" rel="noreferrer">privacy policy</a>. By clicking Accept, you agree to the terms and confirm you have read the privacy policy.</p>
    <button value="accept" class="${PRIMARY} mt-3 h-10">Accept and continue</button>
    <button value="decline" class="${PLAIN} mt-1.5 h-10 w-full">Decline and disconnect</button>
  </form>
</dialog>
<div id="msg" class="fixed inset-x-3 bottom-3 z-10" role="status" hidden></div>`;

// ---------- parts that main.ts fills in ----------

const MESSAGE = "flex max-h-[60vh] items-start gap-2 overflow-auto rounded-md border px-2.5 py-[9px] text-xs shadow-lg before:flex-none ";
const MESSAGE_CLASS = {
  loading: MESSAGE + "border-line bg-soft before:mt-0.5 before:size-[11px] before:animate-spin before:rounded-full before:border-2 before:border-ink before:border-r-transparent",
  info: MESSAGE + "border-ink bg-white before:font-bold before:content-['–']",
  ok: MESSAGE + "border-ink bg-white before:font-bold before:content-['✓']",
  error: MESSAGE + "border-ink bg-white border-l-[3px] before:font-bold before:content-['!']",
};

export type MessageKind = keyof typeof MESSAGE_CLASS;
/** The message at the bottom of the sidebar. Progress has no close button: it goes away by itself. */
export const toast = (html: string, kind: MessageKind) =>
  `<div class="${MESSAGE_CLASS[kind]}"><span class="min-w-0 flex-1 wrap-anywhere">${html}</span>`
  + (kind === "loading" ? "" : `<button id="msgClose" class="-my-1 -mr-1 grid size-6 flex-none place-items-center rounded-md hover:bg-soft" title="Close" aria-label="Close message">${icon('<path d="m4 4 8 8M12 4l-8 8"/>')}</button>`)
  + "</div>";

const CELL = "px-0.5 py-[5px] align-top";
/** One payment. The values must already be escaped. */
export const paymentRow = (row: number, name: string, address: string, short: string, amount: string) =>
  `<tr class="border-b border-line last:border-0"><td class="${CELL} w-6">${row}</td><td class="${CELL}">${name}<div class="font-mono text-[11px]" title="${address}">${short}</div></td>`
  + `<td class="${CELL} text-right whitespace-nowrap tabular-nums">${amount}</td></tr>`;
export const totalRow = (count: number, total: string) =>
  `<tr class="border-t border-ink font-semibold"><td class="${CELL}"></td><td class="${CELL}">${count} ${count === 1 ? "row" : "rows"}</td><td class="${CELL} text-right whitespace-nowrap tabular-nums">${total} USDC</td></tr>`;
export const problemItem = (text: string, serious: boolean) =>
  `<li class="relative py-0.5 pl-3.5 before:absolute before:left-0 ${serious ? "before:font-bold before:content-['!']" : "before:content-['–']"}">${text}</li>`;
export const REVIEW_LOADING = `<tr class="border-b border-line last:border-0"><td class="${CELL} w-6">${bar("my-0.5 h-3 w-3")}</td><td class="${CELL}">${bar("my-0.5 h-3 w-24")}${bar("mt-1.5 mb-0.5 h-2.5 w-20")}</td>`
  .concat(`<td class="${CELL}">${bar("my-0.5 ml-auto h-3 w-10")}</td></tr>`).repeat(3);
