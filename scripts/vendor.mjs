// Copies the Stellar SDK browser bundle and the Inter font into public/vendor. The Google Sheets sidebar and the
// signing page load it as a classic script (it defines window.StellarSdk, which the shared
// public/js/payroll.js and public/js/vault.js use). Vite copies public/ into the build as is.
import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "public", "vendor");
mkdirSync(out, { recursive: true });
copyFileSync(join(root, "node_modules/@stellar/stellar-sdk/dist/stellar-sdk.min.js"), join(out, "stellar-sdk.min.js"));
console.log("vendored stellar-sdk.min.js");
// Inter (variable, Latin), the UI font of the site and the sidebar. Served from our own domain.
copyFileSync(join(root, "node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2"), join(out, "inter.woff2"));
console.log("vendored inter.woff2");
