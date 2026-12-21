// Storage for the relay. On Vercel: Redis. Add a Redis database to the Vercel project from the
// Marketplace (Upstash); it sets KV_REST_API_URL / KV_REST_API_TOKEN (older setups) or
// UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN. Either pair works.
// Locally, `npm run dev` sets ODSS_RELAY_STORE=memory (see vite/odss-dev.js), so no database is needed.
import { Redis } from "@upstash/redis";
import { memoryStore } from "./relay.js";

let redis;
let memory;

export function relayStore() {
  if (process.env.ODSS_RELAY_STORE === "memory") return (memory ||= memoryStore());
  return redisStore();
}

export function redisStore() {
  if (!redis) {
    const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
    const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
    if (!url || !token) throw new Error("Redis is not configured: add an Upstash Redis database to the Vercel project");
    // Values are stored as raw JSON text; don't let the client re-encode them.
    redis = new Redis({ url, token, automaticDeserialization: false, enableAutoPipelining: false });
  }
  return {
    get: (key) => redis.get(key),
    setOnce: async (key, value, ttl) => (await redis.set(key, value, { nx: true, ex: ttl })) === "OK",
  };
}
