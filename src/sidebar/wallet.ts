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
    if (waited >= 20_000) throw new Error("Could not reach WalletConnect. Check your connection, then close and reopen this sidebar.");
    await sleep(250);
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
async function pair(wc: WalletConnectModule, signal: AbortSignal): Promise<string> {
  stopIfCancelled(signal);
  let stop = () => {};
  const closed = new Promise<never>((_, reject) => {
    const cancel = () => reject(new Cancelled("Not connected."));
    let wasOpen = false;
    const unsubscribe = wc.modal.subscribeState(({ open }) => {
      // The kit also closes the window itself right after an approval, so give that a moment to arrive.
      if (wasOpen && !open) setTimeout(cancel, 1500);
      wasOpen = open;
    });
    signal.addEventListener("abort", cancel);
    stop = () => {
      unsubscribe();
      signal.removeEventListener("abort", cancel);
    };
  });
  try {
    const { address } = await Promise.race([wc.getAddress(), closed]);
    return address;
  } catch (err) {
    if (err instanceof Cancelled) throw err;
    throw new Error("Wallet not connected: " + errorText(err));
  } finally {
    stop();
    void wc.modal.close();
  }
}

export async function connectWallet(signal: AbortSignal): Promise<string> {
  const wc = await start();
  const before = await liveSessions(wc);
  const address = await pair(wc, signal);
  await Promise.all(before.map((s) => endSession(wc, s)));
  await liveSessions(wc);
  if (!hasSession(address)) throw new Error("The wallet did not connect on Testnet. Switch it to Testnet and try again.");
  return address;
}

/** Makes sure the phone is still connected for `address`, showing the QR code again if it isn't. */
export async function ensureConnected(address: string, signal: AbortSignal): Promise<void> {
  const wc = await start();
  await liveSessions(wc);
  if (hasSession(address)) return;
  const got = await pair(wc, signal);
  await liveSessions(wc);
  if (got !== address && !hasSession(address)) throw new Error("That is a different wallet. Connect the one shown above, or use Change wallet.");
}

/** Asks the phone to sign. Nothing is sent to Stellar here, so cancelling is always safe. */
export async function signWithWallet(xdr: string, address: string, signal: AbortSignal): Promise<string> {
  const wc = await start();
  stopIfCancelled(signal);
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
