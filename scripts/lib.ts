// Helpers shared by the Node test scripts. They import the same src/shared code the sidebar uses.
import * as StellarSdk from "@stellar/stellar-sdk";
import * as ODSS from "../src/shared/payroll.ts";

export const here = import.meta.dirname;
export { ODSS, StellarSdk };

const NET = ODSS.CONFIG.network;
type Keypair = StellarSdk.Keypair;
type Operation = Parameters<StellarSdk.TransactionBuilder["addOperation"]>[0];

export type Staff = { name: string; publicKey: string; secret?: string };

export async function friendbot(address: string): Promise<void> {
  for (let attempt = 1; attempt <= 4; attempt++) {
    const r = await fetch(`${NET.friendbotUrl}/?addr=${encodeURIComponent(address)}`);
    if (r.ok) return;
    const body = await r.text();
    if (/already funded|op_already_exists|createAccountAlreadyExist/i.test(body)) return;
    if (attempt === 4) throw new Error(`friendbot failed for ${address}: ${r.status} ${body.slice(0, 200)}`);
    await ODSS.sleep(2000 * attempt);
  }
}

export async function submitOps(keypair: Keypair, ops: Operation[]) {
  const server = ODSS.horizon();
  const account = await server.loadAccount(keypair.publicKey());
  const b = new StellarSdk.TransactionBuilder(account, { fee: "1000", networkPassphrase: NET.passphrase });
  ops.forEach((op) => b.addOperation(op));
  const tx = b.setTimeout(120).build();
  tx.sign(keypair);
  try {
    return await server.submitTransaction(tx);
  } catch (err) {
    throw new Error(ODSS.horizonErrorMessage(err));
  }
}

export const addTrustline = (keypair: Keypair, asset: StellarSdk.Asset) => submitOps(keypair, [StellarSdk.Operation.changeTrust({ asset })]);

/** Tries to buy `asset` with XLM on the testnet DEX. Returns the amount received, or null if no path. */
export async function buyWithXlm(keypair: Keypair, asset: StellarSdk.Asset, xlmAmount: string): Promise<string | null> {
  const paths = await ODSS.horizon().strictSendPaths(StellarSdk.Asset.native(), xlmAmount, [asset]).call();
  const best = paths.records.sort((a, b) => Number(b.destination_amount) - Number(a.destination_amount))[0];
  if (!best || Number(best.destination_amount) <= 0) return null;
  const destMin = (Number(best.destination_amount) * 0.95).toFixed(7);
  const path = best.path.map((p) => (p.asset_type === "native" ? StellarSdk.Asset.native() : new StellarSdk.Asset(p.asset_code, p.asset_issuer)));
  await submitOps(keypair, [
    StellarSdk.Operation.pathPaymentStrictSend({
      sendAsset: StellarSdk.Asset.native(), sendAmount: xlmAmount,
      destination: keypair.publicKey(), destAsset: asset, destMin, path,
    }),
  ]);
  return best.destination_amount;
}
