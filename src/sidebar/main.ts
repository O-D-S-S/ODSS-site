// The ODSS sidebar in Google Sheets. apps-script/Sidebar.html holds the markup and loads this from the site.
import {
  buildPayrollTx, checkOnChain, checkSigned, CONFIG, describeTx, errorText, getWalletBalances, isValidAddress, normalizeAmount, parseTx,
  shortAddress, sleep, submitPayroll, validateRows, verifyOnChain, type BuiltTx, type Payment, type Problem,
} from "../shared/payroll.ts";
import { buildCreateVaultTx, buildDepositTx, buildVaultPayTxs, describeVaultTx, getVault, submitSoroban, VAULT, type VaultTx } from "../shared/vault.ts";
import { COIN } from "./coins.ts";
import { sheet } from "./sheet.ts";

const NET = CONFIG.network;

type Mode = "vault" | "wallet";
type Review = { mode: Mode; sheetId: number; payments: Payment[]; problems: Problem[]; total: string; canPay: boolean };

let wallet: string | null = null;
let review: Review | null = null;
let running: Promise<void> | null = null; // the action in progress
let controller: AbortController | null = null; // cancels it
let cancellable = false; // false once a transaction may be on chain

// WalletConnect is the largest part of the sidebar, so it loads on first use.
const wallets = () => import("./wallet.ts");

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const button = (id: string) => $<HTMLButtonElement>(id);
const input = (id: string) => $<HTMLInputElement>(id);
const show = (id: string, on: boolean) => $(id).classList.toggle("hidden", !on);

// ---------- messages ----------

