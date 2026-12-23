// Payroll vault client (Soroban). One vault per wallet: every wallet deploys the same Wasm with the same salt,
// so its vault address is derived from the wallet address alone and a second vault is impossible.
import * as S from "@stellar/stellar-sdk";
import { bytesToHex, CONFIG, errorText, fromStroops, horizon, normalizeAmount, sleep, toStroops, txHash, type BuiltTx, type Payment } from "./payroll.ts";

export const VAULT = {
  rpcUrl: "https://soroban-testnet.stellar.org",
  // payroll-vault v2, uploaded to testnet (contracts/payroll-vault).
  wasmHash: "aa0cc26df17845140f32b33987d79c1c8b03c5dab062736b181bbb7c329ffd6c",
  version: 2, // what that code's version() returns; pay_once exists from 2 on
  saltLabel: "odss-payroll-vault", // the deploy salt is sha256 of this
  // Testnet USDC's Stellar Asset Contract (Circle's issuer GBBD47…LFLA5).
  tokenId: "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA",
  maxPaymentsPerCall: 50, // must match MAX_PAYMENTS in the contract
  maxFeeStroops: 50_000_000n, // 5 XLM; a full 50-row payment costs about 0.04
  maxRows: 200, // at most 4 vault calls (4 wallet approvals) per payroll run
};

export type Vault =
  | { id: string; exists: false }
  | { id: string; exists: true; owner: string; isOwner: boolean; version: number; balanceStroops: bigint; balance: string };

export type VaultBatch = BuiltTx & { payments: Payment[]; batch: number };

export type VaultTx =
  | { kind: "create-vault"; source: string; vaultId: string }
  | { kind: "vault-upgrade"; source: string; vaultId: string }
  | { kind: "vault-deposit"; source: string; vaultId: string; amount: string }
  | { kind: "vault-withdraw"; source: string; vaultId: string; amount: string }
  | { kind: "vault-pay"; source: string; vaultId: string; batch: string; payments: { destination: string; amount: string }[]; total: string };

const rpc = () => new S.rpc.Server(VAULT.rpcUrl);
const utf8 = (text: string) => new TextEncoder().encode(text);
const hexToBytes = (hex: string) => Uint8Array.from(hex.match(/../g)!, (h) => parseInt(h, 16));
const saltBytes = () => S.hash(utf8(VAULT.saltLabel));
const i128 = (stroops: bigint) => S.nativeToScVal(stroops, { type: "i128" });

/** The vault address a wallet gets when it creates its vault. */
export function vaultIdFor(owner: string): string {
  const preimage = S.xdr.HashIdPreimage.envelopeTypeContractId(
    new S.xdr.HashIdPreimageContractId({
      networkId: S.hash(utf8(CONFIG.network.passphrase)),
      contractIdPreimage: S.xdr.ContractIdPreimage.contractIdPreimageFromAddress(
        new S.xdr.ContractIdPreimageFromAddress({ address: new S.Address(owner).toScAddress(), salt: saltBytes() }),
      ),
    }),
  );
  return S.StrKey.encodeContract(S.hash(preimage.toXDR()));
}

async function vaultExists(vaultId: string): Promise<boolean> {
  const { entries } = await rpc().getLedgerEntries(new S.Contract(vaultId).getFootprint()); // the contract instance entry
  return entries.length > 0;
}

/** Read-only call through simulation. */
async function read(vaultId: string, fn: string, caller: string): Promise<unknown> {
  const tx = new S.TransactionBuilder(new S.Account(caller, "0"), { fee: "100", networkPassphrase: CONFIG.network.passphrase })
    .addOperation(new S.Contract(vaultId).call(fn))
    .setTimeout(30)
    .build();
  const sim = await rpc().simulateTransaction(tx);
  if (S.rpc.Api.isSimulationError(sim)) throw new Error("vault " + fn + "() failed: " + sim.error);
  if (!sim.result) throw new Error("vault " + fn + "() returned nothing");
  return S.scValToNative(sim.result.retval);
}

