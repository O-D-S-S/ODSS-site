// The ODSS sidebar in Google Sheets. apps-script/Sidebar.html loads this and sidebar.css from the site.
import "./sidebar.css";
import {
  buildPayrollTx, checkOnChain, checkSigned, CONFIG, describeTx, errorText, getWalletBalances, isValidAddress, normalizeAmount, parseTx,
  shortAddress, sleep, submitPayroll, toStroops, validateRows, verifyOnChain, type BuiltTx, type Payment, type Problem,
} from "../shared/payroll.ts";
import { UPDATED } from "../shared/legal.ts";
import { buildCreateVaultTx, buildDepositTx, buildUpgradeVaultTx, buildVaultPayTxs, buildWithdrawTx, describeVaultTx, getVault, submitSoroban, VAULT, type VaultTx } from "../shared/vault.ts";
import { COIN } from "./coins.ts";
import { sheet, type Selection } from "./sheet.ts";
import { AMOUNT_LOADING, COPY_ICON, DONE_ICON, paymentRow, problemItem, REVIEW_LOADING, SMALL_LOADING, toast, totalRow, VIEW, type MessageKind } from "./view.ts";

const NET = CONFIG.network;

type Mode = "vault" | "wallet";
type Review = { mode: Mode; sheetId: number; vaultVersion: number; payments: Payment[]; problems: Problem[]; total: string; canPay: boolean };

let wallet: string | null = null;
let review: Review | null = null;
let walletUsdc: string | null | undefined; // null: the wallet can't hold USDC yet; undefined: not known
let vaultUsdc: string | undefined;
let running: Promise<void> | null = null; // the action in progress
let controller: AbortController | null = null; // cancels it
let cancellable = false; // false once a transaction may be on chain

// WalletConnect is the largest part of the sidebar, so it loads on first use.
const wallets = () => Promise.race([
  import("./wallet.ts"),
  sleep(60_000).then((): never => {
    throw new Error("WalletConnect is taking too long to load. Check your connection, then reopen this sidebar.");
  }),
]);

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const button = (id: string) => $<HTMLButtonElement>(id);
const input = (id: string) => $<HTMLInputElement>(id);
const show = (id: string, on: boolean) => ($(id).hidden = !on);

// ---------- messages ----------

function esc(value: unknown): string {
  const d = document.createElement("div");
  d.textContent = String(value ?? "");
  return d.innerHTML.replace(/"/g, "&quot;");
}

let msgTimer = 0;
/** Shows a message at the bottom. "info" and "ok" close by themselves unless `keep` is set; errors stay until closed. */
function msg(html: string, kind: MessageKind = "ok", keep = false): void {
  clearTimeout(msgTimer);
  show("msg", !!html);
  $("msg").innerHTML = html ? toast(html, kind) : "";
  const close = document.getElementById("msgClose");
  if (close) close.onclick = () => msg("");
  if (!html || keep || kind === "error" || kind === "loading") return;
  const closeLater = () => (msgTimer = window.setTimeout(() => msg(""), 7000));
  closeLater();
  $("msg").onmouseenter = () => clearTimeout(msgTimer);
  $("msg").onmouseleave = closeLater;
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
  if (controller?.signal.aborted && !(err instanceof SentError)) return msg(esc(errorText(err)), "info");
  const check = err instanceof SentError ? " Check " + txLink(err.hash, "this transaction") + " before trying again." : "";
  msg(esc(errorText(err)) + check, "error");
}

// ---------- one action at a time ----------

const isRunning = () => running !== null;

/** Rows that may be a second payment need the box ticked first. */
const needsConfirm = (r: Review) => r.problems.some((p) => p.confirm);
const confirmed = (r: Review) => !needsConfirm(r) || input("confirmBox").checked;

function updateButtons(): void {
  const busy = isRunning();
  for (const id of ["reviewBtn", "recheckBtn", "createVaultBtn", "updateVaultBtn", "depositBtn", "withdrawBtn"]) button(id).disabled = busy;
  button("payBtn").disabled = busy || !review?.canPay || !confirmed(review);
  // These stay on while a request can still be cancelled: using one cancels it first.
  for (const id of ["connectBtn", "changeBtn", "disconnectBtn", "backBtn"]) button(id).disabled = busy && !cancellable;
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
  $("payTable").innerHTML = "";
  show("mainView", true);
  updateButtons();
}

// ---------- wallet and vault cards ----------

const bothCards = matchMedia("(width > 500px)"); // only in Excel: its pane.css then shows the cards next to each other
function showCard(which: Mode): void {
  $("cards").dataset.card = which;
  for (const name of ["wallet", "vault"] as const) {
    $(name + "Card").inert = name !== which && !bothCards.matches; // the other card can't be used until it is slid in
    $(name + "Dot").ariaCurrent = String(name === which);
  }
}

// ---------- wallet ----------

function showWallet(): void {
  show("walletLoading", false);
  show("noWallet", !wallet);
  show("hasWallet", !!wallet);
  show("moveButtons", !!wallet);
  showCard("wallet");
  show("walletTools", !!wallet);
  $("walletAddr").textContent = wallet ? shortAddress(wallet) : "";
  $("walletAddr").title = wallet ?? "";
}

let copiedTimer = 0;
async function copyAddress(): Promise<void> {
  if (!wallet) return;
  const ok = await copyText(wallet);
  if (!ok) return msg("Could not copy. Your address: " + esc(wallet), "error");
  $("copyBtn").innerHTML = DONE_ICON;
  $("copied").textContent = "Copied";
  clearTimeout(copiedTimer);
  copiedTimer = window.setTimeout(() => {
    $("copyBtn").innerHTML = COPY_ICON;
    $("copied").textContent = "";
  }, 1500);
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Google's frame may not allow the clipboard API; the older way still works there.
    const box = document.createElement("textarea");
    box.value = text;
    box.style.cssText = "position:fixed;opacity:0";
    document.body.append(box);
    box.select();
    const ok = document.execCommand("copy");
    box.remove();
    return ok;
  }
}

