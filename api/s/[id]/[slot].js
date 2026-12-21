// Vercel function for /api/s/:id/:slot. See lib/relay.js for the protocol.
import { handleRelay } from "../../../lib/relay.js";
import { relayStore } from "../../../lib/store.js";

async function handler(request) {
  const parts = new URL(request.url).pathname.split("/");
  const slot = parts.pop();
  const id = parts.pop();
  try {
    return await handleRelay(request, id, slot, relayStore());
  } catch (err) {
    console.error(err);
    return Response.json({ error: "relay unavailable" }, { status: 503, headers: { "Access-Control-Allow-Origin": "*" } });
  }
}

export const GET = handler;
export const PUT = handler;
export const OPTIONS = handler;