export async function getVault(wallet: string): Promise<Vault> {
  const id = vaultIdFor(wallet);
  if (!(await vaultExists(id))) return { id, exists: false };
  const [owner, version, balance] = await Promise.all([read(id, "owner", wallet), read(id, "version", wallet), read(id, "balance", wallet)]);
  const balanceStroops = BigInt(balance as bigint);
  return { id, exists: true, owner: String(owner), isOwner: owner === wallet, version: Number(version), balanceStroops, balance: fromStroops(balanceStroops) };
}

const CONTRACT_ERRORS: Record<string, string> = {
  1: "no payments", 2: "too many payments in one call", 3: "an amount is not positive",
  4: "the vault balance is too low", 5: "no pending owner", 6: "a row pays the vault itself",
  7: "a row was already paid from this vault in the last 20 hours, so nothing was sent",
};

function simErrorMessage(err: unknown): string {
  const msg = errorText(err);
  const code = /Error\(Contract, #(\d+)\)/.exec(msg)?.[1];
  if (code && CONTRACT_ERRORS[code]) return "Vault refused: " + CONTRACT_ERRORS[code];
  if (/Error\(Auth, InvalidAction\)|require_auth/.test(msg)) return "Vault refused: only the vault owner can do this";
  return "Vault call failed: " + msg.split("\n")[0];
}

type Account = ConstructorParameters<typeof S.TransactionBuilder>[0];
type Operation = Parameters<S.TransactionBuilder["addOperation"]>[0];

async function prepare(wallet: string, op: Operation, account?: Account): Promise<BuiltTx> {
  const source = account ?? (await horizon().loadAccount(wallet));
  const tx = new S.TransactionBuilder(source, { fee: String(CONFIG.baseFeeStroops), networkPassphrase: CONFIG.network.passphrase })
    .addOperation(op)
    .setTimeout(CONFIG.txTimeoutSeconds)
    .build();
  try {
    const prepared = await rpc().prepareTransaction(tx);
    // The RPC server sets the resource fee, so don't accept just any amount.
    if (BigInt(prepared.fee) <= VAULT.maxFeeStroops) return { xdr: prepared.toXDR(), hash: txHash(prepared as S.Transaction) };
  } catch (err) {
    throw new Error(simErrorMessage(err));
  }
  throw new Error("The network fee is unusually high, so nothing was sent. Try again later.");
}

/** Transaction that deploys the wallet's vault, owned by the wallet. */
export function buildCreateVaultTx(wallet: string, wasmHash: string = VAULT.wasmHash): Promise<BuiltTx> {
  return prepare(wallet, S.Operation.createCustomContract({
    address: new S.Address(wallet),
    wasmHash: hexToBytes(wasmHash),
    salt: saltBytes(),
    constructorArgs: [new S.Address(wallet).toScVal(), new S.Address(VAULT.tokenId).toScVal()],
  }));
}

/** Moves the wallet's own vault to the current ODSS code. Its address, owner and balance stay. */
export function buildUpgradeVaultTx(wallet: string): Promise<BuiltTx> {
  return prepare(wallet, new S.Contract(vaultIdFor(wallet)).call("upgrade", S.xdr.ScVal.scvBytes(hexToBytes(VAULT.wasmHash) as never)));
}

export async function buildDepositTx(wallet: string, amount: string): Promise<BuiltTx> {
  const a = normalizeAmount(amount);
  if (a.error !== undefined) throw new Error(a.error);
  return prepare(wallet, new S.Contract(vaultIdFor(wallet)).call("deposit", new S.Address(wallet).toScVal(), i128(a.stroops)));
}

/** Takes USDC out of the wallet's own vault, back to that wallet. The contract allows only the owner. */
export async function buildWithdrawTx(wallet: string, amount: string): Promise<BuiltTx> {
  const a = normalizeAmount(amount);
  if (a.error !== undefined) throw new Error(a.error);
  return prepare(wallet, new S.Contract(vaultIdFor(wallet)).call("withdraw", new S.Address(wallet).toScVal(), i128(a.stroops)));
}

function paymentsScVal(payments: Pick<Payment, "address" | "amount">[]): S.xdr.ScVal {
  // Soroban structs are maps with symbol keys in sorted order.
  return S.xdr.ScVal.scvVec(payments.map((p) => S.xdr.ScVal.scvMap([
    new S.xdr.ScMapEntry({ key: S.xdr.ScVal.scvSymbol("amount"), val: i128(toStroops(p.amount)) }),
    new S.xdr.ScMapEntry({ key: S.xdr.ScVal.scvSymbol("to"), val: new S.Address(p.address).toScVal() }),
  ])));
}

/** Identifies one payment of one row, so the vault can refuse to pay it twice. */
const rowId = (sheetId: number, p: Payment): Uint8Array => S.hash(utf8([sheetId, p.row, p.address, p.amount].join("|")) as never);

function rowPaymentsScVal(sheetId: number, payments: Payment[]): S.xdr.ScVal {
  return S.xdr.ScVal.scvVec(payments.map((p) => S.xdr.ScVal.scvMap([
    new S.xdr.ScMapEntry({ key: S.xdr.ScVal.scvSymbol("amount"), val: i128(toStroops(p.amount)) }),
    new S.xdr.ScMapEntry({ key: S.xdr.ScVal.scvSymbol("id"), val: S.xdr.ScVal.scvBytes(rowId(sheetId, p) as never) }),
    new S.xdr.ScMapEntry({ key: S.xdr.ScVal.scvSymbol("to"), val: new S.Address(p.address).toScVal() }),
  ])));
}

/**
 * Splits payments into calls of at most 50 rows, one transaction each, with consecutive sequence numbers.
 * Vaults from version 2 on refuse a row they paid in the last 20 hours; older ones have only pay().
 */
export async function buildVaultPayTxs(wallet: string, payments: Payment[], sheetId: number, vaultVersion: number): Promise<VaultBatch[]> {
  if (!payments.length) throw new Error("nothing to pay");
  if (payments.length > VAULT.maxRows) throw new Error("at most " + VAULT.maxRows + " rows per vault payroll");
  const base = Math.floor(Date.now() / 1000) * 100;
  const vault = new S.Contract(vaultIdFor(wallet));
  const account = await horizon().loadAccount(wallet);
  const out: VaultBatch[] = [];
  for (let i = 0; i < payments.length; i += VAULT.maxPaymentsPerCall) {
    const chunk = payments.slice(i, i + VAULT.maxPaymentsPerCall);
    const batch = base + out.length;
    const id = S.nativeToScVal(BigInt(batch), { type: "u64" });
    const op = vaultVersion >= 2 ? vault.call("pay_once", rowPaymentsScVal(sheetId, chunk), id) : vault.call("pay", paymentsScVal(chunk), id);
    out.push({ ...(await prepare(wallet, op, account)), payments: chunk, batch });
  }
  return out;
}

// ---------- checking a vault transaction before it is signed ----------

const addrOf = (scAddress: S.xdr.ScAddress) => S.Address.fromScAddress(scAddress).toString();

// The XDR classes decode unions into objects with a `type` field; read them loosely and check every value.
type Loose = any;
const tagOf = (u: Loose): string | undefined => u?.type ?? (typeof u?.switch === "function" ? u.switch().name : undefined);
const bytesOf = (v: Loose): Uint8Array => (v instanceof Uint8Array ? v : v?.value);
const textOf = (v: Loose): string =>
  typeof v === "string" ? v : new TextDecoder().decode(v instanceof Uint8Array ? v : v?.bytes);

/**
 * Decodes a vault transaction and refuses anything other than creating the signer's own vault from the ODSS Wasm,
 * or calling deposit, withdraw (to the signer only), pay, pay_once or upgrade (to the ODSS Wasm only) on the signer's own vault.
 */
export function describeVaultTx(tx: S.Transaction): VaultTx {
  const op = tx.operations[0] as Loose;
  if (tx.operations.length !== 1 || op.type !== "invokeHostFunction") throw new Error("not a vault transaction");
  if (op.source && op.source !== tx.source) throw new Error("the operation spends from another account");
  const source = tx.source;
  const vaultId = vaultIdFor(source);
  const fn = op.func;

  // Only source-account authorization: the wallet signs the envelope and nothing else.
  for (const a of op.auth ?? []) {
    if (tagOf(a.credentials) !== "sorobanCredentialsSourceAccount") throw new Error("the transaction asks for extra authorizations");
  }

  if (tagOf(fn) === "hostFunctionTypeCreateContractV2") {
    const { executable, contractIdPreimage: pre, constructorArgs } = fn.createContractV2;
    if (tagOf(executable) !== "contractExecutableWasm" || bytesToHex(bytesOf(executable.wasmHash)) !== VAULT.wasmHash) throw new Error("this is not the ODSS vault code");
    if (tagOf(pre) !== "contractIdPreimageFromAddress") throw new Error("unexpected deploy type");
    if (addrOf(pre.fromAddress.address) !== source || bytesToHex(bytesOf(pre.fromAddress.salt)) !== bytesToHex(saltBytes())) throw new Error("unexpected vault address");
    const args = constructorArgs.map((v: S.xdr.ScVal) => S.scValToNative(v));
    if (args.length !== 2 || args[0] !== source || args[1] !== VAULT.tokenId) throw new Error("the vault would not be owned by you or would hold another token");
    return { kind: "create-vault", source, vaultId };
  }

  if (tagOf(fn) !== "hostFunctionTypeInvokeContract") throw new Error("unsupported vault action");
  const call = fn.invokeContract;
  if (addrOf(call.contractAddress) !== vaultId) throw new Error("this transaction targets a contract that is not your ODSS vault");
  const name = textOf(call.functionName);
  const args = call.args as S.xdr.ScVal[];
  if (name === "deposit") {
    if (args.length !== 2 || S.scValToNative(args[0]!) !== source) throw new Error("unexpected deposit");
    return { kind: "vault-deposit", source, vaultId, amount: fromStroops(BigInt(S.scValToNative(args[1]!))) };
  }
  if (name === "withdraw") {
    if (args.length !== 2 || S.scValToNative(args[0]!) !== source) throw new Error("the withdrawal would not go to your own wallet");
    return { kind: "vault-withdraw", source, vaultId, amount: fromStroops(BigInt(S.scValToNative(args[1]!))) };
  }
  if (name === "upgrade") {
    if (args.length !== 1 || bytesToHex(S.scValToNative(args[0]!) as Uint8Array) !== VAULT.wasmHash) throw new Error("this is not the ODSS vault code");
    return { kind: "vault-upgrade", source, vaultId };
  }
  if (name === "pay" || name === "pay_once") {
    if (args.length !== 2) throw new Error("unexpected pay call");
    const list = S.scValToNative(args[0]!) as { to: unknown; amount: bigint }[];
    const payments = list.map((p) => ({ destination: String(p.to), amount: fromStroops(BigInt(p.amount)) }));
    const total = payments.reduce((t, p) => t + toStroops(p.amount), 0n);
    return { kind: "vault-pay", source, vaultId, batch: String(S.scValToNative(args[1]!)), payments, total: fromStroops(total) };
  }
  throw new Error("the vault function " + name + " is not allowed here");
}

/** Sends a signed vault transaction and waits for the result. Resolves to the tx hash. */
export async function submitSoroban(tx: S.Transaction): Promise<string> {
  const server = rpc();
  const sent = await server.sendTransaction(tx);
  if (sent.status === "ERROR" || sent.status === "TRY_AGAIN_LATER") throw new Error("Stellar rejected the transaction (" + sent.status + ")");
  const until = Date.now() + 90_000;
  for (;;) {
    const r = await server.getTransaction(sent.hash);
    if (r.status === "SUCCESS") return sent.hash;
    if (r.status === "FAILED") throw new Error("The vault transaction failed on chain");
    if (Date.now() > until) throw new Error("Timed out waiting for the vault transaction");
    await sleep(2000);
  }
}
