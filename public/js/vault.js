/*
 * ODSS payroll vault client (Soroban). Load after payroll.js; adds `ODSS.vault`.
 *
 * One vault per business wallet: every wallet deploys the same uploaded vault Wasm with the same
 * salt, so its vault address is derived from the wallet address alone. That lets ODSS find a
 * wallet's existing vault instead of creating a second one, and lets the signing page check that
 * a request touches only the signer's own vault.
 */
(function (root) {
  "use strict";

  var ODSS = root.ODSS;
  var CFG = ODSS.CONFIG;

  var VAULT = {
    rpcUrl: "https://soroban-testnet.stellar.org",
    // payroll-vault v1, uploaded to testnet (contracts/payroll-vault).
    wasmHash: "bff6cc0a8df909d40d23781c2d75c358ce1fed209980f2b133fdca94c3998077",
    // The deploy salt is sha256(saltLabel): fixed, so each wallet has exactly one vault address.
    saltLabel: "odss-payroll-vault",
    // Testnet USDC's Stellar Asset Contract (Circle's issuer GBBD47…LFLA5).
    tokenId: "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA",
    maxPaymentsPerCall: 50, // must match MAX_PAYMENTS in the contract
    maxRows: 200, // at most 4 vault calls (4 wallet approvals) per payroll run
  };

  function sdk() { return root.StellarSdk; }
  function rpc() { return new (sdk().rpc.Server)(VAULT.rpcUrl); }

  function hexToBytes(hex) {
    var out = new Uint8Array(hex.length / 2);
    for (var i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16);
    return out;
  }
  function bytesToHex(b) {
    var s = "";
    for (var i = 0; i < b.length; i++) s += (b[i] < 16 ? "0" : "") + b[i].toString(16);
    return s;
  }
  function saltBytes() { return sdk().hash(new TextEncoder().encode(VAULT.saltLabel)); }

  /** The vault address a wallet gets when it creates its vault. */
  function vaultIdFor(owner) {
    var S = sdk();
    var preimage = S.xdr.HashIdPreimage.envelopeTypeContractId(
      new S.xdr.HashIdPreimageContractId({
        networkId: S.hash(new TextEncoder().encode(CFG.network.passphrase)),
        contractIdPreimage: S.xdr.ContractIdPreimage.contractIdPreimageFromAddress(
          new S.xdr.ContractIdPreimageFromAddress({ address: new S.Address(owner).toScAddress(), salt: saltBytes() })
        ),
      })
    );
    return S.StrKey.encodeContract(S.hash(preimage.toXDR()));
  }

  function vaultExists(vaultId) {
    var key = new (sdk().Contract)(vaultId).getFootprint(); // the contract instance entry
    return rpc().getLedgerEntries(key).then(function (r) { return r.entries && r.entries.length > 0; });
  }

  /** Read-only call through simulation. Resolves to the native JS value. */
  function read(vaultId, fn, caller) {
    var S = sdk();
    var tx = new S.TransactionBuilder(new S.Account(caller, "0"), { fee: "100", networkPassphrase: CFG.network.passphrase })
      .addOperation(new S.Contract(vaultId).call(fn))
      .setTimeout(30)
      .build();
    return rpc().simulateTransaction(tx).then(function (sim) {
      if (S.rpc.Api.isSimulationError(sim)) throw new Error("vault " + fn + "() failed: " + sim.error);
      return S.scValToNative(sim.result.retval);
    });
  }

  /**
   * Finds the wallet's vault. Resolves to
   * { id, exists, owner, isOwner, version, balance (string), balanceStroops (bigint) }.
   */
  function getVault(wallet) {
    var id = vaultIdFor(wallet);
    return vaultExists(id).then(function (exists) {
      if (!exists) return { id: id, exists: false };
      return Promise.all([read(id, "owner", wallet), read(id, "version", wallet), read(id, "balance", wallet)]).then(function (r) {
        var bal = BigInt(r[2]);
        return { id: id, exists: true, owner: r[0], isOwner: r[0] === wallet, version: r[1], balanceStroops: bal, balance: ODSS.fromStroops(bal) };
      });
    });
  }

  function prepare(wallet, ops, account) {
    var S = sdk();
    var server = rpc();
    var acct = account ? Promise.resolve(account) : ODSS.horizon().loadAccount(wallet);
    return acct.then(function (a) {
      var b = new S.TransactionBuilder(a, { fee: String(CFG.baseFeeStroops), networkPassphrase: CFG.network.passphrase });
      ops.forEach(function (op) { b.addOperation(op); });
      var tx = b.setTimeout(CFG.txTimeoutSeconds).build();
      return server.prepareTransaction(tx).then(
        function (prepared) { return { xdr: prepared.toXDR(), hash: ODSS.txHash(prepared) }; },
        function (err) { throw new Error(simErrorMessage(err)); }
      );
    });
  }

  var CONTRACT_ERRORS = {
    1: "no payments", 2: "too many payments in one call", 3: "an amount is not positive",
    4: "the vault balance is too low", 5: "no pending owner", 6: "a row pays the vault itself",
  };
  function simErrorMessage(err) {
    var msg = (err && err.message) || String(err);
    var m = /Error\(Contract, #(\d+)\)/.exec(msg);
    if (m && CONTRACT_ERRORS[m[1]]) return "Vault refused: " + CONTRACT_ERRORS[m[1]];
    if (/Error\(Auth, InvalidAction\)|require_auth/.test(msg)) return "Vault refused: only the vault owner can do this";
    return "Vault call failed: " + msg.split("\n")[0];
  }

  /** Transaction that deploys the wallet's vault, owned by the wallet. */
  function buildCreateVaultTx(wallet) {
    var S = sdk();
    var op = S.Operation.createCustomContract({
      address: new S.Address(wallet),
      wasmHash: hexToBytes(VAULT.wasmHash),
      salt: saltBytes(),
      constructorArgs: [new S.Address(wallet).toScVal(), new S.Address(VAULT.tokenId).toScVal()],
    });
    return prepare(wallet, [op]).then(function (r) { r.vaultId = vaultIdFor(wallet); return r; });
  }

  function i128(stroops) { return sdk().nativeToScVal(BigInt(stroops), { type: "i128" }); }

  function buildDepositTx(wallet, amount) {
    var S = sdk();
    var a = ODSS.normalizeAmount(amount);
    if (a.error) return Promise.reject(new Error(a.error));
    var op = new S.Contract(vaultIdFor(wallet)).call("deposit", new S.Address(wallet).toScVal(), i128(a.stroops));
    return prepare(wallet, [op]).then(function (r) { r.amount = a.amount; return r; });
  }

  function paymentsScVal(payments) {
    var S = sdk();
    return S.xdr.ScVal.scvVec(payments.map(function (p) {
      // Soroban structs are maps with symbol keys in sorted order.
      return S.xdr.ScVal.scvMap([
        new S.xdr.ScMapEntry({ key: S.xdr.ScVal.scvSymbol("amount"), val: i128(ODSS.toStroops(p.amount)) }),
        new S.xdr.ScMapEntry({ key: S.xdr.ScVal.scvSymbol("to"), val: new S.Address(p.address).toScVal() }),
      ]);
    }));
  }

  /**
   * Splits payments into vault pay() calls of at most 50 rows and prepares one transaction each,
   * with consecutive sequence numbers so they can be signed together and sent in order.
   * Resolves to [{ xdr, hash, payments, batch }].
   */
  function buildVaultPayTxs(wallet, payments) {
    var S = sdk();
    if (!payments.length) return Promise.reject(new Error("nothing to pay"));
    if (payments.length > VAULT.maxRows) return Promise.reject(new Error("at most " + VAULT.maxRows + " rows per vault payroll"));
    var chunks = [];
    for (var i = 0; i < payments.length; i += VAULT.maxPaymentsPerCall) chunks.push(payments.slice(i, i + VAULT.maxPaymentsPerCall));
    var base = Math.floor(Date.now() / 1000) * 100;
    var vault = new S.Contract(vaultIdFor(wallet));
    return ODSS.horizon().loadAccount(wallet).then(function (account) {
      var out = [];
      return chunks.reduce(function (p, chunk, k) {
        return p.then(function () {
          var batch = base + k;
          var op = vault.call("pay", paymentsScVal(chunk), S.nativeToScVal(BigInt(batch), { type: "u64" }));
          return prepare(wallet, [op], account).then(function (r) {
            out.push({ xdr: r.xdr, hash: r.hash, payments: chunk, batch: batch });
          });
        });
      }, Promise.resolve()).then(function () { return out; });
    });
  }

  // ---------- describing a vault transaction for the signing page ----------

  function addrOf(scAddress) { return sdk().Address.fromScAddress(scAddress).toString(); }
  // SDK 17 decodes XDR unions into plain objects with a `type` field.
  function tagOf(u) { return u && (u.type || (typeof u.switch === "function" ? u.switch().name : undefined)); }
  function bytesOf(v) { return v instanceof Uint8Array ? v : v && v.value instanceof Uint8Array ? v.value : v; }
  function textOf(v) {
    if (typeof v === "string") return v;
    if (v && v.bytes instanceof Uint8Array) return new TextDecoder().decode(v.bytes);
    if (v instanceof Uint8Array) return new TextDecoder().decode(v);
    return String(v);
  }

  /**
   * Decodes a vault transaction and refuses anything other than: creating the signer's own vault
   * from the ODSS Wasm, or calling deposit/pay on the signer's own vault.
   */
  function describeVaultTx(tx) {
    var S = sdk();
    if (tx.operations.length !== 1 || tx.operations[0].type !== "invokeHostFunction") throw new Error("not a vault transaction");
    var op = tx.operations[0];
    if (op.source && op.source !== tx.source) throw new Error("the operation spends from another account");
    var source = tx.source;
    var mine = vaultIdFor(source);
    var fn = op.func;
    var kind = tagOf(fn);

    // Only source-account authorization: the wallet signs the envelope and nothing else.
    (op.auth || []).forEach(function (a) {
      if (tagOf(a.credentials) !== "sorobanCredentialsSourceAccount") throw new Error("the transaction asks for extra authorizations");
    });

    if (kind === "hostFunctionTypeCreateContractV2") {
      var args = fn.createContractV2;
      var exe = args.executable;
      if (tagOf(exe) !== "contractExecutableWasm" || bytesToHex(bytesOf(exe.wasmHash)) !== VAULT.wasmHash) throw new Error("this is not the ODSS vault code");
      var pre = args.contractIdPreimage;
      if (tagOf(pre) !== "contractIdPreimageFromAddress") throw new Error("unexpected deploy type");
      if (addrOf(pre.fromAddress.address) !== source || bytesToHex(bytesOf(pre.fromAddress.salt)) !== bytesToHex(saltBytes())) throw new Error("unexpected vault address");
      var cargs = args.constructorArgs.map(function (v) { return S.scValToNative(v); });
      if (cargs.length !== 2 || cargs[0] !== source || cargs[1] !== VAULT.tokenId) throw new Error("the vault would not be owned by you or would hold another token");
      return { kind: "create-vault", source: source, vaultId: mine };
    }

    if (kind !== "hostFunctionTypeInvokeContract") throw new Error("unsupported vault action");
    var call = fn.invokeContract;
    var target = addrOf(call.contractAddress);
    if (target !== mine) throw new Error("this transaction targets a contract that is not your ODSS vault");
    var name = textOf(call.functionName);
    var vals = call.args;
    if (name === "deposit") {
      if (vals.length !== 2 || S.scValToNative(vals[0]) !== source) throw new Error("unexpected deposit");
      return { kind: "vault-deposit", source: source, vaultId: mine, amount: ODSS.fromStroops(BigInt(S.scValToNative(vals[1]))) };
    }
    if (name === "pay") {
      if (vals.length !== 2) throw new Error("unexpected pay call");
      var payments = S.scValToNative(vals[0]).map(function (p) {
        return { destination: String(p.to), amount: ODSS.fromStroops(BigInt(p.amount)), code: "USDC" };
      });
      var total = payments.reduce(function (t, p) { return t + ODSS.toStroops(p.amount); }, 0n);
      return { kind: "vault-pay", source: source, vaultId: mine, batch: String(S.scValToNative(vals[1])), payments: payments, total: ODSS.fromStroops(total) };
    }
    throw new Error("the vault function " + name + " is not allowed here");
  }

  /** Sends a signed Soroban transaction and waits for the result. Resolves to the tx hash. */
  function submitSoroban(signedXdr) {
    var S = sdk();
    var server = rpc();
    var tx = S.TransactionBuilder.fromXDR(signedXdr, CFG.network.passphrase);
    return server.sendTransaction(tx).then(function (sent) {
      if (sent.status === "ERROR" || sent.status === "TRY_AGAIN_LATER") {
        throw new Error("Stellar rejected the transaction (" + sent.status + ")");
      }
      var hash = sent.hash;
      var until = Date.now() + 90 * 1000;
      function poll() {
        return server.getTransaction(hash).then(function (r) {
          if (r.status === "SUCCESS") return hash;
          if (r.status === "FAILED") throw new Error("The vault transaction failed on chain");
          if (Date.now() > until) throw new Error("Timed out waiting for the vault transaction");
          return new Promise(function (res) { setTimeout(res, 2000); }).then(poll);
        });
      }
      return poll();
    });
  }

  ODSS.vault = {
    CONFIG: VAULT,
    vaultIdFor: vaultIdFor,
    getVault: getVault,
    read: read,
    buildCreateVaultTx: buildCreateVaultTx,
    buildDepositTx: buildDepositTx,
    buildVaultPayTxs: buildVaultPayTxs,
    describeVaultTx: describeVaultTx,
    submitSoroban: submitSoroban,
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
