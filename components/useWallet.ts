"use client";

import { useCallback, useEffect, useState } from "react";
import { getWallets } from "@wallet-standard/app";
import bs58 from "bs58";

const CHAIN = "solana:mainnet";

// Wallet Standard objects are loosely typed on purpose: every wallet ships its own feature set.
type AnyWallet = any;

const usable = (w: AnyWallet) =>
  Array.isArray(w?.chains) &&
  w.chains.includes(CHAIN) &&
  w.features?.["standard:connect"] &&
  w.features?.["solana:signAndSendTransaction"];

export function useWallet() {
  const [wallets, setWallets] = useState<AnyWallet[]>([]);
  const [wallet, setWallet] = useState<AnyWallet | null>(null);
  const [address, setAddress] = useState<string | null>(null);

  useEffect(() => {
    const { get, on } = getWallets();
    const sync = () => setWallets(get().filter(usable));
    sync();
    const off1 = on("register", sync);
    const off2 = on("unregister", sync);
    return () => {
      off1();
      off2();
    };
  }, []);

  const connect = useCallback(async (w: AnyWallet) => {
    const { accounts } = await w.features["standard:connect"].connect();
    const acc = accounts?.[0];
    if (!acc) throw new Error("No account");
    setWallet(w);
    setAddress(acc.address);
    return acc.address as string;
  }, []);

  const disconnect = useCallback(() => {
    wallet?.features?.["standard:disconnect"]?.disconnect?.().catch?.(() => {});
    setWallet(null);
    setAddress(null);
  }, [wallet]);

  const signAndSend = useCallback(
    async (txBase64: string) => {
      if (!wallet || !address) throw new Error("Connect a wallet first");
      const account = wallet.accounts.find((a: AnyWallet) => a.address === address) ?? wallet.accounts[0];
      const transaction = Uint8Array.from(atob(txBase64), (c) => c.charCodeAt(0));
      const [res] = await wallet.features["solana:signAndSendTransaction"].signAndSendTransaction({
        account,
        transaction,
        chain: CHAIN,
      });
      return bs58.encode(res.signature);
    },
    [wallet, address],
  );

  return { wallets, wallet, address, connect, disconnect, signAndSend };
}

export type WalletApi = ReturnType<typeof useWallet>;

export function phantomBrowseLink() {
  if (typeof window === "undefined") return "https://phantom.app";
  const url = encodeURIComponent(window.location.href);
  const ref = encodeURIComponent(window.location.origin);
  return `https://phantom.app/ul/browse/${url}?ref=${ref}`;
}

export const isMobile = () =>
  typeof navigator !== "undefined" && /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
