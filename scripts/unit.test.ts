// Offline checks of amounts, row checks and the Apps Script sheet code (run against a small fake sheet).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import vm from "node:vm";
import { normalizeAmount, validateRows } from "../src/shared/payroll.ts";

const A = "GCBMGUOU5F33246JFDEHIEQBVGJP3TJTCNGSO2EYTDFPIEAF3PZSP3GI";
const B = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5";
const HASH = "ab".repeat(32);

type Cell = string | number;
function addOn(data: Cell[][], selected: [first: number, count: number], hidden: number[] = []) {
  const range = (r: number, c: number, nr = 1, nc = 1) => ({
    getRow: () => r, getColumn: () => c, getNumRows: () => nr,
    getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => data[r - 1 + i]?.[c - 1 + j] ?? "")),
    getDisplayValues() { return this.getValues().map((row) => row.map(String)); },
    getDisplayValue() { return this.getDisplayValues()[0]![0]!; },
    setValue(v: Cell) { data[r - 1]![c - 1] = v; return { setFontWeight() {} }; },
    setFormula(f: string) { data[r - 1]![c - 1] = /,"(.*)"\)$/.exec(f)![1]!; },
  });
  const sheet = {
    getLastColumn: () => Math.max(...data.map((r) => r.length)), getLastRow: () => data.length, getRange: range,
    getSheetId: () => 7, getName: () => "Pay", getFilter: () => (hidden.length ? {} : null), isRowHiddenByFilter: (n: number) => hidden.includes(n),
    getActiveRangeList: () => ({ getRanges: () => [range(selected[0], 1, selected[1], 3)] }),
  };
  const context: any = {
    SpreadsheetApp: { getActiveSheet: () => sheet, getActiveSpreadsheet: () => ({ getSheets: () => [sheet] }), flush() {} },
    Session: { getScriptTimeZone: () => "UTC" }, Utilities: { formatDate: () => "2026-12-23 10:00" },
  };
  vm.runInNewContext(readFileSync(join(import.meta.dirname, "../../apps-script/Code.js"), "utf8"), context);
  return context;
}
const HEAD = ["Name", "Wallet address", "Amount", "ODSS tx"];

test("amounts: separators are read only when they are clear", () => {
  const ok = { "1,250.50": "1250.5", "1 250": "1250", "1,234,567": "1234567", "$12": "12", "12 USDC": "12", "0.0000001": "0.0000001" };
  for (const [text, amount] of Object.entries(ok)) assert.equal(normalizeAmount(text).error ?? (normalizeAmount(text) as { amount: string }).amount, amount);
  assert.equal((normalizeAmount(1.5) as { amount: string }).amount, "1.5");
  for (const bad of ["1,5", "1.250,50", "12,50", "1,2345", "1 5", "-5", "0", "1e3", "", "abc", "1.12345678"]) assert.ok(normalizeAmount(bad).error, bad);
});

test("the same wallet twice in the selection needs a confirmation", () => {
  const v = validateRows([{ row: 2, address: A, amount: 1 }, { row: 14, address: A, amount: 1 }]);
  assert.equal(v.payments.length, 2);
  assert.deepEqual(v.problems.map((p) => [p.row, p.warning, p.confirm]), [[14, true, true]]);
});

test("a row's own Paid mark is read, wherever the column is", () => {
  const right = addOn([HEAD, ["Ann", A, 5, "Paid 2026-12-01 09:00 · x"]], [2, 1]).getSelectedPayments();
  assert.match(right.rows[0].status, /^Paid/);
  const left = addOn([["ODSS tx", "Name", "Wallet address", "Amount"], ["Paid 2026-12-01", "Ann", A, 5]], [2, 1]).getSelectedPayments();
  assert.match(left.rows[0].status, /^Paid/);
});

test("a wallet paid in another row is reported, with its latest payment only", () => {
  const data = [HEAD, ["Ann", A, 5, "Paid 2026-12-20 09:00 · x"], ["Ann", A, 5, "Paid 2026-11-20 09:00 · y"], ["Bob", B, 5, "Paid 2026-12-01 · z"], ["Ann", A, 5, ""]];
  const s = addOn(data, [5, 1], [5]).getSelectedPayments();
  assert.deepEqual(JSON.parse(JSON.stringify(s.paidBefore)), { [A]: { row: 2, status: "Paid 2026-12-20 09:00 · x" } });
  assert.equal(s.rows[0].hidden, true);
  assert.deepEqual({ ...addOn([HEAD, ["Bob", B, 5, ""]], [2, 1]).getSelectedPayments().paidBefore }, {});
});

test("markPaid marks only rows that still hold the wallet that was paid", () => {
  const data: Cell[][] = [HEAD, ["Bob", B, 5, ""], ["Ann", A, 5, ""]];
  const r = addOn(data, [2, 2]).markPaid(7, [2, 3], HASH, [A, A]);
  assert.equal(r.written, 1);
  assert.match(r.note, /not marked: 2 /);
  assert.equal(data[1]![3], "");
  assert.match(String(data[2]![3]), /^Paid 2026-12-23/);
});

test("markPaid adds the column, works for older sidebars and refuses bad input", () => {
  const data: Cell[][] = [["Name", "Wallet address", "Amount"], ["Ann", A, 5]];
  const app = addOn(data, [2, 1]);
  assert.equal(app.markPaid(7, [2], HASH).written, 1);
  assert.equal(data[0]![3], "ODSS tx");
  assert.throws(() => app.markPaid(7, [2], '");evil', [A]), /hash/);
  assert.throws(() => app.markPaid(7, Array(101).fill(2), HASH, []), /row list/);
});
