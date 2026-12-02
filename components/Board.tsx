"use client";

import { useEffect, useState } from "react";
import { usd, loss } from "@/lib/format";
import type { BoardRow } from "@/lib/types";

const sev = (loss: number) => (loss >= 0.1 ? "bad" : loss >= 0.02 ? "warn" : "ok");

export function Board() {
  const [rows, setRows] = useState<BoardRow[] | null>(null);
  const [size, setSize] = useState(1000);
  const [at, setAt] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const res = await fetch("/api/trending");
        const j = await res.json();
        if (!alive) return;
        if (!res.ok || !Array.isArray(j.rows)) throw new Error();
        setRows(j.rows);
        setSize(j.size);
        setAt(j.at);
        setFailed(false);
      } catch {
        if (alive) setFailed(true);
      }
    };
    load();
    const poll = setInterval(load, 30_000);
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      alive = false;
      clearInterval(poll);
      clearInterval(tick);
    };
  }, []);

  if (failed && !rows) return null;
  const ago = at ? Math.max(0, Math.round((now - at) / 1000)) : null;

  return (
    <section className="board" aria-label="Worst exits right now">
      <div className="board-head">
        <div>
          <h2>Worst exits right now</h2>
          <p>What {usd(size)} actually sells for on today&apos;s trending Solana tokens.</p>
        </div>
        <span className="live">
          <i /> {ago === null ? "live" : ago < 5 ? "just now" : `${ago}s ago`}
        </span>
      </div>

      <ol className="board-rows">
        {(rows ?? Array.from({ length: 5 }, () => null)).map((r, i) =>
          r ? (
            <li key={r.mint} className={`brow ${sev(r.loss)}`}>
              <span className="rank">{i + 1}</span>
              {r.image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={r.image} alt="" width={28} height={28} loading="lazy" />
              ) : (
                <span className="ph sm">{r.symbol.slice(0, 1)}</span>
              )}
              <span className="bsym">
                <b>{r.symbol}</b>
                <small>liq {r.liquidity ? usd(r.liquidity, true) : "?"}</small>
              </span>
              <span className="bout">
                <s>{usd(size)}</s> {usd(r.out)}
              </span>
              <span className="bloss">{loss(r.loss * 100)}</span>
            </li>
          ) : (
            <li key={i} className="brow skel">
              <span className="rank">{i + 1}</span>
              <span className="ph sm" />
              <span className="bar-skel" />
            </li>
          ),
        )}
      </ol>
      <p className="board-foot">Trending pools from Coingecko · sell quotes from Jupiter · refreshes every 30s</p>
    </section>
  );
}
