import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { odssDev } from "./vite/odss-dev.js";

// Pages: home, the signing window the Google Sheets sidebar opens, and privacy/terms/support.
// public/ (vendor/stellar-sdk.min.js, js/payroll.js, js/vault.js, 404.html) is copied as is,
// because the Apps Script sidebar loads those files by URL.
export default defineConfig({
  appType: "mpa", // like Vercel: no fallback to index.html, unknown pages get 404.html
  plugins: [react(), odssDev()],
  server: { host: "127.0.0.1", port: 5173, strictPort: true },
  preview: { host: "127.0.0.1", port: 4173, strictPort: true },
  build: {
    outDir: "dist",
    rollupOptions: { input: { index: "index.html", sign: "sign.html", privacy: "privacy.html", terms: "terms.html", support: "support.html", install: "install.html" } },
  },
});
