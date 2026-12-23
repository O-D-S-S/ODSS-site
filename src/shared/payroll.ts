// Shared payroll logic: amounts, row checks, Horizon reads, and building and checking transactions.
// Used by the sidebar (src/sidebar) and the Node test scripts (scripts/).
import * as S from "@stellar/stellar-sdk";

export const CONFIG = {
  network: {
    name: "testnet",
    horizonUrl: "https://horizon-testnet.stellar.org",
    passphrase: "Test SDF Network ; September 2015",
    friendbotUrl: "https://friendbot.stellar.org",
    explorerTx: "https://stellar.expert/explorer/testnet/tx/",
    // Circle's testnet USDC (get some at https://faucet.circle.com, pick Stellar Testnet).
    usdc: { code: "USDC", issuer: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5" },
  },
  maxPaymentsPerTx: 100, // Stellar's hard limit on operations in one transaction
  txTimeoutSeconds: 600, // the signer has 10 minutes to approve before the tx expires
  baseFeeStroops: 1000, // per operation; only the going rate is charged
  memo: "ODSS payroll",
};

export type SheetRow = { row: number; name?: unknown; address?: unknown; amount?: unknown };
export type Payment = { row: number; name: string; address: string; amount: string };
export type Problem = { row: number | null; message: string; warning?: boolean; skipped?: boolean; confirm?: boolean };
export type Balances = { exists: boolean; xlm: string; usdc: string | null; hasTrustline: boolean };
export type BuiltTx = { xdr: string; hash: string };
export type Validated = { payments: Payment[]; problems: Problem[]; totalStroops: bigint; total: string };

type Account = Awaited<ReturnType<S.Horizon.Server["loadAccount"]>>;
type HorizonError = {
  message?: string;
  response?: { status?: number; data?: { extras?: { result_codes?: { transaction?: string; operations?: string[] } } } };
};

const STROOPS = 10000000n;

export const horizon = (): S.Horizon.Server => new S.Horizon.Server(CONFIG.network.horizonUrl);
export const usdcAsset = (): S.Asset => new S.Asset(CONFIG.network.usdc.code, CONFIG.network.usdc.issuer);
export const errorStatus = (err: unknown): number | undefined => (err as HorizonError | null)?.response?.status;
export const errorText = (err: unknown): string => (err as HorizonError | null)?.message || String(err);
export const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

// ---------- amounts (exact, in stroops) ----------

export function toStroops(amount: string): bigint {
  const m = /^(\d+)(?:\.(\d{1,7}))?$/.exec(amount);
  if (!m) throw new Error("bad amount " + amount);
  return BigInt(m[1]!) * STROOPS + BigInt((m[2] ?? "").padEnd(7, "0"));
}

export function fromStroops(stroops: bigint): string {
  const v = stroops < 0n ? -stroops : stroops;
  const frac = (v % STROOPS).toString().padStart(7, "0").replace(/0+$/, "");
  return (stroops < 0n ? "-" : "") + (v / STROOPS).toString() + (frac ? "." + frac : "");
}

/** Turns a cell value into a Stellar amount string, or returns { error }. */
export function normalizeAmount(value: unknown): { amount: string; stroops: bigint; error?: undefined } | { error: string } {
  let s: string;
  if (typeof value === "number") {
    if (!isFinite(value)) return { error: "amount is not a number" };
    s = value.toFixed(7);
  } else {
    s = String(value ?? "").trim().replace(/^\$/, "").replace(/USDC$/i, "").trim();
    // Commas and spaces only as thousands separators: "1,5" may mean 1.5, so never read it as 15.
    if (/^\d{1,3}([,\s]\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/[,\s]/g, "");
    else if (/\d[,\s]/.test(s)) return { error: "amount '" + value + "' is unclear; write it like 1250.50" };
  }
  if (s === "") return { error: "amount is empty" };
  if (!/^\d+(\.\d+)?$/.test(s)) return { error: "amount '" + value + "' is not a positive number" };
  const [whole = "0", decimals = ""] = s.split(".");
  const frac = decimals.replace(/0+$/, "");
  if (frac.length > 7) return { error: "amount has more than 7 decimal places" };
  const amount = whole.replace(/^0+(?=\d)/, "") + (frac ? "." + frac : "");
  const stroops = toStroops(amount);
  if (stroops <= 0n) return { error: "amount must be greater than 0" };
  if (stroops > 9223372036854775807n) return { error: "amount is too large" };
  return { amount, stroops };
}

export const isValidAddress = (address: unknown): address is string =>
  typeof address === "string" && S.StrKey.isValidEd25519PublicKey(address);

export const shortAddress = (a: string): string => (a.length > 12 ? a.slice(0, 5) + "…" + a.slice(-5) : a);

// ---------- validation of sheet rows ----------

/** Local checks on rows straight from the sheet; see checkOnChain for the Horizon checks. */
export function validateRows(rows: SheetRow[], payerAddress?: string, opts: { maxPayments?: number; limitLabel?: string } = {}): Validated {
  const maxPayments = opts.maxPayments ?? CONFIG.maxPaymentsPerTx;
  const payments: Payment[] = [];
  const problems: Problem[] = [];
  const seen = new Map<string, number>();
  let total = 0n;
  for (const r of rows) {
    const address = String(r.address ?? "").trim();
    const name = String(r.name ?? "").trim();
    if (!address && !name && (r.amount === "" || r.amount == null)) continue; // blank row
    if (!isValidAddress(address)) {
      problems.push({ row: r.row, message: "'" + (address || "(empty)") + "' is not a Stellar G... address" });
      continue;
    }
    if (payerAddress && address === payerAddress) {
      problems.push({ row: r.row, message: "pays the connected wallet itself" });
      continue;
    }
    const a = normalizeAmount(r.amount);
    if (a.error !== undefined) {
      problems.push({ row: r.row, message: a.error });
      continue;
    }
    const first = seen.get(address);
    if (first !== undefined) problems.push({ row: r.row, message: "same address as row " + first + " (still included)", warning: true, confirm: true });
    else seen.set(address, r.row);
    total += a.stroops;
    payments.push({ row: r.row, name, address, amount: a.amount });
  }
  if (payments.length > maxPayments) {
    problems.push({ row: null, message: payments.length + " payments selected; " + (opts.limitLabel ?? "one Stellar transaction holds") + " at most " + maxPayments });
  }
  return { payments, problems, totalStroops: total, total: fromStroops(total) };
}

// ---------- Horizon reads ----------

function findBalance(account: Account, asset: S.Asset): { balance: string; limit: string | null; authorized: boolean } | null {
  for (const b of account.balances) {
    if (asset.isNative()) {
      if (b.asset_type === "native") return { balance: b.balance, limit: null, authorized: true };
    } else if ("asset_code" in b && b.asset_code === asset.getCode() && b.asset_issuer === asset.getIssuer()) {
      return { balance: b.balance, limit: b.limit, authorized: b.is_authorized !== false };
    }
  }
  return null;
}

export async function getWalletBalances(address: string, asset: S.Asset = usdcAsset()): Promise<Balances> {
  try {
    const account = await horizon().loadAccount(address);
    const token = findBalance(account, asset);
    return { exists: true, xlm: findBalance(account, S.Asset.native())?.balance ?? "0", usdc: token?.balance ?? null, hasTrustline: !!token };
  } catch (err) {
    if (errorStatus(err) === 404) return { exists: false, xlm: "0", usdc: null, hasTrustline: false };
    throw err;
  }
}

async function eachLimit<T>(items: T[], limit: number, fn: (item: T) => Promise<void>): Promise<void> {
  const queue = [...items];
  const worker = async () => {
    for (let item = queue.shift(); item !== undefined; item = queue.shift()) await fn(item);
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}

/** Checks the payer can afford the batch and every destination can receive the asset. */
export async function checkOnChain(
  payerAddress: string,
  payments: Pick<Payment, "row" | "address" | "amount">[],
  asset: S.Asset = usdcAsset(),
): Promise<{ problems: Problem[]; payer: Balances }> {
  const server = horizon();
  const problems: Problem[] = [];
  const total = payments.reduce((t, p) => t + toStroops(p.amount), 0n);
  const code = asset.getCode();

  const checkPayer = async () => {
    const bal = await getWalletBalances(payerAddress, asset);
    if (!bal.exists) problems.push({ row: null, message: "the connected wallet is not funded on " + CONFIG.network.name });
    else if (!asset.isNative() && !bal.hasTrustline) problems.push({ row: null, message: "the connected wallet has no " + code + " trustline" });
    else {
      const have = toStroops(asset.isNative() ? bal.xlm : bal.usdc!);
      if (have < total) problems.push({ row: null, message: "balance " + fromStroops(have) + " " + code + " is less than the total " + fromStroops(total) });
    }
    return bal;
  };

  const byAddress = Map.groupBy(payments, (p) => p.address);
  const checkDestination = async ([address, rows]: [string, typeof payments]) => {
    const flag = (message: string) => rows.forEach((p) => problems.push({ row: p.row, message }));
    try {
      const account = await server.loadAccount(address);
      if (asset.isNative()) return;
      const b = findBalance(account, asset);
      const incoming = rows.reduce((t, p) => t + toStroops(p.amount), 0n);
      if (!b) flag("wallet has no " + code + " trustline, so it cannot receive " + code);
      else if (!b.authorized) flag("wallet is not authorized to hold " + code);
      else if (b.limit !== null && toStroops(b.balance) + incoming > toStroops(b.limit)) flag("payment would exceed the wallet's trustline limit");
    } catch (err) {
      if (errorStatus(err) !== 404) flag("could not check wallet: " + errorText(err));
      else flag(asset.isNative() ? "account does not exist yet (needs at least 1 XLM to create)" : "account does not exist on " + CONFIG.network.name);
    }
  };

  const [payer] = await Promise.all([checkPayer(), eachLimit([...byAddress], 8, checkDestination)]);
  return { problems, payer };
}

// ---------- transaction ----------

/** Builds the unsigned payroll transaction. */
export async function buildPayrollTx(
  payerAddress: string,
  payments: Pick<Payment, "address" | "amount">[],
  opts: { asset?: S.Asset } = {},
): Promise<BuiltTx> {
  if (!payments.length) throw new Error("nothing to pay");
  if (payments.length > CONFIG.maxPaymentsPerTx) throw new Error("at most " + CONFIG.maxPaymentsPerTx + " payments per transaction");
  const asset = opts.asset ?? usdcAsset();
  const account = await horizon().loadAccount(payerAddress);
  const b = new S.TransactionBuilder(account, { fee: String(CONFIG.baseFeeStroops), networkPassphrase: CONFIG.network.passphrase });
  for (const p of payments) b.addOperation(S.Operation.payment({ destination: p.address, asset, amount: p.amount }));
  const tx = b.addMemo(S.Memo.text(CONFIG.memo)).setTimeout(CONFIG.txTimeoutSeconds).build();
  return { xdr: tx.toXDR(), hash: txHash(tx) };
}

/** Parses a transaction; fee-bump envelopes are refused. */
export function parseTx(xdr: string): S.Transaction {
  const tx = S.TransactionBuilder.fromXDR(xdr, CONFIG.network.passphrase);
  if (tx instanceof S.FeeBumpTransaction) throw new Error("fee-bump transactions are not supported");
  return tx;
}

/** Decodes a payroll transaction. Throws if it holds anything other than payments from its own account. */
export function describeTx(xdr: string) {
  const tx = parseTx(xdr);
  const totals = new Map<string, { code: string; stroops: bigint }>();
  const payments = tx.operations.map((op, i) => {
    if (op.type !== "payment") throw new Error("operation " + (i + 1) + " is " + op.type + ", not a payment");
    if (op.source && op.source !== tx.source) throw new Error("operation " + (i + 1) + " spends from another account");
    const code = op.asset.isNative() ? "XLM" : op.asset.getCode();
    const issuer = op.asset.isNative() ? null : op.asset.getIssuer();
    const t = totals.get(code + ":" + issuer) ?? { code, stroops: 0n };
    t.stroops += toStroops(op.amount);
    totals.set(code + ":" + issuer, t);
    return { destination: op.destination, amount: op.amount, code, issuer };
  });
  return {
    source: tx.source,
    hash: txHash(tx),
    memo: tx.memo.type === "text" ? memoText(tx.memo.value) : null,
    payments,
    totals: [...totals.values()].map((t) => ({ code: t.code, amount: fromStroops(t.stroops) })),
  };
}

function memoText(value: unknown): string {
  if (typeof value === "string") return value;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(value as Uint8Array);
  } catch {
    return "(binary memo)";
  }
}

export const bytesToHex = (bytes: Uint8Array): string => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
export const txHash = (tx: S.Transaction): string => bytesToHex(tx.hash());

/** True if `tx` carries a valid signature by `address` over its hash on the configured network. */
export function isSignedBy(tx: S.Transaction, address: string): boolean {
  const key = S.Keypair.fromPublicKey(address);
  const hash = tx.hash();
  return tx.signatures.some((d) => {
    try {
      return key.verify(hash, d.signature);
    } catch {
      return false;
    }
  });
}

/** Parses the wallet's answer and checks it is the exact transaction we built, signed by `source` for Testnet. */
export function checkSigned(signedXdr: string, hash: string, source: string): S.Transaction {
  const tx = parseTx(signedXdr);
  if (txHash(tx) !== hash) throw new Error("The wallet changed the transaction while signing; not sending it.");
  if (!isSignedBy(tx, source)) throw new Error("The wallet's signature is not valid for this Testnet transaction (is the wallet on Testnet?). Nothing was sent.");
  return tx;
}

/** Confirms on Horizon that `hash` is a successful transaction from `source` with `operations` operations. */
export async function verifyOnChain(hash: string, source: string, operations: number) {
  const t = await horizon().transactions().transaction(hash).call();
  if (!t.successful) throw new Error("transaction failed on chain");
  if (t.source_account !== source) throw new Error("transaction came from a different account");
  if (Number(t.operation_count) !== operations) throw new Error("operation count does not match");
  return t;
}

export function horizonErrorMessage(err: unknown): string {
  const codes = (err as HorizonError | null)?.response?.data?.extras?.result_codes;
  if (!codes) return errorText(err);
  const ops = (codes.operations ?? []).flatMap((c, i) => (c === "op_success" ? [] : ["payment " + (i + 1) + ": " + c]));
  return "Stellar rejected the transaction (" + codes.transaction + ")" + (ops.length ? ": " + ops.join(", ") : "");
}

/** Sends a signed payroll transaction. After a timeout it looks for the payment on chain before giving up. */
export async function submitPayroll(tx: S.Transaction, onSlow: () => void = () => {}): Promise<string> {
  const hash = txHash(tx);
  try {
    return (await horizon().submitTransaction(tx)).hash;
  } catch (err) {
    const status = errorStatus(err);
    if (status && status !== 504) throw new Error(horizonErrorMessage(err));
    onSlow();
    const until = Date.now() + 60_000;
    for (;;) {
      try {
        await verifyOnChain(hash, tx.source, tx.operations.length);
        return hash;
      } catch (e) {
        if (Date.now() >= until || (errorStatus(e) && errorStatus(e) !== 404)) throw new Error(horizonErrorMessage(err));
        await sleep(3000);
      }
    }
  }
}
