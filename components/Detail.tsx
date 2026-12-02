"use client";

import { useEffect, useMemo, useState } from "react";
import { usd, pct, loss } from "@/lib/format";
import type { Detail as DetailData, Row } from "@/lib/types";
import type { WalletApi } from "./useWallet";

type Choice = { key: string; label: string; pct: number; out: number | null; loss: number | null };

const sevOf = (loss: number | null) => (loss === null ? "bad" : loss >= 0.1 ? "bad" : loss >= 0.02 ? "warn" : "ok");

function rawPart(raw: string, p: number) {
  return ((BigInt(raw) * BigInt(Math.round(p * 10_000))) / BigInt(1_000_000)).toString();
}

export function Detail({
  row,
  owner,
  data,
  wallet,
  onConnect,
  onSold,
}: {
  row: Row;
  owner: string;
  data: DetailData | null | undefined;
  wallet: WalletApi;
  onConnect: () => void;
  onSold: () => void;
}) {
  const smart = data?.smart ?? null;

  const choices: Choice[] = useMemo(() => {
    if (!smart) return [];
    const list: Choice[] = [];
    if (smart.clean && smart.clean.pct < 100) {
      list.push({ key: "clean", label: "Clean size", pct: smart.clean.pct, out: smart.clean.out, loss: 0.01 });
    }
    for (const s of smart.ladder) {
      if (s.pct === 10) continue;
      list.push({ key: String(s.pct), label: s.pct === 100 ? "All" : `${s.pct}%`, pct: s.pct, out: s.out, loss: s.loss });
    }
    return list;
  }, [smart]);

  const [pick, setPick] = useState<string>("");
  useEffect(() => {
    if (choices.length && !choices.find((c) => c.key === pick)) setPick(choices[0].key);
  }, [choices, pick]);
  const chosen = choices.find((c) => c.key === pick) ?? null;

  const [sell, setSell] = useState<{ state: "idle" | "building" | "signing" | "sent" | "error"; msg?: string; sig?: string }>({
    state: "idle",
  });

  const isOwner = wallet.address === owner;

  async function doSell() {
    if (!chosen) return;
    if (!wallet.address) return onConnect();
    try {
      setSell({ state: "building" });
      const res = await fetch("/api/swap", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ mint: row.mint, raw: rawPart(row.rawAmount, chosen.pct), user: wallet.address }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "Couldn't build the sell");
      setSell({ state: "signing" });
      const sig = await wallet.signAndSend(j.tx);
      setSell({ state: "sent", sig });
      setTimeout(onSold, 5000);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Cancelled";
      setSell({ state: "error", msg: /reject|cancel|denied/i.test(msg) ? "You cancelled it." : msg });
    }
  }

  if (data === undefined) {
    return (
      <div className="detail loading">
        <span className="shimmer">Quoting sell sizes, reading pools and trades…</span>
      </div>
    );
  }

  const bag = row.chartValue;
  const sells = data?.sells;
  const mult = sells?.biggest ? bag / sells.biggest : null;

  return (
    <div className="detail">
      {/* 1. The fix */}
      {smart && (
        <div className="dblock">
          <h4>Smarter exit</h4>
          <ul className="facts">
            {smart.clean && (
              <li>
                {smart.clean.pct >= 100 ? (
                  <>
                    <b>All of it</b> sells with under 1% slippage. Clean.
                  </>
                ) : (
                  <>
                    Up to <b>{usd(bag * (smart.clean.pct / 100))}</b>
                    <span className="dim"> ({pct(smart.clean.pct)} of your bag)</span> sells with under 1% slippage.
                  </>
                )}
              </li>
            )}
            {smart.split && smart.split.extra > Math.max(1, bag * 0.005) && (
              <li>
                Selling in {smart.split.parts} parts keeps about <b className="ok">{usd(smart.split.extra)}</b> more
                <span className="dim"> if the pool refills between sells.</span>
              </li>
            )}
          </ul>
        </div>
      )}

      {/* 2. What if */}
      {choices.length > 0 && (
        <div className="dblock">
          <h4>What if you sold…</h4>
          <div className="chips" role="radiogroup">
            {choices.map((c) => (
              <button
                key={c.key}
                role="radio"
                aria-checked={c.key === pick}
                className={`chip ${c.key === pick ? "on" : ""}`}
                onClick={() => setPick(c.key)}
              >
                {c.label}
              </button>
            ))}
          </div>
          {chosen && (
            <div className={`whatif ${sevOf(chosen.loss)}`}>
              <span>
                <s>{usd(bag * (chosen.pct / 100))}</s> → <b>{chosen.out === null ? "no route" : usd(chosen.out)}</b>
              </span>
              <span className="wl">{chosen.loss === null ? "" : chosen.key === "clean" ? "under 1%" : loss(chosen.loss * 100)}</span>
            </div>
          )}

          <div className="sell">
            {sell.state === "sent" ? (
              <a className="btn ok" href={`https://solscan.io/tx/${sell.sig}`} target="_blank" rel="noreferrer">
                Sent ✓ View on Solscan ↗
              </a>
            ) : wallet.address && !isOwner ? (
              <p className="dim small">The connected wallet isn&apos;t the one you&apos;re viewing, so selling is off.</p>
            ) : (
              <button
                className="btn"
                disabled={!chosen || chosen.out === null || sell.state === "building" || sell.state === "signing"}
                onClick={doSell}
              >
                {!wallet.address
                  ? "Connect wallet to sell"
                  : sell.state === "building"
                    ? "Getting a fresh quote…"
                    : sell.state === "signing"
                      ? "Confirm in your wallet…"
                      : `Sell ${chosen?.label === "All" ? "all" : chosen?.label.toLowerCase()} for ~${chosen?.out ? usd(chosen.out) : "—"}`}
              </button>
            )}
            {sell.state === "error" && <p className="err small">{sell.msg}</p>}
            {sell.state === "idle" && wallet.address && isOwner && (
              <p className="dim small">Routed through Jupiter into USDC. You sign in your wallet, nothing moves without you.</p>
            )}
          </div>
        </div>
      )}

      {/* 3. Context */}
      {sells && (
        <div className="dblock">
          <h4>Your size vs. the market</h4>
          <p className="facts-p">
            Biggest sell in the top pool, last 24h: <b>{usd(sells.biggest)}</b>. Typical sell: {usd(sells.median)}.
            {mult !== null && mult >= 1.5 && (
              <>
                {" "}
                Dumping your whole bag is <b className="bad">{mult >= 10 ? Math.round(mult) : mult.toFixed(1)}×</b> the biggest one.
              </>
            )}
          </p>
        </div>
      )}

      {data?.pools && data.pools.length > 0 && (
        <div className="dblock">
          <h4>Where it trades</h4>
          <ul className="pools">
            {data.pools.map((p) => (
              <li key={p.address}>
                <span className="pdex">{p.dex}</span>
                <span className="pname">{p.name}</span>
                <span className="pliq">{p.liquidity ? usd(p.liquidity, true) : "?"}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {!smart && !sells && !data?.pools?.length && <p className="dim small">Not enough market data for this one.</p>}
    </div>
  );
}
