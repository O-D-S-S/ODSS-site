// The Excel version of apps-script/Code.js: reads the highlighted rows and writes the transaction link back.
// The build puts this in place of site/src/sidebar/sheet.ts, so it has the same functions and results.
import type { SavedWallet, Selection, sheet as appsScriptSheet } from "../../src/sidebar/sheet.ts";

const STATUS_HEADER = "ODSS tx";
const EXPLORER_TX = "https://stellar.expert/explorer/testnet/tx/";
const MAX_MARKED = 100; // most rows one transaction pays

type Columns = { name: number | null; address: number; amount: number; status: number | null }; // counted from 1
type PaidBefore = NonNullable<Selection["paidBefore"]>;

// ---------- wallet (remembered in this browser, not in the workbook, which others may open) ----------

const storageKey = (name: string) => (Office.context.partitionKey ?? "") + name;
let saved: SavedWallet = { wallet: null, walletKind: null }; // used when browser storage is blocked

function getState(): SavedWallet {
  try {
    const wallet = localStorage.getItem(storageKey("odss_wallet"));
    if (wallet) return { wallet, walletKind: localStorage.getItem(storageKey("odss_wallet_kind")) };
  } catch { /* storage is blocked */ }
  return saved;
}

function saveWallet(address: string | null, kind = ""): SavedWallet {
  if (address !== null && !/^G[A-Z2-7]{55}$/.test(address)) throw new Error("Not a Stellar address");
  saved = { wallet: address, walletKind: address && kind };
  try {
    if (address) {
      localStorage.setItem(storageKey("odss_wallet"), address);
      localStorage.setItem(storageKey("odss_wallet_kind"), kind);
    } else {
      localStorage.removeItem(storageKey("odss_wallet"));
      localStorage.removeItem(storageKey("odss_wallet_kind"));
    }
  } catch { /* storage is blocked */ }
  return saved;
}

// ---------- Excel ----------

/** Runs `work` once the user has finished typing in a cell, with Excel's errors in plain words. */
async function excel<T>(work: (context: Excel.RequestContext) => Promise<T>): Promise<T> {
  try {
    return await Excel.run({ delayForCellEdit: true }, work);
  } catch (err) {
    const code = (err as { code?: string }).code;
    if (code === "InvalidSelection") throw new Error("Highlight the rows to pay first.");
    if (code === "AccessDenied") throw new Error("Excel did not allow this. Check that the sheet is not protected and that you can edit the workbook.");
    throw err;
  }
}

/**
 * The sidebar and the vault's repeat guard know a sheet by number, and Excel by a text id, so this turns one into the other
 * (the cyrb53 hash: always the same number for the same id, within JavaScript's exact integers).
 */
