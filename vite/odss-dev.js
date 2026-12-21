// Vite plugin for local work. It makes `npm run dev` (and `npm run preview`) behave like Vercel:
//   - /api/**: runs the Vercel functions in api/ (file-system routes, [param] segments) with an
//     in-memory relay store, so no Redis is needed locally;
//   - clean URLs: /sign serves sign.html;
//   - preview only: applies the headers from vercel.json (CSP etc.) to check the production build.
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { pathToFileURL } from "node:url";

const SITE = join(import.meta.dirname, "..");
const API_DIR = join(SITE, "api");

function apiRoutes() {
  const out = [];
  (function walk(dir) {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else if (/\.(m?js|ts)$/.test(name)) {
        const rel = relative(API_DIR, full).split(sep).join("/").replace(/\.(m?js|ts)$/, "").replace(/\/index$/, "");
        const names = [];
        const re = rel.split("/").map((seg) => {
          const m = seg.match(/^\[(\w+)\]$/);
          if (m) { names.push(m[1]); return "([^/]+)"; }
          return seg.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        }).join("/");
        out.push({ file: full, re: new RegExp(`^/api/${re}/?$`), names, dynamic: names.length });
      }
    }
  })(API_DIR);
  return out.sort((a, b) => a.dynamic - b.dynamic); // static routes win over [param] routes
}

async function toWebRequest(req, origin) {
  const chunks = [];
  if (!["GET", "HEAD"].includes(req.method)) for await (const c of req) chunks.push(c);
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) if (typeof v === "string") headers.set(k, v);
  return new Request(new URL(req.url, origin), { method: req.method, headers, body: chunks.length ? Buffer.concat(chunks) : undefined });
}

function apiMiddleware(load) {
  return async (req, res, next) => {
    const path = (req.url || "").split("?")[0];
    if (!path.startsWith("/api/")) return next();
    const route = apiRoutes().find((r) => r.re.test(path));
    if (!route) { res.statusCode = 404; return res.end(JSON.stringify({ error: "not found" })); }
    try {
      const mod = await load(route.file);
      const fn = mod[req.method] || mod.default;
      if (typeof fn !== "function") { res.statusCode = 405; return res.end(); }
      const r = await fn(await toWebRequest(req, `http://${req.headers.host}`));
      res.statusCode = r.status;
      r.headers.forEach((v, k) => res.setHeader(k, v));
      res.end(Buffer.from(await r.arrayBuffer()));
    } catch (err) {
      console.error(err);
      res.statusCode = 500;
      res.end(JSON.stringify({ error: String(err && err.message || err) }));
    }
  };
}

// Clean URLs like Vercel's cleanUrls: /sign -> /sign.html (kept with its #hash, which the browser keeps).
function cleanUrls(root) {
  return (req, _res, next) => {
    const [path, query] = (req.url || "").split("?");
    if (path !== "/" && !/\.[a-z0-9]+$/i.test(path) && !path.startsWith("/api/") && !path.startsWith("/@") && existsSync(join(root, path + ".html"))) {
      req.url = path + ".html" + (query ? "?" + query : "");
    }
    next();
  };
}

function vercelHeaders() {
  const vercel = JSON.parse(readFileSync(join(SITE, "vercel.json"), "utf8"));
  const rules = (vercel.headers || []).map((r) => ({ re: new RegExp("^" + r.source.replace(/\(\.\*\)/g, ".*") + "$"), headers: r.headers }));
  return (req, res, next) => {
    const path = (req.url || "").split("?")[0];
    if (!path.startsWith("/api/")) for (const r of rules) if (r.re.test(path)) for (const h of r.headers) res.setHeader(h.key, h.value);
    next();
  };
}

// Unknown pages get the site's 404 page with status 404, as on Vercel (appType "mpa": no SPA fallback).
function notFound(file, roots) {
  return (req, res, next) => {
    if (req.method !== "GET" || !(req.headers.accept || "").includes("text/html")) return next();
    const path = decodeURIComponent((req.url || "/").split("?")[0]);
    const exists = (p) => roots.some((r) => existsSync(join(r, p)) && statSync(join(r, p)).isFile());
    if (exists(path) || exists(path + ".html") || exists(join(path, "index.html"))) return next();
    res.statusCode = 404;
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.end(readFileSync(file));
  };
}

export function odssDev() {
  return {
    name: "odss-dev",
    configureServer(server) {
      process.env.ODSS_RELAY_STORE ||= "memory";
      server.middlewares.use(apiMiddleware((file) => server.ssrLoadModule(file)));
      server.middlewares.use(cleanUrls(SITE));
      return () => server.middlewares.use(notFound(join(SITE, "public", "404.html"), [SITE, join(SITE, "public")]));
    },
    configurePreviewServer(server) {
      process.env.ODSS_RELAY_STORE ||= "memory";
      server.middlewares.use(vercelHeaders());
      server.middlewares.use(apiMiddleware((file) => import(pathToFileURL(file).href)));
      server.middlewares.use(cleanUrls(join(SITE, "dist")));
      return () => server.middlewares.use(notFound(join(SITE, "dist", "404.html"), [join(SITE, "dist")]));
    },
  };
}