const amountWith = (code: keyof typeof COIN, value: string) => "<span>" + esc(value) + "</span>" + COIN[code];
const trim = (amount: string) => (amount.includes(".") ? amount.replace(/\.?0+$/, "") : amount);

async function refreshBalance(): Promise<void> {
  const address = wallet;
  if (!address) return;
  walletUsdc = undefined;
  $("usdcBal").innerHTML = AMOUNT_LOADING;
  $("xlmBal").innerHTML = SMALL_LOADING;
  try {
    const b = await getWalletBalances(address);
    if (address !== wallet) return;
    walletUsdc = b.usdc;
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
    if (address !== wallet) return;
    $("usdcBal").textContent = "?";
    $("xlmBal").textContent = "";
    msg("Balance unavailable: " + esc(errorText(err)), "error");
  }
}

// ---------- terms ----------

const TERMS_KEY = "odss_terms";
const termsFor = (address: string) => address + " " + UPDATED;

// Browser storage can be blocked; then the question is simply asked again next time.
function termsAccepted(address: string): boolean {
  try {
    return localStorage.getItem(TERMS_KEY) === termsFor(address);
  } catch {
    return false;
  }
}

function rememberTerms(address: string | null): void {
  try {
    if (address) localStorage.setItem(TERMS_KEY, termsFor(address));
    else localStorage.removeItem(TERMS_KEY);
  } catch { /* storage is blocked */ }
}

/** Resolves to true once the terms are accepted for `address`. Closing the panel with Esc declines. */
function acceptTerms(address: string): Promise<boolean> {
  if (termsAccepted(address)) return Promise.resolve(true);
  const dialog = $<HTMLDialogElement>("termsPanel");
  return new Promise((resolve) => {
    dialog.returnValue = "";
    dialog.onclose = () => {
      const accepted = dialog.returnValue === "accept";
      if (accepted) rememberTerms(address);
      resolve(accepted);
    };
    dialog.showModal();
  });
}

const DECLINED = "Wallet disconnected. You need to accept the terms to use ODSS.";

const askToScan = () => workingWithCancel("Scan the QR code with your wallet app…");

const connect = () => run(async (signal) => {
  workingWithCancel("Connecting to WalletConnect…");
  const w = await wallets();
  const address = await w.connectWallet(signal, askToScan);
  if (!isValidAddress(address)) throw new Error("The wallet returned an invalid address");
  msg("");
  if (!(await acceptTerms(address))) {
    await forgetWallet();
    return msg(DECLINED, "info");
  }
  wallet = (await sheet("saveWallet", address, w.WALLET_ID)).wallet;
  clearReview();
  showWallet();
  msg("");
  await Promise.all([refreshVault(true), refreshBalance()]);
});

