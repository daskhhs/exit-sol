"use client";

import { useEffect, useRef, useState } from "react";
import type { WalletApi } from "./useWallet";
import { isMobile } from "./useWallet";

const APPS = [
  {
    name: "Phantom",
    install: "https://phantom.app/download",
    browse: (url: string, ref: string) => `https://phantom.app/ul/browse/${url}?ref=${ref}`,
  },
  {
    name: "Solflare",
    install: "https://solflare.com/download",
    browse: (url: string, ref: string) => `https://solflare.com/ul/v1/browse/${url}?ref=${ref}`,
  },
  {
    name: "Backpack",
    install: "https://backpack.app/downloads",
    browse: (url: string, ref: string) => `https://backpack.app/ul/v1/browse/${url}?ref=${ref}`,
  },
];

export function WalletSheet({
  open,
  onClose,
  wallet,
  onConnected,
}: {
  open: boolean;
  onClose: () => void;
  wallet: WalletApi;
  onConnected: (address: string) => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [mobile, setMobile] = useState(false);
  const [here, setHere] = useState({ url: "", ref: "" });
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    setMobile(isMobile());
    setHere({
      url: encodeURIComponent(window.location.href),
      ref: encodeURIComponent(window.location.origin),
    });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    setError("");
    setBusy(null);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && closeRef.current();
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open]);

  if (!open) return null;

  const connect = async (w: any) => {
    setBusy(w.name);
    setError("");
    try {
      const addr = await wallet.connect(w);
      onConnected(addr);
      onClose();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(
        /reject|denied|cancel|closed/i.test(msg)
          ? `${w.name} didn't connect. You closed the request.`
          : `${w.name} didn't connect: ${msg || "unknown error"}. Unlock the wallet and try again.`,
      );
    } finally {
      setBusy(null);
    }
  };

  const detected = wallet.wallets;

  return (
    <div className="sheet-wrap" role="dialog" aria-modal="true" aria-labelledby="sheet-title">
      <button className="sheet-backdrop" aria-label="Close" onClick={onClose} />
      <div className="sheet">
        <div className="sheet-head">
          <h2 id="sheet-title">Connect a wallet</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden>
              <path d="M5 5l10 10M15 5L5 15" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          </button>
        </div>
        <p className="sheet-sub">You only need this to sell. Checking a wallet never asks for it.</p>

        {detected.length > 0 && (
          <ul className="wallet-list">
            {detected.map((w: any) => (
              <li key={w.name}>
                <button className="wallet-opt" onClick={() => connect(w)} disabled={!!busy}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={w.icon} alt="" width={32} height={32} />
                  <span className="wo-name">{w.name}</span>
                  <span className="wo-state">{busy === w.name ? "Approve in wallet" : "Detected"}</span>
                </button>
              </li>
            ))}
          </ul>
        )}

        {error && <p className="sheet-error">{error}</p>}

        {detected.length === 0 && (
          <div className="sheet-empty">
            <p>
              {mobile
                ? "Phone browsers can't talk to wallet apps directly. Open Exit inside your wallet's browser and connect there."
                : "No Solana wallet found in this browser. Install one, then reload this page."}
            </p>
            <div className="app-links">
              {APPS.map((a) => (
                <a
                  key={a.name}
                  className="app-link"
                  href={mobile ? a.browse(here.url, here.ref) : a.install}
                  target={mobile ? undefined : "_blank"}
                  rel="noreferrer"
                >
                  {mobile ? `Open in ${a.name}` : `Get ${a.name}`}
                </a>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