export function sheetNumber(id: string): number {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (const char of id) {
    a = Math.imul(a ^ char.charCodeAt(0), 2654435761);
    b = Math.imul(b ^ char.charCodeAt(0), 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return 4294967296 * (2097151 & b) + (a >>> 0);
}

/** Last row and column that hold a value, counted from 1. */
async function sizeOf(sheet: Excel.Worksheet): Promise<{ lastRow: number; lastCol: number }> {
  const used = sheet.getUsedRangeOrNullObject(true);
  used.load("rowIndex,columnIndex,rowCount,columnCount");
  await sheet.context.sync();
  if (used.isNullObject) return { lastRow: 0, lastCol: 0 };
  return { lastRow: used.rowIndex + used.rowCount, lastCol: used.columnIndex + used.columnCount };
}

/** Finds the columns by the headers in row 1, with the same rules as Code.js. */
async function headerColumns(sheet: Excel.Worksheet, lastCol: number): Promise<Columns | null> {
  if (lastCol < 1) return null;
  const header = sheet.getRangeByIndexes(0, 0, 1, lastCol);
  header.load("values");
  await sheet.context.sync();
  const cols: Record<keyof Columns, number | null> = { name: null, address: null, amount: null, status: null };
  header.values[0]!.forEach((h, i) => {
    const s = String(h).trim().toLowerCase();
    if (!s) return;
    if (cols.status === null && s === STATUS_HEADER.toLowerCase()) cols.status = i + 1;
    else if (cols.address === null && /(wallet|address|stellar|public ?key|account)/.test(s)) cols.address = i + 1;
    else if (cols.amount === null && /^(amount|net ?pay|pay ?amount|salary|wage|usdc|pay)\b/.test(s)) cols.amount = i + 1;
    else if (cols.name === null && /(name|employee|staff|payee|recipient)/.test(s)) cols.name = i + 1;
  });
  const { address, amount } = cols;
  return address && amount ? { ...cols, address, amount } : null;
}

/** Excel stores dates and times as plain numbers; only the cell's format tells them apart from amounts. */
export const isDateFormat = (format: unknown) =>
  /[dmyhs]/i.test(String(format).replace(/"[^"]*"|\[[^\]]*\]|[\\_*]./g, "").replace(/General/gi, ""));

// ---------- reading the highlighted rows ----------

function getSelectedPayments(): Promise<Selection> {
  if (Office.context.document.mode === Office.DocumentMode.ReadOnly) {
    throw new Error("This workbook is open for viewing only, so ODSS could not mark rows as paid. Switch to Editing, then try again.");
  }
  return excel(async (context) => {
    const sheet = context.workbook.worksheets.getActiveWorksheet();
    sheet.load("id,name");
    sheet.protection.load("protected");
    const areas = context.workbook.getSelectedRanges().areas;
    areas.load("items/rowIndex,items/rowCount,items/columnIndex");
    await context.sync();
    if (sheet.protection.protected) throw new Error(`The sheet "${sheet.name}" is protected, so ODSS could not mark rows as paid. Unprotect it (Review > Unprotect Sheet), then try again.`);

    const { lastRow, lastCol } = await sizeOf(sheet);
    const found = await headerColumns(sheet, lastCol);
    const c0 = areas.items[0]!.columnIndex + 1;
    const cols: Columns = found ?? { name: c0, address: c0 + 1, amount: c0 + 2, status: null };

    const picked = new Set<number>();
    for (const area of areas.items) {
      const end = Math.min(area.rowIndex + area.rowCount, lastRow); // whole columns can be selected
      for (let n = area.rowIndex + 1; n <= end; n++) if (!found || n > 1) picked.add(n);
    }
    const rowNums = [...picked].sort((a, b) => a - b);
    if (rowNums.length > 1000) throw new Error(`Too many rows are selected (${rowNums.length}). Select at most 100, or 200 when paying from the vault.`);

    const rows: Selection["rows"] = [];
    if (rowNums.length) {
      const first = rowNums[0]!;
      const range = sheet.getRangeByIndexes(first - 1, 0, rowNums.at(-1)! - first + 1, Math.max(cols.name ?? 1, cols.address, cols.amount, cols.status ?? 1));
      range.load("values,text,numberFormat");
      const properties = range.getRowProperties({ rowHidden: true });
      await context.sync();
      for (const n of rowNums) {
        const i = n - first;
        const values = range.values[i]!;
        // A number is shown as #### in a narrow column, so text cells are read from their value.
        const shown = (col: number | null) => (!col ? "" : typeof values[col - 1] === "string" ? values[col - 1] as string : range.text[i]![col - 1]!);
        const amount: unknown = values[cols.amount - 1];
        const isDate = typeof amount === "number" && isDateFormat(range.numberFormat[i]![cols.amount - 1]);
        rows.push({
          row: n,
          name: shown(cols.name),
          address: shown(cols.address).trim(),
          // Numbers stay numbers (exact); text such as "1,200.50" is parsed in the sidebar, which refuses a date.
          amount: isDate ? shown(cols.amount) + " (a date)" : typeof amount === "number" ? amount : shown(cols.amount),
          status: shown(cols.status),
          hidden: properties.value[i]?.rowHidden === true,
        });
      }
    }
    return {
      sheetId: sheetNumber(sheet.id),
      sheetName: sheet.name,
      headerDetected: !!found,
      columns: cols,
      rows,
      paidBefore: await paidBefore(sheet, cols, rows, lastRow),
    };
  });
}

/** For each selected wallet that is already marked paid somewhere in this sheet, the latest such row. */
async function paidBefore(sheet: Excel.Worksheet, cols: Columns, rows: Selection["rows"], lastRow: number): Promise<PaidBefore> {
  const found: PaidBefore = {};
  if (!cols.status || lastRow < 2 || !rows.length) return found;
  const wanted = new Set(rows.map((r) => r.address));
  const addresses = sheet.getRangeByIndexes(1, cols.address - 1, lastRow - 1, 1);
  const statuses = sheet.getRangeByIndexes(1, cols.status - 1, lastRow - 1, 1);
  addresses.load("values");
  statuses.load("values");
  await sheet.context.sync();
  addresses.values.forEach(([cell], i) => {
    const address = String(cell).trim();
    const status = String(statuses.values[i]![0]);
    if (!address || !wanted.has(address) || !/^paid/i.test(status)) return;
    // The status starts with the date, so the latest one sorts last.
    if (!found[address] || status > found[address].status) found[address] = { row: i + 2, status };
  });
  return found;
}

// ---------- writing results back ----------

function timestamp(d = new Date()): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`;
}

/**
 * Writes a link to the transaction in the "ODSS tx" column of each paid row, adding the column if needed.
 * A row that no longer holds the wallet that was paid (the sheet was sorted or edited meanwhile) is not marked.
 */
function markPaid(sheetId: number, rowNums: number[], hash: string, addresses: string[]): Promise<{ written: number; note?: string }> {
  if (!/^[0-9a-f]{64}$/.test(hash)) throw new Error("Bad transaction hash");
  if (!rowNums.length || rowNums.length > MAX_MARKED || rowNums.length !== addresses.length) throw new Error("Bad row list");
  return excel(async (context) => {
    const sheets = context.workbook.worksheets;
    sheets.load("items/id");
    await context.sync();
    const sheet = sheets.items.find((s) => sheetNumber(s.id) === sheetId);
    if (!sheet) throw new Error("The payroll sheet no longer exists");

    const { lastCol } = await sizeOf(sheet);
    const cols = await headerColumns(sheet, lastCol);
    if (!cols) {
      return { written: 0, note: "No header row, so nothing was written. Add a header row (Name, Wallet address, Amount) to record payments in the sheet." };
    }
    const status = cols.status ?? lastCol + 1;
    if (!cols.status) {
      const header = sheet.getRangeByIndexes(0, status - 1, 1, 1);
      header.values = [[STATUS_HEADER]];
      header.format.font.bold = true;
    }
    const wallets = sheet.getRangeByIndexes(0, cols.address - 1, Math.max(...rowNums), 1);
    wallets.load("values");
    await context.sync();

    // A link on plain text, not a HYPERLINK formula: in an Excel table a formula can fill the whole column,
    // which would mark people as paid who were not.
    const textToDisplay = `Paid ${timestamp()} · ${hash.slice(0, 8)}`;
    const missed: number[] = [];
    const marked: { row: number; cell: Excel.Range }[] = [];
    rowNums.forEach((row, i) => {
      if (row < 2 || String(wallets.values[row - 1]![0]).trim() !== addresses[i]) return void missed.push(row);
      const cell = sheet.getRangeByIndexes(row - 1, status - 1, 1, 1);
      cell.hyperlink = { address: EXPLORER_TX + hash, textToDisplay };
      cell.load("values");
      marked.push({ row, cell });
    });
    await context.sync();
    for (const { row, cell } of marked) if (!/^paid/i.test(String(cell.values[0]![0]))) missed.push(row);

    const written = rowNums.length - missed.length;
    if (!missed.length) return { written };
    return {
      written,
      note: "These rows were paid but not marked, because the sheet changed during the payment: " + missed.sort((a, b) => a - b).join(", ")
        + " (row numbers from the review). Mark those people as paid yourself, and do not pay them again.",
    };
  });
}

const api = { getState, saveWallet, getSelectedPayments, markPaid };

export const sheet = (async (fn: keyof typeof api, ...args: unknown[]) =>
  (api[fn] as (...args: unknown[]) => unknown)(...args)) as typeof appsScriptSheet;
