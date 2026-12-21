// End-to-end check of the ODSS payroll vault flow on Stellar testnet, using the same
// public/js/vault.js the sidebar and signing page use (the wallet is a local test key):
//   create the wallet's own vault → find it again → deposit → pay 60 rows as 2 vault calls (50 + 10)
//   → verify staff balances, plus the refusals that protect the owner.
//   node scripts/e2e-vault.mjs [--relay http://127.0.0.1:3000]
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ODSS, StellarSdk, friendbot, addTrustline, buyWithXlm, here } from "./lib.mjs";

const args = process.argv.slice(2);
const relay = args.includes("--relay") ? args[args.indexOf("--relay") + 1] : null;
const step = (m) => console.log(`• ${m}`);
const V = ODSS.vault;
const usdc = ODSS.usdcAsset();
const PASS = ODSS.CONFIG.network.passphrase;

function signAndSend(xdr, kp) {
  const tx = StellarSdk.TransactionBuilder.fromXDR(xdr, PASS);
  tx.sign(kp);
  assert.ok(ODSS.isSignedBy(tx, kp.publicKey()));
  return V.submitSoroban(tx.toXDR());
}

// Test staff from scripts/setup-testnet.mjs (created if missing).
const accountsFile = join(here, "testnet-accounts.json");
let staff = existsSync(accountsFile) ? JSON.parse(readFileSync(accountsFile, "utf8")).staff.slice(0, 2) : [];
if (staff.length < 2) {
  staff = [];
  for (let i = 0; i < 2; i++) {
    const kp = StellarSdk.Keypair.random();
    await friendbot(kp.publicKey());
    await addTrustline(kp, usdc);
    staff.push({ name: `Staff ${i + 1}`, publicKey: kp.publicKey() });
  }
}
step(`staff: ${staff.map((s) => `${s.name} ${ODSS.shortAddress(s.publicKey)}`).join(", ")}`);

// A fresh business wallet with some testnet USDC.
const owner = StellarSdk.Keypair.random();
await friendbot(owner.publicKey());
await addTrustline(owner, usdc);
const bought = await buyWithXlm(owner, usdc, "300");
assert.ok(bought, "no XLM→USDC path on the testnet DEX right now");
step(`business wallet ${owner.publicKey()} has ${bought} USDC`);

// 1. No vault yet; its address is already known.
const expectedId = V.vaultIdFor(owner.publicKey());
let vault = await V.getVault(owner.publicKey());
assert.equal(vault.exists, false);
assert.equal(vault.id, expectedId);
step(`no vault yet; it will live at ${expectedId}`);

// 2. Create it (the signing page must accept it and recognise it).
const create = await V.buildCreateVaultTx(owner.publicKey());
const cd = V.describeVaultTx(StellarSdk.TransactionBuilder.fromXDR(create.xdr, PASS));
assert.equal(cd.kind, "create-vault");
assert.equal(cd.vaultId, expectedId);
await signAndSend(create.xdr, owner);
vault = await V.getVault(owner.publicKey());
assert.equal(vault.exists, true);
assert.equal(vault.id, expectedId);
assert.equal(vault.owner, owner.publicKey());
assert.equal(vault.isOwner, true);
assert.equal(vault.version, 1);
assert.equal(vault.balance, "0");
step(`created; on chain: owner = the wallet, version ${vault.version}, balance ${vault.balance}`);

// Creating again is refused (same address), so a wallet can never end up with two vaults.
await assert.rejects(V.buildCreateVaultTx(owner.publicKey()));
step("a second create for the same wallet is refused");

// 3. Deposit.
const dep = await V.buildDepositTx(owner.publicKey(), "200");
const dd = V.describeVaultTx(StellarSdk.TransactionBuilder.fromXDR(dep.xdr, PASS));
assert.deepEqual([dd.kind, dd.amount], ["vault-deposit", "200"]);
if (relay) {
  // Hand the deposit through the relay the way the sidebar does.
  const sid = ODSS.newSessionId();
  const put = await fetch(`${relay}/api/s/${sid}/request`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "vault", network: "testnet", txs: [{ xdr: dep.xdr }] }) });
  assert.equal(put.status, 200);
  const got = await (await fetch(`${relay}/api/s/${sid}/request`)).json();
  assert.equal(got.txs[0].xdr, dep.xdr);
  step(`deposit request round-tripped through the relay at ${relay}`);
}
await signAndSend(dep.xdr, owner);
vault = await V.getVault(owner.publicKey());
assert.equal(vault.balance, "200");
step(`deposited 200 USDC; vault balance ${vault.balance}`);

