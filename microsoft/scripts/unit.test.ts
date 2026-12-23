// Offline checks of the Excel sheet code (against fake-excel.ts) and of the manifest.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { isDateFormat, sheet, sheetNumber } from "../src/sheet.ts";
import { fakeExcel, type Cell } from "./fake-excel.ts";

const A = "GCBMGUOU5F33246JFDEHIEQBVGJP3TJTCNGSO2EYTDFPIEAF3PZSP3GI";
const B = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";
const HASH = "ab".repeat(32);
const HEAD = ["Name", "Wallet address", "Amount", "ODSS tx"];
const PAY = sheetNumber("{00000000-0001-0000-0000-000000000000}");

test("reads the highlighted rows by header, in any column order and from separate areas", async () => {
  fakeExcel([["Amount", "ODSS tx", "Employee", "Wallet"], [5, "", "Ann", ` ${A} `], ["1,200.50", "", "Bob", B], [7, "Paid 2026-12-01", "Cy", B]], { selected: [[4, 1], [1, 2]] });
  const s = await sheet("getSelectedPayments");
  assert.equal(s.headerDetected, true);
  assert.equal(s.sheetId, PAY);
  assert.deepEqual(s.rows.map((r) => [r.row, r.name, r.address, r.amount, r.status]), [[2, "Ann", A, 5, ""], [4, "Cy", B, 7, "Paid 2026-12-01"]]);
});

test("without headers the first three highlighted columns are used", async () => {
  fakeExcel([["", "Ann", A, 5]], { selected: [[1, 1, 2]] });
  const s = await sheet("getSelectedPayments");
  assert.equal(s.headerDetected, false);
  assert.deepEqual(s.rows.map((r) => [r.row, r.name, r.address, r.amount]), [[1, "Ann", A, 5]]);
});

test("whole-column selections stop at the last row, and huge ones are refused", async () => {
  fakeExcel([HEAD, ["Ann", A, 5]], { selected: [[1, 1_048_576]] });
  assert.equal((await sheet("getSelectedPayments")).rows.length, 1);
  fakeExcel([HEAD, ...Array.from({ length: 1001 }, () => ["Ann", A, 5])], { selected: [[1, 1_048_576]] });
  await assert.rejects(sheet("getSelectedPayments"), /Too many rows/);
});

test("a date in the amount column is never read as an amount", async () => {
  fakeExcel([HEAD, ["Ann", A, 46379], ["Bob", B, 5]], { selected: [[2, 2]], formats: { "2:3": "m/d/yyyy", "3:3": '_-[$USDC] * #,##0.00_-;"due" 0' } });
  const s = await sheet("getSelectedPayments");
  assert.equal(s.rows[0]!.amount, "46379 (a date)");
  assert.equal(s.rows[1]!.amount, 5);
  for (const f of ["General", "0.00", "#,##0.00 \\d", '0 "days"', "0%", "@"]) assert.equal(isDateFormat(f), false, f);
  for (const f of ["yyyy-mm-dd", "h:mm", "[$-409]d-mmm-yy;@"]) assert.equal(isDateFormat(f), true, f);
});

test("a wallet paid in another row is reported with its latest payment, and hidden rows are flagged", async () => {
  fakeExcel([HEAD, ["Ann", A, 5, "Paid 2026-12-20 09:00 · x"], ["Ann", A, 5, "Paid 2026-11-20 09:00 · y"], ["Bob", B, 5, "Paid 2026-12-01"], ["Ann", A, 5, ""]], { selected: [[5, 1]], hidden: [5] });
  const s = await sheet("getSelectedPayments");
  assert.deepEqual(s.paidBefore, { [A]: { row: 2, status: "Paid 2026-12-20 09:00 · x" } });
  assert.equal(s.rows[0]!.hidden, true);
});

test("a sheet that can't be marked afterwards is refused before paying", async () => {
  fakeExcel([HEAD, ["Ann", A, 5]], { selected: [[2, 1]], isProtected: true });
  await assert.rejects(sheet("getSelectedPayments"), /protected/);
  fakeExcel([HEAD, ["Ann", A, 5]], { selected: [[2, 1]], readOnly: true });
  await assert.rejects(sheet("getSelectedPayments"), /viewing only/);
});

