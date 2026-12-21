// Signing-window logic without UI: the relay hand-off, decoding requests, and submitting.
// Same rules as before the React rebuild; the shared code is window.ODSS (public/js/payroll.js,
// public/js/vault.js) on top of window.StellarSdk (public/vendor/stellar-sdk.min.js).

export const ODSS = window.ODSS;
export const S = window.StellarSdk;
export const NET = ODSS.CONFIG.network;
export const SESSION_RE = /^[A-Za-z0-9_-]{22,64}$/;

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function relay(sessionId, slot, body) {
  const opts = body === undefined ? {} : { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
  return fetch("/api/s/" + encodeURIComponent(sessionId) + "/" + slot, opts).then((r) => {
    if (r.status === 204) return null;
    return r.json().then((j) => {
      if (!r.ok) throw new Error(j && j.error ? j.error : "relay error " + r.status);
      return j;
    });
  });
}

// The sidebar opens this window first and uploads the request right after, so wait for it.
export async function waitForRequest(sessionId) {
  const deadline = Date.now() + 90 * 1000;
  for (;;) {
    const req = await relay(sessionId, "request");
    if (req) return req;
    if (Date.now() > deadline) throw new Error("This signing link has expired or was never used. Start again from the ODSS sidebar.");
    await sleep(1000);
  }
}

/** Classic payroll transaction (pay from wallet). Throws if it can't be shown safely. */
export function describePay(req) {
  const info = ODSS.describeTx(req.xdr, NET.passphrase);
  const rows = info.payments.map((p, i) => ({
    n: i + 1,
    name: (req.names && req.names[i]) || "",
    destination: p.destination,
    amount: ODSS.fromStroops(ODSS.toStroops(p.amount)) + " " + p.code,
  }));
  const warnings = info.totals
    .filter((x) => x.code === NET.usdc.code && x.issuer !== NET.usdc.issuer)
    .map((x) => "This " + x.code + " is not issued by Circle's testnet issuer.");
  return {
    info,
    rows,
    total: info.totals.map((x) => x.amount + " " + x.code).join(" + "),
    source: info.source,
    feeXlm: ODSS.fromStroops(BigInt(info.feeMaxStroops)),
    expiresAt: info.expiresAt || null,
    warnings,
  };
}

/** One or more Soroban vault transactions (create, deposit, or pay in batches). */
export function describeVault(req) {
  const V = ODSS.vault;
  const txs = Array.isArray(req.txs) ? req.txs : [];
  if (!txs.length || txs.length > Math.ceil(V.CONFIG.maxRows / V.CONFIG.maxPaymentsPerCall)) throw new Error("unexpected number of transactions");
  const items = txs.map((t) => {
    const tx = S.TransactionBuilder.fromXDR(t.xdr, NET.passphrase);
    const d = V.describeVaultTx(tx);
    d.hash = ODSS.txHash(tx);
    d.xdr = t.xdr;
    d.names = t.names || [];
    d.sequence = BigInt(tx.sequence);
    d.expiresAt = tx.timeBounds ? new Date(Number(tx.timeBounds.maxTime) * 1000) : null;
    d.feeMaxStroops = BigInt(tx.fee);
    return d;
  });
  items.forEach((d, i) => {
    if (d.source !== items[0].source) throw new Error("the transactions come from different accounts");
    if (i && d.sequence !== items[i - 1].sequence + 1n) throw new Error("the transactions are not in order");
    if (items.length > 1 && d.kind !== "vault-pay") throw new Error("only payroll batches can be signed together");
  });
  const first = items[0];
  let n = 0;
  let total = 0n;
  // Only payroll batches carry payment rows; create and deposit have none.
  const batches = first.kind !== "vault-pay" ? [] : items.map((d, b) => ({
    label: "Batch " + (b + 1) + " · " + d.payments.length + " rows · " + d.total + " USDC",
    rows: d.payments.map((p, i) => {
      n++;
      total += ODSS.toStroops(p.amount);
      return { n, name: d.names[i] || "", destination: p.destination, amount: p.amount + " USDC" };
    }),
  }));
  return {
    items,
    first,
    kind: first.kind,
    source: first.source,
    vaultId: first.vaultId,
    batches,
    rowCount: n,
    total: ODSS.fromStroops(total) + " USDC",
    feeXlm: ODSS.fromStroops(items.reduce((t, d) => t + d.feeMaxStroops, 0n)),
    expiresAt: first.expiresAt,
  };
}

/** Checks the wallet's answer to connect() against the request. Returns an error message or null. */
export function checkWallet(r, expectedAddress, role) {
  if (r.networkPassphrase && r.networkPassphrase !== NET.passphrase) {
    return r.walletName + " is on " + (r.network || "another network") + ". Switch it to Testnet" + (expectedAddress ? "." : " and try again.");
  }
  if (expectedAddress && r.address !== expectedAddress) {
    return r.walletName + " is on account " + ODSS.shortAddress(r.address) + ". Switch to " + role + " " + ODSS.shortAddress(expectedAddress) + ".";
  }
  return null;
}

/** Parses a signed XDR and checks it is the exact transaction shown, signed by `source` for Testnet. */
export function checkSigned(signedXdr, hash, source) {
  const tx = S.TransactionBuilder.fromXDR(signedXdr, NET.passphrase);
  if (ODSS.txHash(tx) !== hash) throw new Error("The wallet changed the transaction while signing; not sending it.");
  // A valid signature by the payroll account over the Testnet hash proves the wallet signed this
  // exact transaction for Testnet, even for wallets that can't report their network.
  if (!ODSS.isSignedBy(tx, source)) throw new Error("The wallet's signature is not valid for this Testnet transaction (is the wallet on Testnet?). Nothing was sent.");
  return tx;
}

/** Submits a classic payroll transaction through Horizon, with a fallback check on timeouts. */
export async function submitClassic(signedXdr, info, onStatus) {
  const tx = checkSigned(signedXdr, info.hash, info.source);
  onStatus("Sending to Stellar " + NET.name + "…");
  try {
    const res = await ODSS.horizon().submitTransaction(tx);
    return res.hash;
  } catch (err) {
    const code = err && err.response && err.response.status;
    if (code && code !== 504) throw new Error(ODSS.horizonErrorMessage(err));
    // Timeout or network trouble: the tx may still land. Look for it before giving up.
    onStatus("Stellar is slow to answer; checking whether the payment went through…");
    const until = Date.now() + 60 * 1000;
    for (;;) {
      try {
        await ODSS.verifyOnChain(info.hash, info.source, info.payments.length);
        return info.hash;
      } catch (e) {
        if (e && e.response && e.response.status === 404 && Date.now() < until) { await sleep(3000); continue; }
        throw new Error(ODSS.horizonErrorMessage(err));
      }
    }
  }
}
