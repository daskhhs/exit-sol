"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getWallets } from "@wallet-standard/app";
import bs58 from "bs58";

const CHAIN = "solana:mainnet";

// Wallet Standard objects are loosely typed on purpose: every wallet ships its own feature set.
type AnyWallet = any;

/** Phantom's older direct provider. Very reliable; used when the standard path errors. */
type LegacyPhantom = {
  isPhantom?: boolean;
  connect: () => Promise<{ publicKey: { toString(): string } }>;
  disconnect: () => Promise<void>;
  request: (args: { method: string; params: unknown }) => Promise<{ signature: string }>;
};
const legacyPhantom = (): LegacyPhantom | null => {
  if (typeof window === "undefined") return null;
  const p = (window as any).phantom?.solana;
  return p?.isPhantom ? (p as LegacyPhantom) : null;
};

const usable = (w: AnyWallet) =>
  Array.isArray(w?.chains) &&
  w.chains.includes(CHAIN) &&
  w.features?.["standard:connect"] &&
  w.features?.["solana:signAndSendTransaction"];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const codeOf = (e: unknown): number | undefined => {
  const c = (e as any)?.code ?? (e as any)?.error?.code;
  return typeof c === "number" ? c : undefined;
};
const msgOf = (e: unknown) => (e instanceof Error ? e.message : typeof e === "string" ? e : (e as any)?.message ?? "");

export const isUserRejection = (e: unknown) => codeOf(e) === 4001 || /reject|denied|cancel|declin|closed/i.test(msgOf(e));

/** Turn any wallet error into one plain sentence a person can act on. */
export function walletErrorMessage(name: string, e: unknown, action: "connect" | "sign"): string {
  const code = codeOf(e);
  const msg = msgOf(e);
  if (isUserRejection(e)) return action === "connect" ? `You closed the ${name} request.` : "You cancelled the sell. Nothing moved.";
  if (code === -32002 || /already (pending|open)|resource not available/i.test(msg))
    return `${name} already has a request open. Finish or close it in ${name}, then try again.`;
  if (/lock/i.test(msg)) return `${name} is locked. Unlock it and try again.`;
  if (code === -32603 || /unexpected|internal/i.test(msg))
    return `${name} hit an internal error. Close any ${name} popups, refresh this page and try again.`;
  if (/insufficient|not enough/i.test(msg)) return "Not enough SOL to pay the network fee.";
  return `${name} said: ${msg || "something went wrong"}. Try again.`;
}

type Mode = "standard" | "legacy";

export function useWallet() {
  const [wallets, setWallets] = useState<AnyWallet[]>([]);
  const [wallet, setWallet] = useState<AnyWallet | null>(null);
  const [address, setAddress] = useState<string | null>(null);
  const mode = useRef<Mode>("standard");
  const offEvents = useRef<(() => void) | null>(null);

  useEffect(() => {
    const { get, on } = getWallets();
    const sync = () => setWallets(get().filter(usable));
    sync();
    const off1 = on("register", sync);
    const off2 = on("unregister", sync);
    return () => {
      off1();
      off2();
      offEvents.current?.();
    };
  }, []);

  const reset = useCallback(() => {
    offEvents.current?.();
    offEvents.current = null;
    setWallet(null);
    setAddress(null);
  }, []);

  /** Follow account switches and disconnects that happen inside the wallet itself. */
  const watch = useCallback(
    (w: AnyWallet) => {
      offEvents.current?.();
      offEvents.current = null;
      const ev = w.features?.["standard:events"];
      if (!ev?.on) return;
      offEvents.current = ev.on("change", (props: any) => {
        if (!props?.accounts) return;
        const next = props.accounts[0]?.address as string | undefined;
        if (next) setAddress(next);
        else reset();
      });
    },
    [reset],
  );

  const connect = useCallback(
    async (w: AnyWallet): Promise<string> => {
      const viaStandard = async () => {
        const { accounts } = await w.features["standard:connect"].connect();
        const acc = accounts?.[0] ?? w.accounts?.[0];
        if (!acc?.address) throw new Error("The wallet didn't share an account.");
        return acc.address as string;
      };

      let addr: string | null = null;
      let lastErr: unknown = null;
      // Wallet extensions sometimes fail the first call after waking up; one retry clears most of it.
      for (let attempt = 0; attempt < 2 && !addr; attempt++) {
        try {
          addr = await viaStandard();
          mode.current = "standard";
        } catch (e) {
          lastErr = e;
          if (isUserRejection(e)) throw e;
          await sleep(450);
        }
      }
      // Phantom only: fall back to its direct provider.
      if (!addr && /phantom/i.test(w.name ?? "")) {
        const p = legacyPhantom();
        if (p) {
          const r = await p.connect();
          addr = r.publicKey.toString();
          mode.current = "legacy";
        }
      }
      if (!addr) throw lastErr ?? new Error("Couldn't connect.");
      setWallet(w);
      setAddress(addr);
      if (mode.current === "standard") watch(w);
      return addr;
    },
    [watch],
  );

  const disconnect = useCallback(() => {
    try {
      if (mode.current === "legacy") legacyPhantom()?.disconnect().catch(() => {});
      else wallet?.features?.["standard:disconnect"]?.disconnect?.()?.catch?.(() => {});
    } catch {
      /* the wallet may already be gone */
    }
    reset();
  }, [wallet, reset]);

  /** Ask the wallet to sign and send a base64 transaction. Resolves to the signature. */
  const signAndSend = useCallback(
    async (txBase64: string): Promise<string> => {
      if (!wallet || !address) throw new Error("Connect a wallet first.");
      const bytes = Uint8Array.from(atob(txBase64), (c) => c.charCodeAt(0));
      if (mode.current === "legacy") {
        const p = legacyPhantom();
        if (!p) throw new Error("Phantom isn't available anymore. Reconnect it.");
        const { signature } = await p.request({ method: "signAndSendTransaction", params: { message: bs58.encode(bytes) } });
        return signature;
      }
      const account = wallet.accounts?.find((a: AnyWallet) => a.address === address) ?? wallet.accounts?.[0];
      if (!account) throw new Error("The wallet isn't connected anymore. Reconnect it.");
      const [res] = await wallet.features["solana:signAndSendTransaction"].signAndSendTransaction({
        account,
        transaction: bytes,
        chain: CHAIN,
      });
      const sig = res?.signature;
      if (!sig) throw new Error("The wallet didn't return a signature.");
      return typeof sig === "string" ? sig : bs58.encode(sig);
    },
    [wallet, address],
  );

  return { wallets, wallet, address, connect, disconnect, signAndSend };
}

export type WalletApi = ReturnType<typeof useWallet>;

export const isMobile = () =>
  typeof navigator !== "undefined" && /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