// 4. Pay 60 rows: 2 vault calls (50 + 10), one approval each.
const per = "1.5";
const rows = Array.from({ length: 60 }, (_, i) => ({ row: i + 2, name: `Row ${i + 2}`, address: staff[i % 2].publicKey, amount: per }));
const v = ODSS.validateRows(rows, owner.publicKey(), { maxPayments: V.CONFIG.maxRows });
assert.equal(v.payments.length, 60);
assert.deepEqual(v.problems.filter((p) => !p.warning), []);
const chk = await ODSS.checkOnChain(owner.publicKey(), v.payments, usdc);
// The payer-balance check is about the wallet; the vault's own balance is checked by the sidebar.
assert.deepEqual(chk.problems.filter((p) => p.row !== null), []);
const before = await Promise.all(staff.map((s) => ODSS.getWalletBalances(s.publicKey)));
const txs = await V.buildVaultPayTxs(owner.publicKey(), v.payments);
assert.deepEqual(txs.map((t) => t.payments.length), [50, 10]);
for (const t of txs) {
  const d = V.describeVaultTx(StellarSdk.TransactionBuilder.fromXDR(t.xdr, PASS));
  assert.equal(d.kind, "vault-pay");
  assert.equal(d.payments.length, t.payments.length);
  assert.equal(d.payments[0].destination, t.payments[0].address);
  assert.equal(d.payments[0].amount, per);
  const hash = await signAndSend(t.xdr, owner);
  assert.equal(hash, t.hash);
  const onChain = await ODSS.verifyOnChain(hash, owner.publicKey(), 1);
  step(`batch ${d.batch}: ${d.payments.length} rows, ${d.total} USDC, ledger ${onChain.ledger_attr ?? onChain.ledger}, ${ODSS.CONFIG.network.explorerTx}${hash}`);
}
const after = await Promise.all(staff.map((s) => ODSS.getWalletBalances(s.publicKey)));
staff.forEach((s, i) => assert.equal(ODSS.toStroops(after[i].usdc) - ODSS.toStroops(before[i].usdc), ODSS.toStroops(per) * 30n));
vault = await V.getVault(owner.publicKey());
assert.equal(vault.balance, "110");
step(`each staff wallet got 30 × ${per} USDC; vault balance now ${vault.balance}`);

// 5. Refusals.
// a) Over the vault balance: simulation fails, nothing to sign.
await assert.rejects(V.buildVaultPayTxs(owner.publicKey(), [{ address: staff[0].publicKey, amount: "500" }]), /balance is too low/);
// b) Someone else cannot pay from this vault: their own "vault" is a different address, and
//    a hand-made call on this vault fails the owner check.
const stranger = StellarSdk.Keypair.random();
await friendbot(stranger.publicKey());
assert.notEqual(V.vaultIdFor(stranger.publicKey()), vault.id);
const strangerAcct = await ODSS.horizon().loadAccount(stranger.publicKey());
const sneaky = new StellarSdk.TransactionBuilder(strangerAcct, { fee: "1000", networkPassphrase: PASS })
  .addOperation(new StellarSdk.Contract(vault.id).call("withdraw", new StellarSdk.Address(stranger.publicKey()).toScVal(), StellarSdk.nativeToScVal(10n, { type: "i128" })))
  .setTimeout(60).build();
const sim = await new StellarSdk.rpc.Server(V.CONFIG.rpcUrl).simulateTransaction(sneaky);
assert.ok(StellarSdk.rpc.Api.isSimulationError(sim), "a stranger's withdraw must fail");
// c) The signing page refuses a call aimed at someone else's vault.
assert.throws(() => V.describeVaultTx(StellarSdk.TransactionBuilder.fromXDR(sneaky.toXDR(), PASS)), /not your ODSS vault/);
step("refused: paying over the balance, a stranger withdrawing, signing a call on another wallet's vault");

console.log(`\nAll vault checks passed. Vault ${vault.id}`);
