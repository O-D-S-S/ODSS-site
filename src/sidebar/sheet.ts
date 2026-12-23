// Calls to the add-on's server side (apps-script/Code.js) through google.script.run.
import type { SheetRow } from "../shared/payroll.ts";

export type SavedWallet = { wallet: string | null; walletKind: string | null };
export type Selection = {
  sheetId: number;
  sheetName: string;
  headerDetected: boolean;
  columns: { name: number | null; address: number; amount: number };
  rows: (SheetRow & { status?: unknown; hidden?: boolean })[];
  paidBefore?: Record<string, { row: number; status: string }>; // missing with an older Code.js
};

type SheetApi = {
  getState(): SavedWallet;
  saveWallet(address: string | null, kind?: string): SavedWallet;
  getSelectedPayments(): Selection;
  markPaid(sheetId: number, rows: number[], hash: string, addresses: string[]): { written: number; note?: string };
};

type Runner = {
  withSuccessHandler(fn: (value: never) => void): Runner;
  withFailureHandler(fn: (err: Error) => void): Runner;
} & Record<keyof SheetApi, (...args: unknown[]) => void>;

declare const google: { script: { run: Runner } };

export function sheet<K extends keyof SheetApi>(fn: K, ...args: Parameters<SheetApi[K]>): Promise<ReturnType<SheetApi[K]>> {
  return new Promise((resolve, reject) => {
    google.script.run.withSuccessHandler(resolve as (value: never) => void).withFailureHandler(reject)[fn](...args);
  });
}
