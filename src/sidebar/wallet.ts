// Phone wallets over WalletConnect: the QR code and the signing requests both live in the sidebar.
// WalletConnect passes on encrypted messages between the sidebar and the phone; ODSS runs no server.
import { StellarWalletsKit } from "@creit.tech/stellar-wallets-kit/sdk";
import { WALLET_CONNECT_ID, WalletConnectModule, WalletConnectTargetChain } from "@creit.tech/stellar-wallets-kit/modules/wallet-connect";
import { wcSessionPaths } from "@creit.tech/stellar-wallets-kit/state";
import { Networks } from "@creit.tech/stellar-wallets-kit/types";
import { mainnet } from "@reown/appkit/networks";
import { errorText, sleep } from "../shared/payroll.ts";

export const WALLET_ID = WALLET_CONNECT_ID;
export class Cancelled extends Error {}

function stopIfCancelled(signal: AbortSignal): void {
  if (signal.aborted) throw new Cancelled("Cancelled. Nothing was sent.");
}

const projectId = import.meta.env.VITE_WC_PROJECT_ID;
const metadata = {
  name: "ODSS",
  description: "Stellar payroll for Google Sheets (Testnet)",
  url: "https://odss.beaconmcu.space",
  icons: ["https://odss.beaconmcu.space/icon-128.png"],
};

let started: WalletConnectModule | undefined;
let listening = false;
let pairing = false; // while the QR code is wanted
let unopened: Promise<string> | null = null; // a connection attempt whose QR code never appeared, reused by the next try
let relayError = ""; // the last thing WalletConnect's server complained about

const CONNECT_LIMIT = 25_000;
const refused = () => /unauthori[sz]ed|not allowed|3000/i.test(relayError);

class Unreachable extends Error {}

function unreachable(): Unreachable {
  if (refused()) return new Unreachable("WalletConnect refused this sidebar. In the WalletConnect dashboard, add this to the allowed domains: " + location.origin + " (changes take about 15 minutes)");
  return new Unreachable("Could not reach WalletConnect. Check your connection, turn off any ad blocker or VPN for this page, and make sure the WalletConnect dashboard allows " + location.origin + "." + (relayError ? " (" + relayError + ")" : ""));
}

/** Waits until `ready`, and gives up with a clear message when WalletConnect refuses or takes too long. */
async function waitFor(ready: () => boolean, signal: AbortSignal): Promise<void> {
  for (let waited = 0; !ready(); waited += 250) {
    stopIfCancelled(signal);
    if (refused() || waited >= CONNECT_LIMIT) throw unreachable();
    await sleep(250);
  }
}

async function start(): Promise<WalletConnectModule> {
  if (!started) {
    started = new WalletConnectModule({
      projectId,
      metadata,
      allowedChains: [WalletConnectTargetChain.TESTNET],
      appKitOptions: {
        projectId,
        metadata,
        networks: [mainnet], // AppKit needs one and has no Stellar entry; requests use allowedChains above
        features: { analytics: false, email: false, socials: false },
        allWallets: "HIDE", // its wallet list is mostly not Stellar
        themeMode: "light",
        themeVariables: { "--w3m-accent": "#111111" },
      },
    });
    StellarWalletsKit.init({ modules: [started], network: Networks.TESTNET });
  }
  // The module connects to WalletConnect in the background and reports failures nowhere, so wait for it here.
  for (let waited = 0; !(await started.isAvailable()); waited += 250) {
    if (waited >= CONNECT_LIMIT) throw new Error("WalletConnect did not start. Close and reopen this sidebar, then try again.");
    await sleep(250);
  }
  if (!listening) {
    listening = true;
    const wc = started;
    wc.signClient.core.relayer.on("relayer_error", (err: unknown) => (relayError = errorText(err)));
    wc.signClient.core.relayer.on("relayer_connect", () => (relayError = ""));
    // A slow attempt can open its QR code after we gave up on it.
    wc.modal.subscribeState(({ open }) => {
      if (open && !pairing) void wc.modal.close();
    });
  }
  return started;
}

type Session = Awaited<ReturnType<WalletConnectModule["getSessions"]>>[number];
const accountsOf = (s: Session) => (s.namespaces.stellar?.accounts ?? []).filter((a) => a.startsWith(WalletConnectTargetChain.TESTNET + ":"));

