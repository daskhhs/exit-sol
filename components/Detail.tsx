"use client";

import { useEffect, useMemo, useState } from "react";
import { usd, pct } from "@/lib/format";
import type { Detail as DetailData, Row } from "@/lib/types";
import { walletErrorMessage, type WalletApi } from "./useWallet";
import { USDC, WSOL } from "@/lib/constants";
import { amount } from "@/lib/format";
import type { ShareOption } from "./ShareSheet";
import { ExitCurve, type CurvePoint, type CurveMark } from "./ExitCurve";

type Way = {
  key: "all" | "parts" | "safe";
  title: string;
  value: number;
  line: string;
  good: string | null;
  sellPct: number;
  sellOut: number;
  button: string;
};

/** `p` percent of a raw integer amount, rounded down. Never more than the whole. */
export function rawPart(raw: string, p: number) {
  const pct = Math.max(0, Math.min(100, p));
  const whole = BigInt(raw);
  const part = (whole * BigInt(Math.round(pct * 10_000))) / BigInt(1_000_000);
  return (part > whole ? whole : part).toString();
}

type SellState =
  | { state: "idle" }
  | { state: "building" }
  | { state: "signing" }
  | { state: "confirming"; sig: string }
  | { state: "done"; sig: string; share: ShareOption; received: number; saved: number | null }
  | { state: "error"; msg: string; sig?: string };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function Detail({
  row,
  owner,
  data,
  wallet,
  feeBps,
  onConnect,
  onSold,
  onShare,
  onShareSold,
}: {
  row: Row;
  owner: string;
  data: DetailData | null | undefined;
  wallet: WalletApi;
  feeBps: number;
  onConnect: () => void;
  onSold: () => void;
  onShare?: () => void;
  onShareSold?: (opt: ShareOption) => void;
}) {
  const smart = data?.smart ?? null;
  const bag = row.chartValue;

  const ways: Way[] = useMemo(() => {
    if (!smart) return [];
    const all = smart.ladder.find((s) => s.pct === 100);
    const list: Way[] = [];
    if (all?.out != null) {
      const lost = Math.max(0, bag - all.out);
      list.push({
        key: "all",
        title: "All at once",
        value: all.out,
        line: lost < bag * 0.005 ? "Barely any slippage. Selling it all is fine." : `You lose ${usd(lost)} to slippage.`,
        good: null,
        sellPct: 100,
        sellOut: all.out,
        button: `Sell all for about ${usd(all.out)}`,
      });
    }
    if (smart.split && smart.split.extra > Math.max(1, bag * 0.005)) {
      const part = smart.split.total / smart.split.parts;
      list.push({
        key: "parts",
        title: `In ${smart.split.parts} parts`,
        value: smart.split.total,
        line: "Sell a quarter, wait for the pool to refill, repeat.",
        good: `${usd(smart.split.extra)} more`,
        sellPct: 100 / smart.split.parts,
        sellOut: part,
        button: `Sell the first quarter for about ${usd(part)}`,
      });
    }
    if (smart.clean && smart.clean.pct < 99) {
      const size = (bag * smart.clean.pct) / 100;
      list.push({
        key: "safe",
        title: "Only the safe amount",
        value: smart.clean.out,
        line: `Sells ${usd(size)} of it with under 1% loss. Keep the rest.`,
        good: null,
        sellPct: smart.clean.pct,
        sellOut: smart.clean.out,
        button: `Sell ${usd(size)} for about ${usd(smart.clean.out)}`,
      });
    }
    return list;
  }, [smart, bag]);

  const [pick, setPick] = useState<Way["key"] | "">("");
  useEffect(() => {
    if (!ways.length || ways.find((w) => w.key === pick)) return;
    setPick((ways.find((w) => w.key === "parts") ?? ways.find((w) => w.key === "safe") ?? ways[0]).key);
  }, [ways, pick]);
  const chosen = ways.find((w) => w.key === pick) ?? null;

  const curve = useMemo(() => {
    if (!smart) return null;
    const pts: CurvePoint[] = [{ x: 0, keep: 100 }];
    for (const s of smart.ladder) if (s.loss !== null) pts.push({ x: s.pct, keep: 100 * (1 - s.loss) });
    const c = smart.clean;
    if (c && c.pct > 0.5 && c.pct < 99 && !pts.some((p) => Math.abs(p.x - c.pct) < 1)) pts.push({ x: c.pct, keep: 99 });
    if (pts.length < 3) return null;
    const marks: CurveMark[] = ways.map((w) => ({ key: w.key, x: w.sellPct, label: w.title }));
    return { pts, marks };
  }, [smart, ways]);

  const [sell, setSell] = useState<SellState>({ state: "idle" });
  const busy = sell.state === "building" || sell.state === "signing" || sell.state === "confirming";
  const isOwner = wallet.address === owner;
  const isUsdc = row.mint === USDC;
  const feeRate = feeBps / 10_000;
  const feeOn = (usdOut: number) => usdOut * feeRate;

  /** The "I exited" card: the user's smart move is the headline, Exit signs it quietly. */
  function soldCard(way: Way, out: number, sig: string) {
    const received = out > 0 ? out : Math.max(0, way.sellOut - feeOn(way.sellOut));
    const valueSold = (bag * way.sellPct) / 100;
    const allOut = smart?.ladder.find((x) => x.pct === 100)?.out ?? null;
    const dumpEquivalent = allOut !== null ? ((way.sellPct / 100) * allOut) * (1 - feeRate) : null;
    const savedRaw = way.key !== "all" && dumpEquivalent !== null ? received - dumpEquivalent : 0;
    const saved = savedRaw >= 1 ? savedRaw : null;
    const sym = row.symbol.replace(/[^A-Za-z0-9$._-]/g, "").slice(0, 12) || "token";
    const q = new URLSearchParams({
      k: "sold",
      s: sym,
      m: row.mint,
      r: String(Math.round(received)),
      v: String(Math.round(valueSold)),
      how: way.key,
      pt: "1",
      pn: "4",
      q: amount((row.amount * way.sellPct) / 100),
      ts: String(Math.floor(Date.now() / 1000)),
      sig,
    });
    if (saved) q.set("sv", String(Math.round(saved)));
    const kept = valueSold > 0 ? (received / valueSold) * 100 : 100;
    const share: ShareOption = {
      key: `sold-${sig}`,
      label: "My exit",
      cardUrl: `/api/card?${q}`,
      pageUrl: `${location.origin}/?${q}`,
      fileName: `exited-${sym.toLowerCase()}.png`,
      text: saved
        ? `Exited my ${sym} for ${usd(received)} and kept ${usd(saved)} more than dumping it all at once. Checked my exit first:`
        : `Sold my ${sym} for ${usd(received)} and kept ${pct(Math.min(100, kept))} of the chart value. Checked my exit first:`,
    };
    return { share, received, saved };
  }

  async function doSell() {
    if (!chosen || busy) return;
    if (!wallet.address) return onConnect();
    if (!isOwner) return;
    const name = wallet.wallet?.name ?? "Your wallet";
    let sig: string | undefined;
    try {
      setSell({ state: "building" });
      const res = await fetch("/api/swap", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ mint: row.mint, raw: rawPart(row.rawAmount, chosen.sellPct), user: wallet.address }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || typeof j.tx !== "string") throw new Error(j.error || "Couldn't prepare the sell. Try again.");

      setSell({ state: "signing" });
      try {
        sig = await wallet.signAndSend(j.tx);
      } catch (e) {
        throw new Error(walletErrorMessage(name, e, "sign"));
      }

      // Follow it until Solana says yes or no. Never claim success early.
      setSell({ state: "confirming", sig });
      const started = Date.now();
      for (;;) {
        await sleep(1500);
        const st = await fetch(`/api/tx?sig=${sig}&lvbh=${j.lastValidBlockHeight ?? ""}`)
          .then((r) => r.json())
          .catch(() => ({ state: "pending" }));
        if (st.state === "confirmed") {
          setSell({ state: "done", sig, ...soldCard(chosen, Number(j.out) || 0, sig) });
          return;
        }
        if (st.state === "failed") {
          const slipped = /6001|0x1771|slippage/i.test(String(st.error ?? ""));
          throw new Error(
            slipped
              ? "The price moved before your sell landed, so it was cancelled. Nothing was sold. Try again."
              : "The sell failed on Solana. Nothing was sold; only the tiny network fee was used.",
          );
        }
        if (st.state === "expired") throw new Error("The sell expired before it landed. Nothing was sold. Try again.");
        if (Date.now() - started > 90_000) {
          throw new Error("Still waiting on Solana. Check Solscan before trying again so you don't sell twice.");
        }
      }
    } catch (e) {
      setSell({ state: "error", msg: e instanceof Error ? e.message : "Something went wrong. Nothing was sold.", sig });
    }
  }

  if (isUsdc) {
    return (
      <div className="detail">
        <p className="dnote">This is already USDC. It&apos;s what Exit sells everything else into, so there&apos;s no slippage here.</p>
      </div>
    );
  }

  if (data === undefined) {
    return (
      <div className="detail is-loading" aria-busy="true">
        <div className="skel-block tall" />
        <div className="skel-ways">
          <span className="skel-block" />
          <span className="skel-block" />
          <span className="skel-block" />
        </div>
        <p className="dnote">Quoting different sell sizes and reading {row.symbol}&apos;s pools…</p>
      </div>
    );
  }

  const sells = data?.sells ?? null;
  const liq = row.liquidity ?? null;
  const mult = sells?.biggest ? bag / sells.biggest : null;
  const scale = Math.max(bag, sells?.biggest ?? 0, liq ?? 0) || 1;

  if (!smart && !sells && !data?.pools?.length) {
    return (
      <div className="detail">
        <p className="dnote">There&apos;s no route to sell {row.symbol} right now. No pool has buyers on the other side.</p>
      </div>
    );
  }

  return (
    <div className="detail">
      {curve && (
        <section className="dsec">
          <h4 className="dh">The more you sell at once, the more you lose</h4>
          <ExitCurve
            points={curve.pts}
            marks={curve.marks}
            selected={pick}
            onPick={(k) => setPick(k as Way["key"])}
            bagUsd={bag}
          />
        </section>
      )}

      {ways.length > 0 && (
        <section className="dsec">
          <h4 className="dh">{ways.length > 1 ? "Ways out" : "Your way out"}</h4>
          {ways.length === 1 && ways[0].key === "all" && <p className="dnote">This one sells cleanly. No need to split it up.</p>}
          <div className={`ways n${ways.length}`} role="radiogroup" aria-label="Ways to sell">
            {ways.map((w) => (
              <button
                key={w.key}
                role="radio"
                aria-checked={w.key === pick}
                className={`way ${w.key === pick ? "on" : ""}`}
                onClick={() => setPick(w.key)}
              >
                <span className="way-title">
                  <i className="radio" aria-hidden />
                  {w.title}
                </span>
                <span className="way-value">{usd(w.value)}</span>
                {w.good && <span className="way-good">{w.good} than all at once</span>}
                <span className="way-line">{w.line}</span>
              </button>
            ))}
          </div>

          <div className="sell">
            {sell.state === "done" ? (
              <div className="sold-panel" role="status">
                <div className="sold-head">
                  <span className="sold-check" aria-hidden>
                    <svg viewBox="0 0 20 20" width="18" height="18">
                      <path d="M4 10.5l4 4 8-9" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </span>
                  <span>
                    <b>Sold. About {usd(sell.received)} in USDC is in your wallet.</b>
                    {sell.saved ? (
                      <span className="sold-sub">
                        You kept <b className="t-ok">{usd(sell.saved)}</b> more than dumping it all at once.
                      </span>
                    ) : (
                      <span className="sold-sub">Confirmed on Solana.</span>
                    )}
                  </span>
                </div>
                <div className="sold-actions">
                  {onShareSold && (
                    <button className="btn" onClick={() => onShareSold(sell.share)}>
                      Share your exit
                    </button>
                  )}
                  <div className="sold-row">
                    <a className="ghost-btn" href={`https://solscan.io/tx/${sell.sig}`} target="_blank" rel="noreferrer">
                      View on Solscan
                    </a>
                    <button className="ghost-btn" onClick={onSold}>
                      Refresh wallet
                    </button>
                  </div>
                </div>
              </div>
            ) : wallet.address && !isOwner ? (
              <>
                <button className="btn btn-locked" disabled aria-disabled="true">
                  <svg viewBox="0 0 20 20" width="17" height="17" aria-hidden>
                    <rect x="4" y="9" width="12" height="8.5" rx="2" fill="none" stroke="currentColor" strokeWidth="1.8" />
                    <path d="M7 9V6.5a3 3 0 0 1 6 0V9" fill="none" stroke="currentColor" strokeWidth="1.8" />
                  </svg>
                  {chosen ? chosen.button.replace(/ for about \$[\d,.]+$/, "") : "Sell"}
                </button>
                <p className="dnote">
                  You&apos;re connected as a different wallet. You can only sell from the wallet you&apos;re connected
                  with.
                </p>
              </>
            ) : (
              <button className="btn" disabled={!chosen || busy} onClick={doSell}>
                {!wallet.address
                  ? "Connect a wallet to sell"
                  : sell.state === "building"
                    ? "Checking your balance and getting a fresh quote…"
                    : sell.state === "signing"
                      ? "Approve it in your wallet…"
                      : sell.state === "confirming"
                        ? "Confirming on Solana…"
                        : chosen
                          ? `${chosen.button.replace(/ for about \$[\d,.]+$/, "")} for about ${usd(chosen.sellOut - feeOn(chosen.sellOut))}`
                          : "Sell"}
              </button>
            )}

            {sell.state === "error" && (
              <p className="dnote t-bad" role="alert">
                {sell.msg}
                {sell.sig && (
                  <>
                    {" "}
                    <a className="textlink" href={`https://solscan.io/tx/${sell.sig}`} target="_blank" rel="noreferrer">
                      Check on Solscan
                    </a>
                  </>
                )}
              </p>
            )}

            {chosen && sell.state !== "done" && (
              <p className="fee-line">
                {feeBps > 0 ? (
                  <>
                    Includes Exit&apos;s {(feeBps / 100).toFixed(1)}% fee, about {usd(feeOn(chosen.sellOut))} on this sell.{" "}
                  </>
                ) : null}
                Sells into USDC through Jupiter. Your wallet shows the exact amount before you approve.
                {row.mint === WSOL && " Exit always leaves 0.01 SOL for network fees."}
              </p>
            )}
          </div>
        </section>
      )}

      {(sells || liq) && (
        <section className="dsec">
          <h4 className="dh">Is the market big enough?</h4>
          <div className="bars">
            <div className="bar-row">
              <span className="bar-name">Your {row.symbol}</span>
              <span className="bar-track">
                <span className="bar-fill b-you" style={{ width: `${(bag / scale) * 100}%` }} />
              </span>
              <span className="bar-val">{usd(bag, true)}</span>
            </div>
            {sells && (
              <div className="bar-row">
                <span className="bar-name">Biggest sell today</span>
                <span className="bar-track">
                  <span className="bar-fill b-sell" style={{ width: `${Math.max(1, (sells.biggest / scale) * 100)}%` }} />
                </span>
                <span className="bar-val">{usd(sells.biggest, true)}</span>
              </div>
            )}
            {liq && (
              <div className="bar-row">
                <span className="bar-name">All liquidity</span>
                <span className="bar-track">
                  <span className="bar-fill b-liq" style={{ width: `${(liq / scale) * 100}%` }} />
                </span>
                <span className="bar-val">{usd(liq, true)}</span>
              </div>
            )}
          </div>
          {mult !== null && (
            <p className="dnote">
              {mult >= 1.5 ? (
                <>
                  Your bag is <b className="t-bad">{mult >= 10 ? Math.round(mult) : mult.toFixed(1)}×</b> the biggest sell
                  anyone made in the last 24 hours. That&apos;s why it slips.
                </>
              ) : (
                <>A sell your size is normal here. Typical sells run around {usd(sells!.median)}.</>
              )}
            </p>
          )}
        </section>
      )}

      {data?.pools && data.pools.length > 0 && (
        <section className="dsec">
          <h4 className="dh">Where it trades</h4>
          <ul className="pools">
            {data.pools.map((p) => (
              <li key={p.address}>
                <span className="pool-dex">{p.dex}</span>
                <span className="pool-pair">{p.name}</span>
                <span className="pool-liq">{p.liquidity ? usd(p.liquidity, true) : "?"}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {onShare && (
        <div className="dshare">
          <button className="ghost-btn" onClick={onShare}>
            Share {row.symbol}&apos;s exit
          </button>
        </div>
      )}

      {smart?.clean && smart.clean.pct < 99 && (
        <p className="dfoot">
          The safe amount is the most you can sell in one go while losing under 1%. Right now that&apos;s{" "}
          {pct(smart.clean.pct)} of your {row.symbol}.
        </p>
      )}
    </div>
  );
}
