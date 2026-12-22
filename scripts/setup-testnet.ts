// Creates fake staff wallets on Stellar testnet for trying ODSS by hand:
//   node scripts/setup-testnet.ts [--staff 2] [--payer G...]
// Each staff wallet is funded by Friendbot and given a USDC trustline so it can receive USDC.
// Prints rows to paste into the sheet. Secrets go to scripts/testnet-accounts.json (testnet only).
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ODSS, StellarSdk, friendbot, addTrustline, here, type Staff } from "./lib.ts";

const args = process.argv.slice(2);
const opt = (name: string, fallback: string) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] ?? fallback : fallback; };
const staffCount = Number(opt("--staff", "2"));
const payer = opt("--payer", "");
const file = join(here, "testnet-accounts.json");
const saved: { network: string; staff: Staff[] } = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : { network: "testnet", staff: [] };
const usdc = ODSS.usdcAsset();
const names = ["Ada Lovelace", "Grace Hopper", "Alan Turing", "Katherine Johnson", "Linus Torvalds", "Margaret Hamilton"];

while (saved.staff.length < staffCount) {
  const kp = StellarSdk.Keypair.random();
  const name = names[saved.staff.length % names.length]!;
  process.stdout.write(`Creating ${name} ${kp.publicKey()} … `);
  await friendbot(kp.publicKey());
  await addTrustline(kp, usdc);
  saved.staff.push({ name, publicKey: kp.publicKey(), secret: kp.secret() });
  writeFileSync(file, JSON.stringify(saved, null, 2));
  console.log("funded, USDC trustline added");
}

console.log(`\nStaff wallets (saved in ${file}):`);
for (const s of saved.staff.slice(0, staffCount)) {
  const b = await ODSS.getWalletBalances(s.publicKey);
  console.log(`  ${s.name.padEnd(20)} ${s.publicKey}  XLM ${b.xlm}  USDC ${b.usdc ?? "(no trustline)"}`);
}

console.log("\nPaste into the sheet (row 1 is the header):\n");
console.log(["Name", "Wallet address", "Amount"].join("\t"));
saved.staff.slice(0, staffCount).forEach((s, i) => console.log([s.name, s.publicKey, (i + 1) * 5].join("\t")));

if (payer) {
  console.log(`\nPayer ${payer}:`);
  if (!ODSS.isValidAddress(payer)) throw new Error("--payer is not a G... address");
  let b = await ODSS.getWalletBalances(payer);
  if (!b.exists) { console.log("  not funded yet; asking Friendbot…"); await friendbot(payer); b = await ODSS.getWalletBalances(payer); }
  console.log(`  XLM ${b.xlm}  USDC ${b.usdc ?? "(no trustline)"}`);
  if (!b.hasTrustline) console.log("  → In Freighter: Manage assets → Add USDC (issuer GBBD47…LFLA5), then get USDC at https://faucet.circle.com (Stellar Testnet).");
  else if (Number(b.usdc) === 0) console.log("  → Get testnet USDC at https://faucet.circle.com (choose Stellar Testnet).");
}