function esc(value: unknown): string {
  const d = document.createElement("div");
  d.textContent = String(value ?? "");
  return d.innerHTML.replace(/"/g, "&quot;");
}

function msg(html: string, kind: "" | "ok" | "error" | "loading" = ""): void {
  $("msg").className = "msg " + (html ? kind : "hidden");
  $("msg").innerHTML = html ? "<span>" + html + "</span>" : "";
}

const working = (text: string) => msg(esc(text), "loading");
const txLink = (hash: string, label: string) => `<a href="${NET.explorerTx}${esc(hash)}" target="_blank">${esc(label)}</a>`;

/** Progress text with a Cancel link. */
function workingWithCancel(text: string): void {
  allowCancel(true);
  msg(esc(text) + ' <a href="#" id="cancelWait">Cancel</a>', "loading");
  $("cancelWait").onclick = (e) => {
    e.preventDefault();
    controller?.abort();
  };
}

/** An error after a transaction was sent: it may still have gone through, so the message links to it. */
class SentError extends Error {
  hash: string;
  constructor(message: string, hash: string) {
    super(message);
    this.hash = hash;
  }
}

function showError(err: unknown): void {
  const check = err instanceof SentError ? " Check " + txLink(err.hash, "this transaction") + " before paying again." : "";
  msg(esc(errorText(err)) + check, "error");
}

// ---------- one action at a time ----------

const isRunning = () => running !== null;

function updateButtons(): void {
  const busy = isRunning();
  for (const id of ["reviewBtn", "createVaultBtn", "depositBtn"]) button(id).disabled = busy;
  button("payBtn").disabled = busy || !review?.canPay;
  // Wallet buttons stay on while a request can still be cancelled: using one cancels it first.
  for (const id of ["connectBtn", "changeBtn", "disconnectBtn"]) button(id).disabled = busy && !cancellable;
}

function allowCancel(on: boolean): void {
  cancellable = on;
  updateButtons();
}

async function run(action: (signal: AbortSignal) => Promise<void>): Promise<void> {
  if (running) {
    if (!cancellable) return;
    controller?.abort();
    await running;
    if (isRunning()) return; // another click got here first
  }
  controller = new AbortController();
  running = action(controller.signal).catch(showError).finally(() => {
    running = null;
    allowCancel(false);
  });
  allowCancel(true);
  await running;
}

/** From here on a transaction may be on chain, so the action can no longer be cancelled. */
function sending(text: string): void {
  allowCancel(false);
  working(text);
}

function clearReview(): void {
  review = null;
  show("review", false);
  updateButtons();
}

// ---------- wallet ----------

function showWallet(): void {
  show("noWallet", !wallet);
  show("hasWallet", !!wallet);
  show("vaultSection", !!wallet);
  show("walletTools", !!wallet);
  $("walletAddr").textContent = wallet ? shortAddress(wallet) : "";
  $("walletAddr").title = wallet ?? "";
}

const amountWith = (code: keyof typeof COIN, value: string) => "<span>" + esc(value) + "</span>" + COIN[code];
const trim = (amount: string) => amount.replace(/\.?0+$/, "");

async function refreshBalance(): Promise<void> {
  const address = wallet;
  if (!address) return;
  $("usdcBal").textContent = "…";
  try {
    const b = await getWalletBalances(address);
    if (address !== wallet) return;
    if (!b.exists) {
      $("usdcBal").textContent = "Not funded";
      $("xlmBal").innerHTML = `<a href="${NET.friendbotUrl}/?addr=${address}" target="_blank">Fund with Friendbot</a>, then refresh.`;
      return;
    }
    if (b.usdc !== null) $("usdcBal").innerHTML = amountWith("USDC", trim(b.usdc));
    else $("usdcBal").textContent = "No USDC trustline";
    const hint = b.usdc === null ? " · add USDC in your wallet"
      : Number(b.usdc) === 0 ? ' · <a href="https://faucet.circle.com" target="_blank">Get test USDC</a>' : "";
    $("xlmBal").innerHTML = amountWith("XLM", trim(b.xlm)) + hint;
  } catch (err) {
    $("usdcBal").textContent = "?";
    msg("Balance unavailable: " + esc(errorText(err)), "error");
  }
}

const connect = () => run(async (signal) => {
  working("Loading WalletConnect…");
  const w = await wallets();
  workingWithCancel("Scan the QR code with your wallet app…");
  const address = await w.connectWallet(signal);
  if (!isValidAddress(address)) throw new Error("The wallet returned an invalid address");
  wallet = (await sheet("saveWallet", address, w.WALLET_ID)).wallet;
  clearReview();
  showWallet();
  msg("");
  await Promise.all([refreshVault(true), refreshBalance()]);
});

const disconnect = () => run(async () => {
  await sheet("saveWallet", null);
  wallet = null;
  clearReview();
  showWallet();
  msg("");
  // Best effort: the saved address is already gone even if WalletConnect can't be reached.
  await wallets().then((w) => w.disconnectWallet()).catch(() => {});
});

// ---------- vault ----------

async function refreshVault(pickDefault = false): Promise<void> {
  const address = wallet;
  if (!address) return;
  for (const id of ["vaultNone", "vaultHas", "vaultForeign"]) show(id, false);
  $("vaultLoading").textContent = "Loading…";
  show("vaultLoading", true);
  try {
    const v = await getVault(address);
    if (address !== wallet) return;
    show("vaultLoading", false);
    if (!v.exists) show("vaultNone", true);
    else if (!v.isOwner) {
      $("vaultForeign").textContent = "Vault owned by " + shortAddress(v.owner) + ".";
      show("vaultForeign", true);
    } else {
      show("vaultHas", true);
      $("vaultAddr").innerHTML = `<a href="https://stellar.expert/explorer/${NET.name}/contract/${v.id}" target="_blank" title="${v.id}">${esc(shortAddress(v.id))}</a>`;
      $("vaultBal").innerHTML = amountWith("USDC", v.balance);
    }
    const usable = v.exists && v.isOwner;
    input("fromVault").disabled = !usable;
    if (!usable) input("fromWallet").checked = true;
    else if (pickDefault) input("fromVault").checked = true;
  } catch (err) {
    $("vaultLoading").textContent = "Could not load: " + errorText(err);
  }
}

/** Checks, signs and sends one vault transaction. Resolves to its hash once it is on chain. */
async function sendVaultTx(owner: string, built: BuiltTx, kind: VaultTx["kind"], label: string, signal: AbortSignal): Promise<string> {
  const w = await wallets();
  // Soroban transactions pass through an RPC server while being prepared, so check what came back.
  if (describeVaultTx(parseTx(built.xdr)).kind !== kind) throw new Error("The prepared vault transaction is not the one requested.");
  allowCancel(true);
  await w.ensureConnected(owner, signal);
  workingWithCancel("Approve " + label + " in your wallet app…");
  const tx = checkSigned(await w.signWithWallet(built.xdr, owner, signal), built.hash, owner);
  sending("Sending to Stellar " + NET.name + "…");
  try {
    return await submitSoroban(tx);
  } catch (err) {
    // The answer may have been lost after the transaction went through: ask Horizon before giving up.
    for (let tries = 0; tries < 4; tries++) {
      await sleep(3000);
      if (await verifyOnChain(built.hash, owner, 1).then(() => true, () => false)) return built.hash;
    }
    throw new SentError(errorText(err) + ".", built.hash);
  }
}

const createVault = () => run(async (signal) => {
  if (!wallet) return;
  working("Preparing…");
  await sendVaultTx(wallet, await buildCreateVaultTx(wallet), "create-vault", "your new vault", signal);
  msg("Vault created.", "ok");
  await refreshVault(true);
});

const deposit = () => run(async (signal) => {
  if (!wallet) return;
  const a = normalizeAmount(input("depositAmt").value);
  if (a.error !== undefined) throw new Error("Deposit: " + a.error);
  working("Preparing…");
  await sendVaultTx(wallet, await buildDepositTx(wallet, a.amount), "vault-deposit", "the deposit", signal);
  input("depositAmt").value = "";
  msg("Deposited " + esc(a.amount) + " USDC.", "ok");
  await Promise.all([refreshVault(), refreshBalance()]);
});

// ---------- review ----------

function renderReview(r: Review): void {
  const rows = r.payments.map((p) =>
    `<tr><td>${p.row}</td><td>${esc(p.name)}<div class="mono" title="${esc(p.address)}">${esc(shortAddress(p.address))}</div></td><td class="num">${esc(p.amount)}</td></tr>`);
  $("payTable").innerHTML = rows.join("") +
    `<tr class="total"><td></td><td>${r.payments.length} rows</td><td class="num">${esc(r.total)} USDC</td></tr>`;
  $("problems").innerHTML = r.problems.map((p) =>
    `<li${p.warning || p.skipped ? ' class="warning"' : ""}>${p.row ? "Row " + p.row + ": " : ""}${esc(p.message)}</li>`).join("");
  $("payBtn").textContent = r.canPay ? "Pay " + r.total + " USDC" : "Pay";
  show("review", true);
}

async function buildReview(owner: string): Promise<Review> {
  const sel = await sheet("getSelectedPayments");
  const mode: Mode = input("fromVault").checked ? "vault" : "wallet";
  const problems: Problem[] = [];
  if (!sel.headerDetected) problems.push({ row: null, warning: true, message: "No header row; read columns " + sel.columns.name + "–" + sel.columns.amount + " as name, address, amount." });
  const rows = sel.rows.filter((r) => {
    const paid = /^paid/i.test(String(r.status ?? ""));
    if (paid) problems.push({ row: r.row, message: "already paid, skipped", skipped: true });
    return !paid;
  });
  const v = validateRows(rows, owner, mode === "vault" ? { maxPayments: VAULT.maxRows, limitLabel: "a vault payroll takes" } : {});
  problems.push(...v.problems);

  if (!v.payments.length) problems.push({ row: null, message: "Nothing to pay." });
  else {
    working("Checking…");
    const [chain, vault] = await Promise.all([checkOnChain(owner, v.payments), mode === "vault" ? getVault(owner) : null]);
    // Paying from the vault, the wallet's own balance doesn't matter; the vault's does.
    problems.push(...chain.problems.filter((p) => !vault || p.row !== null));
    if (vault) {
      if (!vault.exists) problems.push({ row: null, message: "Create a vault first." });
      else if (!vault.isOwner) problems.push({ row: null, message: "This wallet does not own the vault." });
      else if (vault.balanceStroops < v.totalStroops) problems.push({ row: null, message: "Vault has " + vault.balance + " USDC; " + v.total + " needed." });
      const batches = Math.ceil(v.payments.length / VAULT.maxPaymentsPerCall);
      if (batches > 1) problems.push({ row: null, warning: true, message: batches + " approvals (" + VAULT.maxPaymentsPerCall + " rows each)." });
    }
  }
  return { mode, sheetId: sel.sheetId, payments: v.payments, problems, total: v.total, canPay: problems.every((p) => p.warning || p.skipped) };
}

const reviewRows = () => run(async () => {
  if (!wallet) throw new Error("Connect a wallet first.");
  review = null;
  working("Reading selection…");
  review = await buildReview(wallet);
  renderReview(review);
  if (review.canPay) msg("");
  else msg("Fix the rows above.", "error");
});

// ---------- pay ----------

/** Writes the transaction link into the sheet. The payment is already final, so a failure here is only a note. */
async function markPaid(r: Review, payments: Payment[], hash: string): Promise<string> {
  try {
    return (await sheet("markPaid", r.sheetId, payments.map((p) => p.row), hash)).note ?? "";
  } catch (err) {
    return "The payment went through, but the sheet could not be updated (" + errorText(err) + "). Don't pay these rows again.";
  }
}

async function payFromWallet(owner: string, r: Review, signal: AbortSignal): Promise<void> {
  const built = await buildPayrollTx(owner, r.payments);
  if (describeTx(built.xdr).payments.length !== r.payments.length) throw new Error("The transaction does not match the reviewed rows.");
  const w = await wallets();
  await w.ensureConnected(owner, signal);
  workingWithCancel("Approve the payment in your wallet app…");
  const tx = checkSigned(await w.signWithWallet(built.xdr, owner, signal), built.hash, owner);
  sending("Sending to Stellar " + NET.name + "…");
  try {
    await submitPayroll(tx, () => working("Stellar is slow to answer; checking whether the payment went through…"));
  } catch (err) {
    throw new SentError(errorText(err) + ".", built.hash);
  }
  const note = await markPaid(r, r.payments, built.hash);
  msg(`Paid ${r.payments.length} people · ${esc(r.total)} USDC. ${txLink(built.hash, "View")}${note && "<br>" + esc(note)}`, "ok");
}

async function payFromVault(owner: string, r: Review, signal: AbortSignal): Promise<void> {
  const batches = await buildVaultPayTxs(owner, r.payments);
  const links: string[] = [];
  const notes = new Set<string>();
  let paid = 0;
  let failure: unknown;
  for (const [i, b] of batches.entries()) {
    try {
      const label = batches.length > 1 ? "batch " + (i + 1) + " of " + batches.length : "the payment";
      const hash = await sendVaultTx(owner, b, "vault-pay", label, signal);
      // Mark each batch as soon as it lands, so a later failure can't leave paid rows unmarked.
      paid += b.payments.length;
      links.push(txLink(hash, "batch " + (i + 1)));
      notes.add(await markPaid(r, b.payments, hash));
    } catch (err) {
      failure = err;
      break;
    }
  }
  if (failure && !paid) throw failure;
  notes.delete("");
  const extra = [...notes].map((n) => "<br>" + esc(n)).join("");
  if (!failure) {
    msg(`Paid ${paid} people · ${esc(r.total)} USDC. ${links.join(", ")}${extra}`, "ok");
    return;
  }
  const check = failure instanceof SentError ? " Check " + txLink(failure.hash, "the last batch") + " before paying again." : "";
  msg(`Paid ${paid} of ${r.payments.length} people (${links.join(", ")}). Stopped: ${esc(errorText(failure))}${check}${extra}`, "error");
}

const pay = () => run(async (signal) => {
  const r = review;
  if (!wallet || !r?.canPay) return;
  working("Preparing…");
  try {
    await (r.mode === "vault" ? payFromVault : payFromWallet)(wallet, r, signal);
  } catch (err) {
    // Not sent: keep the review so Pay can be tried again. Maybe sent: make them review again.
    if (err instanceof SentError) clearReview();
    throw err;
  }
  clearReview();
  await Promise.all([refreshVault(), refreshBalance()]);
});

// ---------- start ----------

$("connectBtn").onclick = connect;
$("changeBtn").onclick = connect;
$("disconnectBtn").onclick = disconnect;
$("refreshBtn").onclick = () => {
  if (!running) msg("");
  void refreshBalance();
  void refreshVault();
};
$("createVaultBtn").onclick = createVault;
$("depositBtn").onclick = deposit;
$("reviewBtn").onclick = reviewRows;
$("payBtn").onclick = pay;
for (const id of ["fromVault", "fromWallet"]) $(id).onchange = clearReview;

updateButtons();
try {
  wallet = (await sheet("getState")).wallet;
  showWallet();
  await Promise.all([refreshBalance(), refreshVault(true)]);
} catch (err) {
  showError(err);
}
