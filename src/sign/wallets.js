/*
 * Wallet adapters for the signing window. Every adapter has the same shape:
 *   id, label, note, comingSoon?, available(): Promise<boolean>,
 *   connect(preferredWalletId?): Promise<{ address, networkPassphrase|null, network, walletId, walletName }>,
 *   sign(xdr, { networkPassphrase, address }): Promise<signedXdr>
 *
 * "kit" is Stellar Wallets Kit: one picker for Freighter (Varial), xBull, LOBSTR, Albedo, Rabet,
 * Hana and the other wallets the kit supports without extra setup.
 * Beacon has its own slot: implement it here (or as a Wallets Kit module added to `modules`).
 */
const NET = () => window.ODSS.CONFIG.network;

function errMessage(e) {
  if (!e) return "unknown error";
  if (typeof e === "string") return e;
  return e.message || (e.code != null ? "error " + e.code : String(e));
}

let kitPromise;
function loadKit() {
  kitPromise ||= import("./kit.js").then((K) => {
    K.StellarWalletsKit.init({
      modules: K.defaultModules(),
      network: K.Networks.TESTNET,
      authModal: { showInstallLabel: true },
    });
    return K.StellarWalletsKit;
  });
  return kitPromise;
}

const walletsKit = {
  id: "kit",
  label: "Choose a Stellar wallet",
  note: "Freighter (now Varial), xBull, LOBSTR, Albedo and more",
  available: () => loadKit().then(() => true, (e) => { console.error(e); return false; }),

  async connect(preferredWalletId) {
    const K = await loadKit();
    let r;
    try {
      // Reuse the wallet picked when connecting in the sidebar; fall back to the picker.
      if (preferredWalletId) {
        try { K.setWallet(preferredWalletId); r = await K.getAddress(); } catch { r = await K.authModal(); }
      } else {
        r = await K.authModal();
      }
    } catch (e) {
      throw new Error("Wallet not connected: " + errMessage(e));
    }
    if (!r || !r.address) throw new Error("Wallet not connected: The wallet returned no address");
    const mod = K.selectedModule;
    // Not every wallet can report its network; null means "unknown" and the page relies on the
    // signature check (a signature only verifies against the Testnet transaction hash).
    const n = await K.getNetwork().catch(() => null);
    return {
      address: r.address,
      networkPassphrase: n ? n.networkPassphrase : null,
      network: n ? n.network : null,
      walletId: mod ? mod.productId : preferredWalletId || "unknown",
      walletName: mod ? mod.productName : "your wallet",
    };
  },

  async sign(xdr, opts) {
    const K = await loadKit();
    let r;
    try {
      r = await K.signTransaction(xdr, { networkPassphrase: opts.networkPassphrase || NET().passphrase, address: opts.address });
    } catch (e) {
      throw new Error("The wallet did not sign: " + errMessage(e));
    }
    if (!r || !r.signedTxXdr) throw new Error("The wallet returned no signed transaction");
    if (opts.address && r.signerAddress && r.signerAddress !== opts.address) {
      throw new Error("The wallet signed with " + r.signerAddress + ", not the payroll wallet " + opts.address);
    }
    return r.signedTxXdr;
  },
};

// Slot for Beacon. Fill in connect/sign and flip `available` when it is added.
const beacon = {
  id: "beacon",
  label: "Beacon",
  note: "Coming soon",
  comingSoon: true,
  available: () => Promise.resolve(false),
  connect: () => Promise.reject(new Error("Beacon support is coming soon")),
  sign: () => Promise.reject(new Error("Beacon support is coming soon")),
};

export const WALLETS = [walletsKit, beacon];

// Local test hook: on 127.0.0.1/localhost only, a test can install its own adapters before the app
// starts (window.ODSSWallets) to sign with a throwaway testnet key. Ignored on any other host.
export function getWallets() {
  const local = ["127.0.0.1", "localhost"].includes(location.hostname);
  return local && Array.isArray(window.ODSSWallets) && window.ODSSWallets.length ? window.ODSSWallets : WALLETS;
}
