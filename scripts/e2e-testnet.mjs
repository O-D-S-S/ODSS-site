// End-to-end check of the ODSS payroll code on Stellar testnet, without a browser or wallet:
// creates a payer and two staff wallets, gets the payer some USDC on the testnet DEX,
// then runs the same validate → check → build → describe → sign → submit → verify path the
// sidebar and signing page use, with a full 100-payment transaction.
//   node scripts/e2e-testnet.mjs [--relay http://127.0.0.1:3000]
import assert from "node:assert/strict";
import { ODSS, StellarSdk, friendbot, addTrustline, buyWithXlm, submitOps } from "./lib.mjs";

const args = process.argv.slice(2);
const relay = args.includes("--relay") ? args[args.indexOf("--relay") + 1] : null;
const step = (m) => console.log(`• ${m}`);

// --- unit checks on the pure helpers ---
assert.equal(ODSS.normalizeAmount("1,250.50").amount, "1250.5");
assert.equal(ODSS.normalizeAmount(0.1 + 0.2).amount, "0.3");
assert.equal(ODSS.normalizeAmount("$12 USDC").amount, "12");
assert.ok(ODSS.normalizeAmount("1.123456789").error);
assert.ok(ODSS.normalizeAmount("-5").error);
assert.ok(ODSS.normalizeAmount("0").error);
assert.equal(ODSS.fromStroops(ODSS.toStroops("0.0000001") * 3n), "0.0000003");
step("amount helpers ok");

const payer = StellarSdk.Keypair.random();
const staff = [StellarSdk.Keypair.random(), StellarSdk.Keypair.random()];
step(`friendbot: payer ${payer.publicKey()}, staff ${staff.map((k) => ODSS.shortAddress(k.publicKey())).join(", ")}`);
await Promise.all([payer, ...staff].map((k) => friendbot(k.publicKey())));

let asset = ODSS.usdcAsset();
await addTrustline(payer, asset);
let got = await buyWithXlm(payer, asset, "200");
if (got) {
  step(`bought ${got} USDC with 200 XLM on the testnet DEX`);
} else {
  // No USDC liquidity right now: use a throwaway test asset so the payroll path is still exercised.
  const issuer = StellarSdk.Keypair.random();
  await friendbot(issuer.publicKey());
  asset = new StellarSdk.Asset("ODSSUSD", issuer.publicKey());
  await addTrustline(payer, asset);
  await submitOps(issuer, [StellarSdk.Operation.payment({ destination: payer.publicKey(), asset, amount: "1000" })]);
  got = "1000";
  step(`no USDC path on the DEX; using test asset ODSSUSD instead (1000 issued to payer)`);
}
await Promise.all(staff.map((k) => addTrustline(k, asset)));
step("staff trustlines added");

// 100 rows, like a highlighted sheet range, plus some bad ones that must be rejected.
const per = (Math.floor((Number(got) / 200) * 1e7) / 1e7).toFixed(7);
const rows = Array.from({ length: 100 }, (_, i) => ({ row: i + 2, name: `Staff ${i + 1}`, address: staff[i % 2].publicKey(), amount: per }));
const bad = [
  { row: 200, name: "Typo", address: "GABC", amount: "5" },
  { row: 201, name: "Zero", address: staff[0].publicKey(), amount: 0 },
  { row: 202, name: "", address: "", amount: "" },
];
const v = ODSS.validateRows([...rows, ...bad], payer.publicKey());
assert.equal(v.payments.length, 100);
assert.deepEqual(v.problems.filter((p) => !p.warning).map((p) => p.row), [200, 201]);
step(`validateRows: 100 payments, total ${v.total}, rejected rows 200 and 201`);

const tooMany = ODSS.validateRows([...rows, { row: 999, name: "x", address: staff[0].publicKey(), amount: "1" }]);
assert.ok(tooMany.problems.some((p) => p.row === null && /at most 100/.test(p.message)));
await assert.rejects(ODSS.buildPayrollTx(payer.publicKey(), tooMany.payments, { asset }));
step("101 payments refused");