async function forgetWallet(): Promise<void> {
  await sheet("saveWallet", null);
  rememberTerms(null);
  wallet = null;
  clearReview();
  showWallet();
  msg("");
  // Best effort: the saved address is already gone even if WalletConnect can't be reached.
  await wallets().then((w) => w.disconnectWallet()).catch(() => {});
}

const disconnect = () => run(forgetWallet);

// ---------- vault ----------

async function refreshVault(pickDefault = false): Promise<void> {
  const address = wallet;
  if (!address) return;
  for (const id of ["noVault", "updateVaultBtn", "vaultHas", "vaultNote"]) show(id, false);
  show("vaultLoading", true);
  vaultUsdc = undefined;
  try {
    const v = await getVault(address);
    if (address !== wallet) return;
    show("vaultLoading", false);
    if (!v.exists) show("noVault", true);
    else if (!v.isOwner) {
      $("vaultNote").textContent = "Vault owned by " + shortAddress(v.owner) + ".";
      show("vaultNote", true);
    } else {
      show("vaultHas", true);
      show("updateVaultBtn", v.version < VAULT.version);
      vaultUsdc = v.balance;
      $("vaultAddr").innerHTML = `<a href="https://stellar.expert/explorer/${NET.name}/contract/${v.id}" target="_blank" title="${v.id}">${esc(shortAddress(v.id))}</a>`;
      $("vaultBal").innerHTML = amountWith("USDC", v.balance);
    }
    const usable = v.exists && v.isOwner;
    input("fromVault").disabled = !usable;
    if (!usable) input("fromWallet").checked = true;
    else if (pickDefault) input("fromVault").checked = true;
  } catch (err) {
    if (address !== wallet) return;
    show("vaultLoading", false);
    $("vaultNote").textContent = "Could not load the vault. Click Refresh at the top to try again.";
    show("vaultNote", true);
    msg("Vault unavailable: " + esc(errorText(err)), "error");
  }
}

/** Checks, signs and sends one vault transaction. Resolves to its hash once it is on chain. */
async function sendVaultTx(owner: string, built: BuiltTx, kind: VaultTx["kind"], label: string, signal: AbortSignal): Promise<string> {
  const w = await wallets();
  // Soroban transactions pass through an RPC server while being prepared, so check what came back.
  if (describeVaultTx(parseTx(built.xdr)).kind !== kind) throw new Error("The prepared vault transaction is not the one requested.");
  workingWithCancel("Connecting to WalletConnect…");
  await w.ensureConnected(owner, signal, askToScan);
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
  clearReview();
  working("Preparing…");
  await sendVaultTx(wallet, await buildCreateVaultTx(wallet), "create-vault", "your new vault", signal);
  msg("Vault created.", "ok");
  await refreshVault(true);
});

const updateVault = () => run(async (signal) => {
  if (!wallet) return;
  clearReview(); // a review is tied to the vault version it was made with
  working("Preparing…");
  await sendVaultTx(wallet, await buildUpgradeVaultTx(wallet), "vault-upgrade", "the vault update", signal);
  msg("Vault updated.", "ok");
  await refreshVault();
});

// ---------- deposit and withdraw ----------

type Move = "deposit" | "withdraw";
const MOVES = {
  deposit: { title: "Deposit to vault", hint: "From your wallet to your payroll vault.", button: "Deposit", label: "the deposit", done: "Deposited", from: "wallet", build: buildDepositTx, kind: "vault-deposit" },
  withdraw: { title: "Withdraw to wallet", hint: "From your payroll vault back to your wallet.", button: "Withdraw", label: "the withdrawal", done: "Withdrew", from: "vault", build: buildWithdrawTx, kind: "vault-withdraw" },
} as const;

let move: Move = "deposit";
const panel = () => $<HTMLDialogElement>("movePanel");
const available = () => (move === "deposit" ? walletUsdc : vaultUsdc);

