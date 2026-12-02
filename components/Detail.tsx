"use client";

import { useEffect, useMemo, useState } from "react";
import { usd, pct } from "@/lib/format";
import type { Detail as DetailData, Row } from "@/lib/types";
import type { WalletApi } from "./useWallet";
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

  const [sell, setSell] = useState<{
    state: "idle" | "building" | "signing" | "sent" | "error";
    msg?: string;
    sig?: string;
  }>({ state: "idle" });

  const isOwner = wallet.address === owner;

  async function doSell() {
    if (!chosen) return;
    if (!wallet.address) return onConnect();
    try {
      setSell({ state: "building" });
      const res = await fetch("/api/swap", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ mint: row.mint, raw: rawPart(row.rawAmount, chosen.sellPct), user: wallet.address }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "Couldn't build the sell.");
      setSell({ state: "signing" });
      const sig = await wallet.signAndSend(j.tx);
      setSell({ state: "sent", sig });
      setTimeout(onSold, 6000);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Cancelled";
      setSell({ state: "error", msg: /reject|cancel|denied/i.test(msg) ? "You cancelled the sell. Nothing moved." : msg });
    }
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
            {sell.state === "sent" ? (
              <a className="btn btn-done" href={`https://solscan.io/tx/${sell.sig}`} target="_blank" rel="noreferrer">
                Sold. View it on Solscan
              </a>
            ) : wallet.address && !isOwner ? (
              <p className="dnote">You&apos;re connected as a different wallet, so you can&apos;t sell from this one.</p>
            ) : (
              <button
                className="btn"
                disabled={!chosen || sell.state === "building" || sell.state === "signing"}
                onClick={doSell}
              >
                {!wallet.address
                  ? "Connect a wallet to sell"
                  : sell.state === "building"
                    ? "Getting a fresh quote…"
                    : sell.state === "signing"
                      ? "Approve it in your wallet…"
                      : chosen?.button}
              </button>
            )}
            {sell.state === "error" && <p className="dnote t-bad">{sell.msg}</p>}
            {wallet.address && isOwner && sell.state === "idle" && (
              <p className="dnote">Sells into USDC through Jupiter. Your wallet asks you to approve it first.</p>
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

      {smart?.clean && smart.clean.pct < 99 && (
        <p className="dfoot">
          The safe amount is the most you can sell in one go while losing under 1%. Right now that&apos;s{" "}
          {pct(smart.clean.pct)} of your {row.symbol}.
        </p>
      )}
    </div>
  );
}