// The kit keeps expired sessions in its list and would pick one of them; list only the live ones, newest first.
async function liveSessions(wc: WalletConnectModule): Promise<Session[]> {
  const live = (await wc.getSessions()).filter((s) => s.expiry * 1000 > Date.now()).sort((a, b) => b.expiry - a.expiry);
  wcSessionPaths.value = live.flatMap((s) => accountsOf(s).map((a) => ({ publicKey: a.split(":")[2]!, topic: s.topic })));
  return live;
}

const hasSession = (address: string) => wcSessionPaths.value.some((p) => p.publicKey === address);

const endSession = (wc: WalletConnectModule, s: Session) =>
  wc.signClient.disconnect({ topic: s.topic, reason: { code: 6000, message: "Disconnected in ODSS" } }).catch(() => {});

/** Shows the QR code and resolves to the address the phone approved. Closing the QR window cancels. */
async function pair(wc: WalletConnectModule, signal: AbortSignal, onQr: () => void): Promise<string> {
  stopIfCancelled(signal);
  relayError = "";
  pairing = true;
  let shown = false;
  let stop = () => {};
  const closed = new Promise<never>((_, reject) => {
    const cancel = () => reject(new Cancelled("Not connected."));
    let wasOpen = false;
    const unsubscribe = wc.modal.subscribeState(({ open }) => {
      // The kit also closes the window itself right after an approval, so give that a moment to arrive.
      if (wasOpen && !open) setTimeout(cancel, 1500);
      wasOpen = open;
      if (!open || shown) return;
      shown = true;
      unopened = null;
      onQr();
    });
    signal.addEventListener("abort", cancel);
    stop = () => {
      unsubscribe();
      signal.removeEventListener("abort", cancel);
    };
  });
  try {
    unopened ??= wc.getAddress().then(({ address }) => address).finally(() => (unopened = null));
    const approved = unopened;
    approved.catch(() => {}); // it may fail after we stopped waiting
    await Promise.race([waitFor(() => shown, signal), approved, closed]);
    return await Promise.race([approved, closed]);
  } catch (err) {
    if (err instanceof Cancelled || err instanceof Unreachable) throw err;
    if (!shown) {
      relayError ||= errorText(err);
      throw unreachable();
    }
    throw new Error("Wallet not connected: " + errorText(err));
  } finally {
    pairing = false;
    if (refused()) unopened = null; // that attempt can't recover
    stop();
    await wc.modal.close(); // finish closing before another attempt can open its own
  }
}

export async function connectWallet(signal: AbortSignal, onQr: () => void): Promise<string> {
  const wc = await start();
  const before = await liveSessions(wc);
  const address = await pair(wc, signal, onQr);
  await Promise.all(before.map((s) => endSession(wc, s)));
  await liveSessions(wc);
  if (!hasSession(address)) throw new Error("The wallet did not connect on Testnet. Switch it to Testnet and try again.");
  return address;
}

/** Makes sure the phone is still connected for `address`, showing the QR code again if it isn't. */
export async function ensureConnected(address: string, signal: AbortSignal, onQr: () => void): Promise<void> {
  const wc = await start();
  await liveSessions(wc);
  if (hasSession(address)) return;
  const got = await pair(wc, signal, onQr);
  await liveSessions(wc);
  if (got !== address && !hasSession(address)) throw new Error("That is a different wallet. Connect the one shown above, or use Change wallet.");
}

/** Asks the phone to sign. Nothing is sent to Stellar here, so cancelling is always safe. */
export async function signWithWallet(xdr: string, address: string, signal: AbortSignal): Promise<string> {
  const wc = await start();
  const relayer = wc.signClient.core.relayer;
  if (!relayer.connected) {
    relayError = "";
    relayer.transportOpen().catch(() => {});
  }
  await waitFor(() => relayer.connected, signal);
  const aborted = new Promise<never>((_, reject) => {
    signal.addEventListener("abort", () => reject(new Cancelled("Cancelled. Nothing was sent. If your phone still shows the request, reject it there.")), { once: true });
  });
  try {
    const { signedTxXdr } = await Promise.race([wc.signTransaction(xdr, { networkPassphrase: Networks.TESTNET, address }), aborted]);
    if (!signedTxXdr) throw new Error("it returned no signed transaction");
    return signedTxXdr;
  } catch (err) {
    if (err instanceof Cancelled) throw err;
    throw new Error("The wallet did not sign: " + errorText(err));
  }
}

export async function disconnectWallet(): Promise<void> {
  const wc = await start();
  await Promise.all((await wc.getSessions()).map((s) => endSession(wc, s)));
  wcSessionPaths.value = [];
}
