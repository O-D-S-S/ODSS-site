import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, loadEnv, normalizePath, type Plugin } from "vite";

const here = import.meta.dirname;
const siteDir = join(here, "..");
const sidebar = normalizePath(join(siteDir, "src/sidebar"));

// Wording in the shared sidebar that is only right for Google Sheets.
const WORDING: Record<string, [from: string, to: string]> = {
  "main.ts": ["hidden by a filter (still included)", "hidden in the sheet (still included)"],
  "wallet.ts": ["Stellar payroll for Google Sheets (Testnet)", "Stellar payroll for Excel (Testnet)"],
};

/** Runs the site's sidebar on Excel: its calls to Apps Script (sheet.ts) go to src/sheet.ts here instead. */
function excelSidebar(): Plugin {
  return {
    name: "odss-excel-sidebar",
    enforce: "pre",
    resolveId(source, importer) {
      if (source === "./sheet.ts" && importer && normalizePath(importer) === sidebar + "/main.ts") return normalizePath(join(here, "src/sheet.ts"));
    },
    transform(code, id) {
      const change = id.startsWith(sidebar + "/") ? WORDING[id.slice(sidebar.length + 1)] : undefined;
      if (!change) return;
      if (!code.includes(change[0])) this.error(`"${change[0]}" is no longer in ${id}. Update WORDING in microsoft/vite.config.ts.`);
      return { code: code.replace(change[0], change[1]), map: null };
    },
  };
}

/** Office only loads add-ins over HTTPS. `npm run certs` creates this certificate. */
function certificate() {
  const [cert, key] = ["localhost.crt", "localhost.key"].map((f) => join(homedir(), ".office-addin-dev-certs", f));
  if (!existsSync(cert!) || !existsSync(key!)) throw new Error("No localhost certificate yet. Run: npm run certs");
  return { cert: readFileSync(cert!), key: readFileSync(key!) };
}

export default defineConfig(({ mode, isPreview }) => {
  // The WalletConnect project ID is the one the site uses.
  if (!isPreview && !loadEnv(mode, siteDir).VITE_WC_PROJECT_ID) throw new Error("VITE_WC_PROJECT_ID is not set. Add it to site/.env.");
  return {
    base: "./",
    envDir: siteDir,
    plugins: [excelSidebar(), tailwindcss()],
    build: { chunkSizeWarningLimit: 1000 },
    // This port is the one in manifest.local.xml.
    preview: { port: 3000, strictPort: true, headers: { "Cache-Control": "no-store" }, ...(isPreview ? { https: certificate() } : {}) },
  };
});
