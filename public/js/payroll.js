/*
 * ODSS shared payroll logic.
 *
 * Loaded by three places, so it is a plain script that attaches `ODSS` to the global object:
 *   - the Google Sheets sidebar (Apps Script HTML),   <script src="https://<site>/js/payroll.js">
 *   - the signing page on our site (sign.html),
 *   - the Node test scripts (evaluated with vm after setting globalThis.StellarSdk).
 * It needs `StellarSdk` (the @stellar/stellar-sdk browser bundle) on the global object.
 */
(function (root) {
  "use strict";

  var NETWORKS = {
    testnet: {
      name: "testnet",
      horizonUrl: "https://horizon-testnet.stellar.org",
      passphrase: "Test SDF Network ; September 2015",
      friendbotUrl: "https://friendbot.stellar.org",
      explorerTx: "https://stellar.expert/explorer/testnet/tx/",
      // Circle's testnet USDC (get some at https://faucet.circle.com, pick Stellar Testnet).
      usdc: { code: "USDC", issuer: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5" },
    },
  };

  var CONFIG = {
    network: NETWORKS.testnet,
    maxPaymentsPerTx: 100, // Stellar's hard limit on operations in one transaction
    txTimeoutSeconds: 600, // the signer has 10 minutes to approve before the tx expires
    baseFeeStroops: 1000, // per operation; testnet surge pricing is rare, fee is only charged at the going rate
    memo: "ODSS payroll",
  };

  var STROOPS = 10000000n;

  function sdk() {
    var s = root.StellarSdk;
    if (!s) throw new Error("Stellar SDK is not loaded");
    return s;
  }

  function horizon() {
    return new (sdk().Horizon.Server)(CONFIG.network.horizonUrl);
  }

  function usdcAsset() {
    return new (sdk().Asset)(CONFIG.network.usdc.code, CONFIG.network.usdc.issuer);
  }

  // ---------- amounts (exact, in stroops) ----------

  function toStroops(amount) {
    var m = /^(\d+)(?:\.(\d{1,7}))?$/.exec(amount);
    if (!m) throw new Error("bad amount " + amount);
    return BigInt(m[1]) * STROOPS + BigInt(((m[2] || "") + "0000000").slice(0, 7));
  }

  function fromStroops(stroops) {
    var neg = stroops < 0n;
    var v = neg ? -stroops : stroops;
    var whole = v / STROOPS;
    var frac = (v % STROOPS).toString().padStart(7, "0").replace(/0+$/, "");
    return (neg ? "-" : "") + whole.toString() + (frac ? "." + frac : "");
  }

  /** Normalise a cell value into a Stellar amount string, or return { error }. */
  function normalizeAmount(value) {
    var s;
    if (typeof value === "number") {
      if (!isFinite(value)) return { error: "amount is not a number" };
      s = value.toFixed(7);
    } else {
      s = String(value == null ? "" : value).trim().replace(/[,\s]/g, "").replace(/^\$/, "").replace(/USDC$/i, "");
    }
    if (s === "") return { error: "amount is empty" };
    if (!/^\d+(\.\d+)?$/.test(s)) return { error: "amount '" + value + "' is not a positive number" };
    var parts = s.split(".");
    var frac = (parts[1] || "").replace(/0+$/, "");
    if (frac.length > 7) return { error: "amount has more than 7 decimal places" };
    var norm = parts[0].replace(/^0+(?=\d)/, "") + (frac ? "." + frac : "");
    var st = toStroops(norm);
    if (st <= 0n) return { error: "amount must be greater than 0" };
    if (st > 9223372036854775807n) return { error: "amount is too large" };
    return { amount: norm, stroops: st };
  }

  function isValidAddress(address) {
    return typeof address === "string" && sdk().StrKey.isValidEd25519PublicKey(address);
  }

  // ---------- validation of sheet rows ----------

  /**
   * rows: [{ row, name, address, amount }] straight from the sheet.
   * Returns { payments: [...valid], problems: [{ row, message }], totalStroops, total }.
   * Purely local checks; see checkOnChain for the Horizon checks.
   */
  function validateRows(rows, payerAddress, opts) {
    var maxPayments = (opts && opts.maxPayments) || CONFIG.maxPaymentsPerTx;
    var payments = [];
    var problems = [];
    var seen = {};
    var total = 0n;
    rows.forEach(function (r) {
      var address = String(r.address == null ? "" : r.address).trim();
      var name = String(r.name == null ? "" : r.name).trim();
      if (!address && (r.amount === "" || r.amount == null) && !name) return; // blank row, ignore
      if (!isValidAddress(address)) {
        problems.push({ row: r.row, message: "'" + (address || "(empty)") + "' is not a Stellar G... address" });
        return;
      }
      if (payerAddress && address === payerAddress) {
        problems.push({ row: r.row, message: "pays the connected wallet itself" });
        return;
      }
      var a = normalizeAmount(r.amount);
      if (a.error) {
        problems.push({ row: r.row, message: a.error });
        return;
      }
      if (seen[address]) {
        problems.push({ row: r.row, message: "same address as row " + seen[address] + " (still included)", warning: true });
      } else {
        seen[address] = r.row;
      }
      total += a.stroops;
      payments.push({ row: r.row, name: name, address: address, amount: a.amount });
    });
    if (payments.length > maxPayments) {
      problems.push({
        row: null,
        message: payments.length + " payments selected; " + ((opts && opts.limitLabel) || "one Stellar transaction holds") + " at most " + maxPayments,
      });
    }
    return { payments: payments, problems: problems, totalStroops: total, total: fromStroops(total) };
  }

  // ---------- Horizon reads ----------

  function findBalance(account, asset) {
    if (asset.isNative()) {
      var n = account.balances.find(function (b) { return b.asset_type === "native"; });
      return n ? { balance: n.balance, limit: null, authorized: true } : null;
    }
    var b = account.balances.find(function (x) {
      return x.asset_code === asset.getCode() && x.asset_issuer === asset.getIssuer();
    });
    if (!b) return null;
    return { balance: b.balance, limit: b.limit, authorized: b.is_authorized !== false };
  }

  /** Returns { exists, xlm, usdc (string|null), hasTrustline }. */
  function getWalletBalances(address, asset) {
    asset = asset || usdcAsset();
    return horizon().loadAccount(address).then(
      function (acc) {
        var xlm = findBalance(acc, sdk().Asset.native());
        var tok = findBalance(acc, asset);
        return { exists: true, xlm: xlm ? xlm.balance : "0", usdc: tok ? tok.balance : null, hasTrustline: !!tok };
      },
      function (err) {
        if (err && err.response && err.response.status === 404) return { exists: false, xlm: "0", usdc: null, hasTrustline: false };
        throw err;
      }
    );
  }

  function mapLimit(items, limit, fn) {
    var results = new Array(items.length);
    var next = 0;
    function worker() {
      if (next >= items.length) return Promise.resolve();
      var i = next++;
      return Promise.resolve(fn(items[i], i)).then(function (r) { results[i] = r; return worker(); });
    }
    var workers = [];
    for (var k = 0; k < Math.min(limit, items.length); k++) workers.push(worker());
    return Promise.all(workers).then(function () { return results; });
  }

  /**
   * Checks the payer can afford the batch and every destination can receive the asset.
   * Returns { problems: [{ row, message }], payer: balances }.
   */
  function checkOnChain(payerAddress, payments, asset) {
    asset = asset || usdcAsset();
    var server = horizon();
    var problems = [];
    var total = payments.reduce(function (t, p) { return t + toStroops(p.amount); }, 0n);

    var payerCheck = getWalletBalances(payerAddress, asset).then(function (bal) {
      if (!bal.exists) problems.push({ row: null, message: "the connected wallet is not funded on " + CONFIG.network.name });
      else if (!asset.isNative() && !bal.hasTrustline) problems.push({ row: null, message: "the connected wallet has no " + asset.getCode() + " trustline" });
      else {
        var have = toStroops(asset.isNative() ? bal.xlm : bal.usdc);
        if (have < total) problems.push({ row: null, message: "balance " + fromStroops(have) + " " + asset.getCode() + " is less than the total " + fromStroops(total) });
      }
      return bal;
    });

    var uniq = {};
    payments.forEach(function (p) { (uniq[p.address] = uniq[p.address] || []).push(p); });
    var addresses = Object.keys(uniq);
    var destChecks = mapLimit(addresses, 8, function (address) {
      var rows = uniq[address];
      var incoming = rows.reduce(function (t, p) { return t + toStroops(p.amount); }, 0n);
      function flag(msg) { rows.forEach(function (p) { problems.push({ row: p.row, message: msg }); }); }
      return server.loadAccount(address).then(
        function (acc) {
          if (asset.isNative()) return;
          var b = findBalance(acc, asset);
          if (!b) return flag("wallet has no " + asset.getCode() + " trustline, so it cannot receive " + asset.getCode());
          if (!b.authorized) return flag("wallet is not authorized to hold " + asset.getCode());
          if (toStroops(b.balance) + incoming > toStroops(b.limit)) flag("payment would exceed the wallet's trustline limit");
        },
        function (err) {
          if (err && err.response && err.response.status === 404) {
            flag(asset.isNative() ? "account does not exist yet (needs at least 1 XLM to create)" : "account does not exist on " + CONFIG.network.name);
            return;
          }
          flag("could not check wallet: " + (err && err.message ? err.message : err));
        }
      );
    });

    return Promise.all([payerCheck, destChecks]).then(function (r) {
      return { problems: problems, payer: r[0] };
    });
  }

  // ---------- transaction ----------

  /** Builds the unsigned payroll transaction. Resolves to { xdr, hash, operations }. */
  function buildPayrollTx(payerAddress, payments, opts) {
    opts = opts || {};
    var S = sdk();
    var asset = opts.asset || usdcAsset();
    if (!payments.length) return Promise.reject(new Error("nothing to pay"));
    if (payments.length > CONFIG.maxPaymentsPerTx) {
      return Promise.reject(new Error("at most " + CONFIG.maxPaymentsPerTx + " payments per transaction"));
    }
    return horizon().loadAccount(payerAddress).then(function (account) {
      var b = new S.TransactionBuilder(account, {
        fee: String(CONFIG.baseFeeStroops),
        networkPassphrase: CONFIG.network.passphrase,
      });
      payments.forEach(function (p) {
        b.addOperation(S.Operation.payment({ destination: p.address, asset: asset, amount: p.amount }));
      });
      var memo = opts.memo === undefined ? CONFIG.memo : opts.memo;
      if (memo) b.addMemo(S.Memo.text(memo));
      b.setTimeout(opts.timeoutSeconds || CONFIG.txTimeoutSeconds);
      var tx = b.build();
      return { xdr: tx.toXDR(), hash: txHash(tx), operations: payments.length };
    });
  }

  /**
   * Decodes a transaction XDR into what a person needs to review before signing.
   * Throws if it holds anything other than payments, so the signing page never shows a
   * transaction it cannot fully explain.
   */
  function describeTx(xdr, passphrase) {
    var S = sdk();
    var tx = S.TransactionBuilder.fromXDR(xdr, passphrase || CONFIG.network.passphrase);
    if (tx instanceof S.FeeBumpTransaction) throw new Error("fee-bump transactions are not supported");
    var totals = {};
    var payments = tx.operations.map(function (op, i) {
      if (op.type !== "payment") throw new Error("operation " + (i + 1) + " is " + op.type + ", not a payment");
      if (op.source && op.source !== tx.source) throw new Error("operation " + (i + 1) + " spends from another account");
      var code = op.asset.isNative() ? "XLM" : op.asset.getCode();
      var key = op.asset.isNative() ? "native" : code + ":" + op.asset.getIssuer();
      totals[key] = totals[key] || { code: code, issuer: op.asset.isNative() ? null : op.asset.getIssuer(), stroops: 0n };
      totals[key].stroops += toStroops(op.amount);
      return { destination: op.destination, amount: op.amount, code: code, issuer: op.asset.isNative() ? null : op.asset.getIssuer() };
    });
    var maxTime = tx.timeBounds && Number(tx.timeBounds.maxTime);
    return {
      source: tx.source,
      sequence: tx.sequence,
      hash: txHash(tx),
      feeMaxStroops: tx.fee,
      memo: tx.memo && tx.memo.type === "text" ? memoText(tx.memo.value) : null,
      expiresAt: maxTime ? new Date(maxTime * 1000) : null,
      payments: payments,
      totals: Object.keys(totals).map(function (k) {
        var t = totals[k];
        return { code: t.code, issuer: t.issuer, amount: fromStroops(t.stroops) };
      }),
    };
  }

  function txHash(tx) {
    var bytes = tx.hash();
    var hex = "";
    for (var i = 0; i < bytes.length; i++) hex += (bytes[i] < 16 ? "0" : "") + bytes[i].toString(16);
    return hex;
  }

  /** True if `tx` carries a valid signature by `address` over its hash on the configured network. */
  function isSignedBy(tx, address) {
    var kp = sdk().Keypair.fromPublicKey(address);
    var hash = tx.hash();
    return tx.signatures.some(function (d) {
      // SDK 17 exposes `signature` as a property; older versions as a method.
      var sig = typeof d.signature === "function" ? d.signature() : d.signature;
      try { return kp.verify(hash, sig); } catch (e) { return false; }
    });
  }

  // Memo text decodes to bytes (Buffer/Uint8Array) from XDR; turn it back into a string.
  function memoText(value) {
    if (typeof value === "string") return value;
    try { return new TextDecoder("utf-8", { fatal: true }).decode(value); } catch (e) { return "(binary memo)"; }
  }

  /** Confirms on Horizon that `hash` is a successful payroll tx from `source` with `operations` ops. */
  function verifyOnChain(hash, source, operations) {
    return horizon().transactions().transaction(hash).call().then(function (t) {
      if (!t.successful) throw new Error("transaction failed on chain");
      if (t.source_account !== source) throw new Error("transaction came from a different account");
      if (operations != null && Number(t.operation_count) !== operations) throw new Error("operation count does not match");
      return t;
    });
  }

  function horizonErrorMessage(err) {
    var extras = err && err.response && err.response.data && err.response.data.extras;
    if (extras && extras.result_codes) {
      var rc = extras.result_codes;
      var ops = (rc.operations || []).map(function (c, i) { return c === "op_success" ? null : "payment " + (i + 1) + ": " + c; }).filter(Boolean);
      return "Stellar rejected the transaction (" + rc.transaction + ")" + (ops.length ? ": " + ops.join(", ") : "");
    }
    return (err && err.message) || String(err);
  }

  function shortAddress(a) {
    return a && a.length > 12 ? a.slice(0, 5) + "…" + a.slice(-5) : a || "";
  }

  function newSessionId() {
    var bytes = new Uint8Array(16);
    root.crypto.getRandomValues(bytes);
    var s = "";
    for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return root.btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  root.ODSS = {
    CONFIG: CONFIG,
    NETWORKS: NETWORKS,
    usdcAsset: usdcAsset,
    horizon: horizon,
    toStroops: toStroops,
    fromStroops: fromStroops,
    normalizeAmount: normalizeAmount,
    isValidAddress: isValidAddress,
    validateRows: validateRows,
    getWalletBalances: getWalletBalances,
    checkOnChain: checkOnChain,
    buildPayrollTx: buildPayrollTx,
    describeTx: describeTx,
    verifyOnChain: verifyOnChain,
    horizonErrorMessage: horizonErrorMessage,
    shortAddress: shortAddress,
    newSessionId: newSessionId,
    txHash: txHash,
    isSignedBy: isSignedBy,
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
