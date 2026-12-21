// Helpers shared by the Node test scripts. They load the same public/js/payroll.js the
// sidebar and signing page use, so the scripts exercise the real code.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import * as StellarSdk from "@stellar/stellar-sdk";

export const here = dirname(fileURLToPath(import.meta.url));
globalThis.StellarSdk = StellarSdk;
vm.runInThisContext(readFileSync(join(here, "..", "public", "js", "payroll.js"), "utf8"), { filename: "payroll.js" });
vm.runInThisContext(readFileSync(join(here, "..", "public", "js", "vault.js"), "utf8"), { filename: "vault.js" });
export const ODSS = globalThis.ODSS;
export { StellarSdk };

const NET = ODSS.CONFIG.network;

export async function friendbot(address) {
  for (let attempt = 1; attempt <= 4; attempt++) {
    const r = await fetch(`${NET.friendbotUrl}/?addr=${encodeURIComponent(address)}`);
    if (r.ok) return;
    const body = await r.text();
    if (/already funded|op_already_exists|createAccountAlreadyExist/i.test(body)) return;
    if (attempt === 4) throw new Error(`friendbot failed for ${address}: ${r.status} ${body.slice(0, 200)}`);
    await new Promise((res) => setTimeout(res, 2000 * attempt));
  }
}

export async function submitOps(keypair, ops, memo) {
  const server = ODSS.horizon();
  const account = await server.loadAccount(keypair.publicKey());
  const b = new StellarSdk.TransactionBuilder(account, { fee: "1000", networkPassphrase: NET.passphrase });
  ops.forEach((op) => b.addOperation(op));
  if (memo) b.addMemo(StellarSdk.Memo.text(memo));
  const tx = b.setTimeout(120).build();
  tx.sign(keypair);
  try {
    return await server.submitTransaction(tx);
  } catch (err) {
    throw new Error(ODSS.horizonErrorMessage(err));
  }
}

export async function addTrustline(keypair, asset) {
  return submitOps(keypair, [StellarSdk.Operation.changeTrust({ asset })]);
}

/** Tries to buy `asset` with XLM on the testnet DEX. Returns the amount received, or null if no path. */
export async function buyWithXlm(keypair, asset, xlmAmount) {
  const server = ODSS.horizon();
  const paths = await server.strictSendPaths(StellarSdk.Asset.native(), xlmAmount, [asset]).call();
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
