// End-to-end check of the ODSS payroll vault flow on Stellar testnet, using the same
// src/shared/vault.ts the sidebar uses (the wallet is a local test key):
//   create the wallet's own vault → find it again → deposit → pay 60 rows as 2 vault calls (50 + 10)
//   → verify staff balances → withdraw, plus the refusals that protect the owner.
//   node scripts/e2e-vault.ts
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import * as V from "../src/shared/vault.ts";
import { ODSS, StellarSdk, friendbot, addTrustline, buyWithXlm, here, type Staff } from "./lib.ts";

const step = (m: string) => console.log(`• ${m}`);
const usdc = ODSS.usdcAsset();
const PASS = ODSS.CONFIG.network.passphrase;

async function ownVault(address: string) {
  const v = await V.getVault(address);
  assert.ok(v.exists);
  return v;
}

function signAndSend(built: ODSS.BuiltTx, kp: StellarSdk.Keypair) {
  const tx = ODSS.parseTx(built.xdr);
  tx.sign(kp);
  return V.submitSoroban(ODSS.checkSigned(tx.toXDR(), built.hash, kp.publicKey()));
}

// Test staff from scripts/setup-testnet.ts (created if missing).
const accountsFile = join(here, "testnet-accounts.json");
let staff: Staff[] = existsSync(accountsFile) ? JSON.parse(readFileSync(accountsFile, "utf8")).staff.slice(0, 2) : [];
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
const none = await V.getVault(owner.publicKey());
assert.equal(none.exists, false);
assert.equal(none.id, expectedId);
step(`no vault yet; it will live at ${expectedId}`);

// 2. Create it (the sidebar must accept it and recognise it).
const create = await V.buildCreateVaultTx(owner.publicKey());
const cd = V.describeVaultTx(ODSS.parseTx(create.xdr));
assert.equal(cd.kind, "create-vault");
assert.equal(cd.vaultId, expectedId);
await signAndSend(create, owner);
let vault = await ownVault(owner.publicKey());
assert.equal(vault.id, expectedId);
assert.equal(vault.owner, owner.publicKey());
assert.equal(vault.isOwner, true);
assert.equal(vault.version, V.VAULT.version);
assert.equal(vault.balance, "0");
step(`created; on chain: owner = the wallet, version ${vault.version}, balance ${vault.balance}`);

// Creating again is refused (same address), so a wallet can never end up with two vaults.
await assert.rejects(V.buildCreateVaultTx(owner.publicKey()));
step("a second create for the same wallet is refused");

// 3. Deposit.
const dep = await V.buildDepositTx(owner.publicKey(), "200");
const dd = V.describeVaultTx(ODSS.parseTx(dep.xdr));
assert.ok(dd.kind === "vault-deposit");
assert.equal(dd.amount, "200");
await signAndSend(dep, owner);
vault = await ownVault(owner.publicKey());
assert.equal(vault.balance, "200");
step(`deposited 200 USDC; vault balance ${vault.balance}`);

// 4. Pay 60 rows: 2 vault calls (50 + 10), one approval each.
const per = "1.5";
const rows = Array.from({ length: 60 }, (_, i) => ({ row: i + 2, name: `Row ${i + 2}`, address: staff[i % 2]!.publicKey, amount: per }));
const v = ODSS.validateRows(rows, owner.publicKey(), { maxPayments: V.VAULT.maxRows });
assert.equal(v.payments.length, 60);
assert.deepEqual(v.problems.filter((p) => !p.warning), []);
const chk = await ODSS.checkOnChain(owner.publicKey(), v.payments, usdc);
// The payer-balance check is about the wallet; the vault's own balance is checked by the sidebar.
assert.deepEqual(chk.problems.filter((p) => p.row !== null), []);
const before = await Promise.all(staff.map((s) => ODSS.getWalletBalances(s.publicKey)));
const txs = await V.buildVaultPayTxs(owner.publicKey(), v.payments, 0, vault.version);
assert.deepEqual(txs.map((t) => t.payments.length), [50, 10]);
for (const t of txs) {
  const d = V.describeVaultTx(ODSS.parseTx(t.xdr));
  assert.ok(d.kind === "vault-pay");
  assert.equal(d.payments.length, t.payments.length);
  assert.equal(d.payments[0]!.destination, t.payments[0]!.address);
  assert.equal(d.payments[0]!.amount, per);
  const hash = await signAndSend(t, owner);
  assert.equal(hash, t.hash);
  const onChain = await ODSS.verifyOnChain(hash, owner.publicKey(), 1);
  step(`batch ${d.batch}: ${d.payments.length} rows, ${d.total} USDC, ledger ${onChain.ledger_attr ?? onChain.ledger}, ${ODSS.CONFIG.network.explorerTx}${hash}`);
}
const after = await Promise.all(staff.map((s) => ODSS.getWalletBalances(s.publicKey)));
staff.forEach((_, i) => assert.equal(ODSS.toStroops(after[i]!.usdc!) - ODSS.toStroops(before[i]!.usdc!), ODSS.toStroops(per) * 30n));
vault = await ownVault(owner.publicKey());
assert.equal(vault.balance, "110");
await assert.rejects(V.buildVaultPayTxs(owner.publicKey(), v.payments, 0, vault.version), /already paid/);
await assert.rejects(V.buildVaultPayTxs(owner.publicKey(), v.payments.slice(55, 56), 0, vault.version), /already paid/);
step("paying the same rows again is refused, also one row on its own");
step(`each staff wallet got 30 × ${per} USDC; vault balance now ${vault.balance}`);

