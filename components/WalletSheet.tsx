"use client";

import { useEffect, useRef, useState } from "react";
import type { WalletApi } from "./useWallet";
import { isMobile, walletErrorMessage } from "./useWallet";

// Logos come from each wallet's own site via a favicon service, with a letter fallback.
const logo = (domain: string) => `https://www.google.com/s2/favicons?domain=${domain}&sz=64`;

const APPS = [
  {
    name: "Phantom",
    domain: "phantom.app",
    install: "https://phantom.app/download",
    browse: (url: string, ref: string) => `https://phantom.app/ul/browse/${url}?ref=${ref}`,
  },
  {
    name: "Solflare",
    domain: "solflare.com",
    install: "https://solflare.com/download",
    browse: (url: string, ref: string) => `https://solflare.com/ul/v1/browse/${url}?ref=${ref}`,
  },
  {
    name: "Backpack",
    domain: "backpack.app",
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
      setError(walletErrorMessage(w.name ?? "Your wallet", e, "connect"));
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
                  <AppIcon name={a.name} src={logo(a.domain)} />
                  <span className="al-name">{mobile ? `Open in ${a.name}` : `Get ${a.name}`}</span>
                  <svg className="al-go" viewBox="0 0 16 16" width="16" height="16" aria-hidden>
                    <path d="M6 4l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                  </svg>
                </a>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function AppIcon({ name, src }: { name: string; src: string }) {
  const [broken, setBroken] = useState(false);
  return broken ? (
    <span className="al-icon al-fallback" aria-hidden>
      {name[0]}
    </span>
  ) : (
    // eslint-disable-next-line @next/next/no-img-element
    <img className="al-icon" src={src} alt="" width={32} height={32} onError={() => setBroken(true)} />
  );
}