function openMove(which: Move): void {
  if (isRunning()) return;
  if (vaultUsdc === undefined) return showCard("vault"); // it says why: loading, no vault yet, or not available
  if (which !== move) input("moveAmt").value = "";
  move = which;
  const text = MOVES[which];
  $("moveTitle").textContent = text.title;
  $("moveHint").textContent = text.hint;
  $("moveSubmit").textContent = text.button;
  $("moveError").textContent = "";
  const max = available();
  $("moveAvailable").textContent = max ? `In your ${text.from}: ${trim(max)} USDC` : "";
  show("moveMax", !!max && Number(max) > 0);
  msg("");
  panel().showModal();
  input("moveAmt").focus();
}

/** What is wrong with the typed amount, or null. */
function moveProblem(): string | null {
  if (walletUsdc === null) return "Your wallet can't hold USDC yet. Add USDC in your wallet app first.";
  const a = normalizeAmount(input("moveAmt").value);
  if (a.error !== undefined) return a.error === "amount is empty" ? "Enter an amount." : a.error[0]!.toUpperCase() + a.error.slice(1) + ".";
  const max = available();
  if (max && a.stroops > toStroops(max)) return `Your ${MOVES[move].from} has only ${trim(max)} USDC.`;
  return null;
}

function submitMove(): void {
  const problem = moveProblem();
  $("moveError").textContent = problem ?? "";
  if (problem) return input("moveAmt").focus();
  const { build, kind, label, done } = MOVES[move];
  const typed = input("moveAmt").value;
  panel().close(); // the QR code and progress messages need the space
  void run(async (signal) => {
    const a = normalizeAmount(typed);
    if (!wallet || a.error !== undefined) return;
    working("Preparing…");
    await sendVaultTx(wallet, await build(wallet, a.amount), kind, label, signal);
    input("moveAmt").value = "";
    msg(done + " " + esc(a.amount) + " USDC.", "ok");
    await Promise.all([refreshVault(), refreshBalance()]);
  });
}

// ---------- review ----------

function renderReview(r: Review): void {
  const rows = r.payments.map((p) => paymentRow(p.row, esc(p.name), esc(p.address), esc(shortAddress(p.address)), esc(p.amount)));
  $("payTable").innerHTML = rows.length ? rows.join("") + totalRow(rows.length, esc(r.total)) : "";
  $("problems").innerHTML = r.problems.map((p) => problemItem((p.row ? "Row " + p.row + ": " : "") + esc(p.message), p.confirm || (!p.warning && !p.skipped))).join("");
  $("reviewTitle").textContent = "Pay from " + r.mode;
  $("payBtn").textContent = r.canPay ? "Pay " + r.total + " USDC" : "Pay";
  input("confirmBox").checked = false;
  show("confirmRow", r.canPay && needsConfirm(r));
  show("payBtn", r.canPay);
  show("recheckBtn", !r.canPay);
  show("mainView", false);
  show("review", true);
}

/** Why a selection has nothing in it to check, or null when it has. */
function emptyReason(sel: Selection): string | null {
  const how = " Highlight the rows of the people to pay, then review again.";
  if (!sel.rows.length) return `No people are selected on the sheet "${sel.sheetName}".` + how;
  const filled = sel.rows.filter((r) => [r.address, r.name, r.amount].some((v) => String(v ?? "").trim() !== ""));
  if (!filled.length) {
    return sel.headerDetected ? "The highlighted rows are empty." + how
      : `Row 1 of the sheet "${sel.sheetName}" needs headers named Name, Wallet address and Amount.`;
  }
  if (filled.every((r) => isPaid(r.status))) return "Every highlighted row is already marked as paid in the ODSS tx column.";
  return null;
}

const isPaid = (status: unknown) => /^paid/i.test(String(status ?? ""));