test("markPaid links only rows that still hold the wallet that was paid", async () => {
  const { data, links } = fakeExcel([HEAD, ["Bob", B, 5, ""], ["Ann", A, 5, ""]], { selected: [] });
  const r = await sheet("markPaid", PAY, [2, 3], HASH, [A, A]);
  assert.equal(r.written, 1);
  assert.match(r.note!, /: 2 \(row numbers/);
  assert.equal(data[1]![3], "");
  assert.match(String(data[2]![3]), /^Paid \d{4}-\d\d-\d\d \d\d:\d\d · abababab$/);
  assert.deepEqual(links, { "3:4": "https://stellar.expert/explorer/testnet/tx/" + HASH });
});

test("markPaid adds the column and refuses bad input", async () => {
  const { data } = fakeExcel([["Name", "Wallet address", "Amount"] as Cell[], ["Ann", A, 5]], { selected: [] });
  assert.deepEqual(await sheet("markPaid", PAY, [2], HASH, [A]), { written: 1 });
  assert.equal(data[0]![3], "ODSS tx");
  await assert.rejects(sheet("markPaid", PAY, [2], '");evil', [A]), /hash/);
  await assert.rejects(sheet("markPaid", PAY, Array(101).fill(2), HASH, Array(101).fill(A)), /row list/);
  await assert.rejects(sheet("markPaid", 1, [2], HASH, [A]), /no longer exists/);
});

test("the wallet is remembered even when browser storage is blocked", async () => {
  fakeExcel([], { selected: [] });
  await sheet("saveWallet", A, "wallet_connect");
  assert.equal((await sheet("getState")).wallet, A);
  await sheet("saveWallet", null);
  assert.equal((await sheet("getState")).wallet, null);
  await assert.rejects(sheet("saveWallet", "SECRET"), /Not a Stellar address/);
});

test("sheet numbers are exact integers and differ between sheets", () => {
  const ids = Array.from({ length: 500 }, (_, i) => sheetNumber(`{00000000-0001-0000-${String(i).padStart(4, "0")}-000000000000}`));
  assert.equal(new Set(ids).size, 500);
  assert.ok(ids.every(Number.isSafeInteger));
});

const LIVE = "https://microsoft.odss.beaconmcu.space";
const LOCAL = "https://localhost:3000";
const manifest = (file: string) => readFileSync(join(import.meta.dirname, "..", file), "utf8");

for (const [name, address] of [["manifest.xml", LIVE], ["manifest.local.xml", LOCAL]] as const) test(`${name}: names and files all exist`, () => {
  const xml = manifest(name);
  const defined = new Set([...xml.matchAll(/<bt:\w+ id="([^"]+)"/g)].map((m) => m[1]));
  for (const [, id] of xml.matchAll(/resid="([^"]+)"/g)) assert.ok(defined.has(id), id);
  for (const [, id] of xml.matchAll(/resid="([^"]+)"/g)) assert.ok(id!.length <= 32, id);
  const files = [...xml.matchAll(/"(https:[^"]+)\/(icon[^"/]+|index\.html)"/g)];
  assert.equal(files.length, 7);
  for (const [, base, file] of files) {
    assert.equal(base, address);
    assert.ok(existsSync(join(import.meta.dirname, file === "index.html" ? ".." : "../public", file!)), file);
  }
});

test("the two manifests differ only in address, Id and names", () => {
  const same = (xml: string) => xml.replace(/<!--.*?-->/, "").replace(/<Id>.*?<\/Id>/, "").replaceAll(LIVE, LOCAL).replaceAll("ODSS payroll (local)", "ODSS payroll").replace('"ODSS local"', '"ODSS"');
  const id = (xml: string) => /<Id>(.*?)<\/Id>/.exec(xml)![1];
  assert.equal(same(manifest("manifest.xml")), same(manifest("manifest.local.xml")));
  assert.notEqual(id(manifest("manifest.xml")), id(manifest("manifest.local.xml")));
});
