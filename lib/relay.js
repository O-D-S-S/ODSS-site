// The sign-request relay between the Google Sheets sidebar and the signing page.
//
// The sidebar runs inside Google's sandboxed iframe, where wallet extensions such as Freighter
// cannot inject, so it opens /sign on this site in a new window. The two sides exchange messages
// here, keyed by a random 128-bit session id that only they know:
//
//   PUT /api/s/:id/request   sidebar -> relay   { kind: "connect" | "pay", ... }   write-once
//   GET /api/s/:id/request   signing page reads it
//   PUT /api/s/:id/result    signing page -> relay   { ok, address | hash | error } write-once
//   GET /api/s/:id/result    sidebar polls it (204 until present)
//
// Entries expire 15 minutes after they are written. Storage is pluggable: Redis on Vercel
// (lib/store.js), memory in the local dev server.

export const SESSION_TTL_SECONDS = 15 * 60;
const MAX_BODY_BYTES = 64 * 1024;
const ID_RE = /^[A-Za-z0-9_-]{22,64}$/;
const SLOTS = new Set(["request", "result"]);

export const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, PUT, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Max-Age": "86400",
};

function json(body, status = 200) {
  return new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

/**
 * store: { get(key) -> string|null, setOnce(key, value, ttlSeconds) -> boolean (false if it existed) }
 */
export async function handleRelay(request, id, slot, store) {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (!ID_RE.test(id || "") || !SLOTS.has(slot)) return json({ error: "not found" }, 404);
  const key = `odss:s:${id}:${slot}`;

  if (request.method === "GET") {
    const value = await store.get(key);
    return value == null ? json(null, 204) : new Response(value, {
      status: 200,
      headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  }
  if (request.method !== "PUT") return json({ error: "method not allowed" }, 405);

  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) return json({ error: "body too large" }, 413);
  try {
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error();
  } catch {
    return json({ error: "body must be a JSON object" }, 400);
  }
  if (slot === "result" && (await store.get(`odss:s:${id}:request`)) == null) {
    return json({ error: "no request for this session" }, 409);
  }
  // Each slot can be written once, so a result can never be swapped after the fact.
  const stored = await store.setOnce(key, text, SESSION_TTL_SECONDS);
  return stored ? json({ ok: true }) : json({ error: `${slot} already set` }, 409);
}

/** In-memory store for local development and tests. */
export function memoryStore() {
  const m = new Map();
  return {
    async get(key) {
      const e = m.get(key);
      if (!e) return null;
      if (e.expires < Date.now()) { m.delete(key); return null; }
      return e.value;
    },
    async setOnce(key, value, ttl) {
      if ((await this.get(key)) != null) return false;
      m.set(key, { value, expires: Date.now() + ttl * 1000 });
      return true;
    },
  };
}