async function buildReview(owner: string): Promise<Review> {
  const sel = await sheet("getSelectedPayments");
  const empty = emptyReason(sel);
  if (empty) throw new Error(empty);
  const mode: Mode = input("fromVault").checked ? "vault" : "wallet";
  const problems: Problem[] = [];
  let vaultVersion = 0;
  const rows = sel.rows.filter((r) => {
    const paid = isPaid(r.status);
    if (paid) problems.push({ row: r.row, message: "already paid, skipped", skipped: true });
    return !paid;
  });
  const v = validateRows(rows, owner, mode === "vault" ? { maxPayments: VAULT.maxRows, limitLabel: "a vault payroll takes" } : {});
  if (!sel.headerDetected) {
    problems.push(v.payments.length
      ? { row: null, warning: true, message: "No headers found in row 1, so the first three highlighted columns were read as name, address and amount." }
      : { row: null, message: "Row 1 needs headers named Name, Wallet address and Amount. ODSS did not find both an address and an amount header." });
  }
  problems.push(...v.problems);
  const hidden = new Set(rows.filter((r) => r.hidden).map((r) => r.row));
  for (const p of v.payments) {
    const before = sel.paidBefore?.[p.address];
    if (before) {
      const date = /\d{4}-\d{2}-\d{2}/.exec(before.status)?.[0];
      problems.push({ row: p.row, warning: true, confirm: true, message: "this wallet was already paid in row " + before.row + (date ? " on " + date : "") });
    }
    if (hidden.has(p.row)) problems.push({ row: p.row, warning: true, confirm: true, message: "hidden by a filter (still included)" });
  }

  if (v.payments.length) {
    const [chain, vault] = await Promise.all([checkOnChain(owner, v.payments), mode === "vault" ? getVault(owner) : null]);
    // Paying from the vault, the wallet's own balance doesn't matter; the vault's does.
    problems.push(...chain.problems.filter((p) => !vault || p.row !== null));
    if (vault) {
      if (vault.exists) vaultVersion = vault.version;
      if (!vault.exists) problems.push({ row: null, message: "Create a vault first." });
      else if (!vault.isOwner) problems.push({ row: null, message: "This wallet does not own the vault." });
      else if (vault.balanceStroops < v.totalStroops) problems.push({ row: null, message: "Vault has " + vault.balance + " USDC; " + v.total + " needed." });
      const batches = Math.ceil(v.payments.length / VAULT.maxPaymentsPerCall);
      if (batches > 1) problems.push({ row: null, warning: true, message: batches + " approvals (" + VAULT.maxPaymentsPerCall + " rows each)." });
    }
  }
  return { mode, sheetId: sel.sheetId, vaultVersion, payments: v.payments, problems, total: v.total, canPay: problems.every((p) => p.warning || p.skipped) };
}

/** Opens the review screen with placeholders while the rows are read and checked. */
function showReviewLoading(): void {
  $("reviewTitle").textContent = "Pay from " + (input("fromVault").checked ? "vault" : "wallet");
  $("payTable").innerHTML = REVIEW_LOADING;
  $("problems").innerHTML = "";
  for (const id of ["confirmRow", "payBtn", "recheckBtn", "mainView"]) show(id, false);
  show("review", true);
}

const reviewRows = () => run(async (signal) => {
  if (!wallet) throw new Error("Connect a wallet first.");
  msg("");
  review = null;
  showReviewLoading();
  try {
    const r = await buildReview(wallet);
    if (signal.aborted) return; // Back was clicked
    review = r;
    renderReview(r);
    if (!r.canPay) msg("Fix the listed problems in the sheet, then click Check again.", "error");
  } catch (err) {
    if (signal.aborted) return;
    clearReview();
    throw err;
  }
});

const back = () => {
  if (isRunning() && !cancellable) return;
  if (isRunning()) controller?.abort(); // it explains the cancelled request, if there was one
  else msg("");
  clearReview();
};

// ---------- pay ----------

/** Writes the transaction link into the sheet. The payment is already final, so a failure here is only a note. */
async function markPaid(r: Review, payments: Payment[], hash: string): Promise<string> {
  try {
    return (await sheet("markPaid", r.sheetId, payments.map((p) => p.row), hash, payments.map((p) => p.address))).note ?? "";
  } catch (err) {
    return "The payment went through, but the sheet could not be updated (" + errorText(err) + "). Don't pay these rows again.";
  }
}

async function payFromWallet(owner: string, r: Review, signal: AbortSignal): Promise<void> {
  const built = await buildPayrollTx(owner, r.payments);
  if (describeTx(built.xdr).payments.length !== r.payments.length) throw new Error("The transaction does not match the reviewed rows.");
  const w = await wallets();
  workingWithCancel("Connecting to WalletConnect…");
  await w.ensureConnected(owner, signal, askToScan);
  workingWithCancel("Approve the payment in your wallet app…");
  const tx = checkSigned(await w.signWithWallet(built.xdr, owner, signal), built.hash, owner);
  sending("Sending to Stellar " + NET.name + "…");
  try {
    await submitPayroll(tx, () => working("Stellar is slow to answer; checking whether the payment went through…"));
  } catch (err) {
    throw new SentError(errorText(err) + ".", built.hash);
  }
  const note = await markPaid(r, r.payments, built.hash);
  msg(`Paid ${r.payments.length} people · ${esc(r.total)} USDC. ${txLink(built.hash, "View")}${note && "<br>" + esc(note)}`, "ok", !!note);
}