const stranger = StellarSdk.Keypair.random().publicKey();
const chk = await ODSS.checkOnChain(payer.publicKey(), [...v.payments, { row: 300, address: stranger, amount: "1" }], asset);
assert.ok(chk.problems.some((p) => p.row === 300 && /does not exist/.test(p.message)));
const ok = await ODSS.checkOnChain(payer.publicKey(), v.payments, asset);
assert.deepEqual(ok.problems, []);
step("checkOnChain: flags a missing account, passes the real batch");

const built = await ODSS.buildPayrollTx(payer.publicKey(), v.payments, { asset });
const info = ODSS.describeTx(built.xdr);
assert.equal(info.payments.length, 100);
assert.equal(info.source, payer.publicKey());
assert.equal(info.hash, built.hash);
assert.equal(info.totals[0].amount, v.total);
assert.equal(info.memo, "ODSS payroll");
step(`built + described: ${info.payments.length} ops, total ${info.totals[0].amount} ${info.totals[0].code}, memo "${info.memo}"`);

const before = await Promise.all(staff.map((k) => ODSS.getWalletBalances(k.publicKey(), asset)));

if (relay) {
  // Same hand-off the sidebar and signing page do, through the relay.
  const sid = ODSS.newSessionId();
  const put = (slot, body) => fetch(`${relay}/api/s/${sid}/${slot}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  assert.equal((await fetch(`${relay}/api/s/${sid}/request`)).status, 204);
  assert.equal((await put("result", { ok: true })).status, 409, "result before request must be refused");
  assert.equal((await put("request", { kind: "pay", network: "testnet", xdr: built.xdr, names: v.payments.map((p) => p.name) })).status, 200);
  assert.equal((await put("request", { kind: "pay", xdr: "evil" })).status, 409, "request is write-once");
  const req = await (await fetch(`${relay}/api/s/${sid}/request`)).json();
  assert.equal(req.xdr, built.xdr);
  step(`relay ${relay}: request stored (${built.xdr.length} chars of XDR), write-once enforced`);
}

const tx = StellarSdk.TransactionBuilder.fromXDR(built.xdr, ODSS.CONFIG.network.passphrase);
assert.equal(ODSS.isSignedBy(tx, payer.publicKey()), false);
tx.sign(payer);
assert.equal(ODSS.isSignedBy(tx, payer.publicKey()), true);
assert.equal(ODSS.isSignedBy(tx, staff[0].publicKey()), false);
// A signature made for another network must not pass as a Testnet signature.
const wrongNet = StellarSdk.TransactionBuilder.fromXDR(built.xdr, StellarSdk.Networks.PUBLIC);
wrongNet.sign(payer);
assert.equal(ODSS.isSignedBy(StellarSdk.TransactionBuilder.fromXDR(wrongNet.toXDR(), ODSS.CONFIG.network.passphrase), payer.publicKey()), false);
const res = await ODSS.horizon().submitTransaction(tx);
assert.equal(res.hash, built.hash);
const onChain = await ODSS.verifyOnChain(res.hash, payer.publicKey(), 100);
step(`submitted in ledger ${res.ledger}, verified on chain (${onChain.operation_count} ops, fee ${onChain.fee_charged} stroops)`);

const after = await Promise.all(staff.map((k) => ODSS.getWalletBalances(k.publicKey(), asset)));
staff.forEach((k, i) => {
  const delta = ODSS.toStroops(after[i].usdc) - ODSS.toStroops(before[i].usdc);
  assert.equal(delta, ODSS.toStroops(per) * 50n);
});
step(`each staff wallet received 50 × ${per} ${asset.getCode()}`);
console.log(`\nAll checks passed. ${ODSS.CONFIG.network.explorerTx}${res.hash}`);