// 5. The owner takes 10 USDC back out.
const walletBefore = (await ODSS.getWalletBalances(owner.publicKey())).usdc!;
const withdrawal = await V.buildWithdrawTx(owner.publicKey(), "10");
const wd = V.describeVaultTx(ODSS.parseTx(withdrawal.xdr));
assert.ok(wd.kind === "vault-withdraw");
assert.equal(wd.amount, "10");
await signAndSend(withdrawal, owner);
vault = await ownVault(owner.publicKey());
assert.equal(vault.balance, "100");
assert.equal(ODSS.toStroops((await ODSS.getWalletBalances(owner.publicKey())).usdc!) - ODSS.toStroops(walletBefore), ODSS.toStroops("10"));
await assert.rejects(V.buildWithdrawTx(owner.publicKey(), "500"), /balance is too low/);
step("withdrew 10 USDC to the owner's wallet; withdrawing more than the balance is refused");

// 6. Refusals.
// a) Over the vault balance: simulation fails, nothing to sign.
await assert.rejects(V.buildVaultPayTxs(owner.publicKey(), [{ row: 2, name: "", address: staff[0]!.publicKey, amount: "500" }], 0, vault.version), /balance is too low/);
// b) Someone else cannot pay from this vault: their own "vault" is a different address, and
//    a hand-made call on this vault fails the owner check.
const stranger = StellarSdk.Keypair.random();
await friendbot(stranger.publicKey());
assert.notEqual(V.vaultIdFor(stranger.publicKey()), vault.id);
const strangerAcct = await ODSS.horizon().loadAccount(stranger.publicKey());
const sneaky = new StellarSdk.TransactionBuilder(strangerAcct, { fee: "1000", networkPassphrase: PASS })
  .addOperation(new StellarSdk.Contract(vault.id).call("withdraw", new StellarSdk.Address(stranger.publicKey()).toScVal(), StellarSdk.nativeToScVal(10n, { type: "i128" })))
  .setTimeout(60).build();
const sim = await new StellarSdk.rpc.Server(V.VAULT.rpcUrl).simulateTransaction(sneaky);
assert.ok(StellarSdk.rpc.Api.isSimulationError(sim), "a stranger's withdraw must fail");
// c) The sidebar refuses a call aimed at someone else's vault.
assert.throws(() => V.describeVaultTx(ODSS.parseTx(sneaky.toXDR())), /not your ODSS vault/);
step("refused: paying over the balance, a stranger withdrawing, signing a call on another wallet's vault");

// 7. A version 1 vault upgrades in place, signed by its owner.
const V1_HASH = "bff6cc0a8df909d40d23781c2d75c358ce1fed209980f2b133fdca94c3998077";
const early = StellarSdk.Keypair.random();
await friendbot(early.publicKey());
await signAndSend(await V.buildCreateVaultTx(early.publicKey(), V1_HASH), early);
const old = await ownVault(early.publicKey());
assert.equal(old.version, 1);
const upgrade = await V.buildUpgradeVaultTx(early.publicKey());
assert.equal(V.describeVaultTx(ODSS.parseTx(upgrade.xdr)).kind, "vault-upgrade");
await signAndSend(upgrade, early);
const updated = await ownVault(early.publicKey());
assert.deepEqual([updated.id, updated.owner, updated.version], [old.id, early.publicKey(), V.VAULT.version]);
step("a version 1 vault was upgraded in place by its owner");

console.log(`\nAll vault checks passed. Vault ${vault.id}`);
