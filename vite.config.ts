import { readFileSync } from "node:fs";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The first rule in vercel.json holds the security headers for every page.
const vercel = JSON.parse(readFileSync(new URL("./vercel.json", import.meta.url), "utf8")) as { headers: { headers: { key: string; value: string }[] }[] };
const headers = Object.fromEntries(vercel.headers[0]!.headers.map((h) => [h.key, h.value]));

// The website: one index.html, pages picked in src/App.tsx. The sidebar script is a separate build: see vite.sidebar.config.ts.
export default defineConfig({
  plugins: [react()],
  server: { host: "127.0.0.1", port: 5173, strictPort: true },
  preview: { host: "127.0.0.1", port: 4173, strictPort: true, headers },
});