async function payFromVault(owner: string, r: Review, signal: AbortSignal): Promise<void> {
  const batches = await buildVaultPayTxs(owner, r.payments, r.sheetId, r.vaultVersion);
  for (const b of batches) {
    const d = describeVaultTx(parseTx(b.xdr));
    const same = d.kind === "vault-pay" && d.payments.length === b.payments.length
      && d.payments.every((p, i) => p.destination === b.payments[i]!.address && p.amount === b.payments[i]!.amount);
    if (!same) throw new Error("The transaction does not match the reviewed rows.");
  }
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
    msg(`Paid ${paid} people · ${esc(r.total)} USDC. ${links.join(", ")}${extra}`, "ok", !!extra);
    return;
  }
  const check = failure instanceof SentError ? " Check " + txLink(failure.hash, "the last batch") + " before paying again." : "";
  msg(`Paid ${paid} of ${r.payments.length} people (${links.join(", ")}). Stopped: ${esc(errorText(failure))}${check}${extra}`, "error");
}

const pay = () => run(async (signal) => {
  const r = review;
  if (!wallet || !r?.canPay || !confirmed(r)) return;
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

const app = document.getElementById("app");
if (!app) {
  document.body.textContent = "ODSS was updated. Paste the new Sidebar.html into Apps Script, then reopen this sidebar.";
  throw new Error("Sidebar.html is out of date");
}
app.innerHTML = VIEW;
$<HTMLImageElement>("logo").src = new URL(/* @vite-ignore */ "../icon-128.png", import.meta.url).href;

$("connectBtn").onclick = connect;
$("changeBtn").onclick = connect;
$("disconnectBtn").onclick = disconnect;
$("refreshBtn").onclick = () => {
  if (!running) msg("");
  void refreshBalance();
  void refreshVault();
};
$("createVaultBtn").onclick = createVault;
$("updateVaultBtn").onclick = updateVault;
for (const [from, to] of [["wallet", "vault"], ["vault", "wallet"]] as const) {
  $(from + "Dot").onclick = () => showCard(from);
  $(from + "Arrow").onclick = () => {
    showCard(to);
    $(to + "Arrow").focus({ preventScroll: true });
  };
}
bothCards.onchange = () => showCard("wallet");
$("cards").onclick = (e) => {
  // An inert card passes its clicks to the row: in a wide pane, clicking the card beside this one slides it in.
  if (e.target === $("cards") && !bothCards.matches) showCard($("cards").dataset.card === "wallet" ? "vault" : "wallet");
};
$("depositBtn").onclick = () => openMove("deposit");
$("withdrawBtn").onclick = () => openMove("withdraw");
$("moveClose").onclick = () => panel().close();
$("moveMax").onclick = () => {
  input("moveAmt").value = trim(available() ?? "");
  $("moveError").textContent = "";
};
$("moveAmt").oninput = () => ($("moveError").textContent = "");
$("moveForm").onsubmit = (e) => {
  e.preventDefault();
  submitMove();
};
panel().onclick = (e) => {
  if (e.target === panel()) panel().close(); // a click outside the panel
};
$("reviewBtn").onclick = reviewRows;
$("recheckBtn").onclick = reviewRows;
$("backBtn").onclick = back;
$("copyBtn").onclick = copyAddress;
$("payBtn").onclick = pay;
$("confirmBox").onchange = updateButtons;
for (const id of ["fromVault", "fromWallet"]) $(id).onchange = clearReview;

updateButtons();
try {
  wallet = (await sheet("getState")).wallet;
  showWallet();
  if (wallet && !(await acceptTerms(wallet))) {
    await run(forgetWallet);
    msg(DECLINED, "info");
  }
  await Promise.all([refreshBalance(), refreshVault(true)]);
} catch (err) {
  showWallet();
  showError(err);
}
