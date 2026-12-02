"use client";

import { useEffect, useState } from "react";
import { usd, loss } from "@/lib/format";
import type { BoardRow } from "@/lib/types";

const sev = (l: number) => (l >= 0.1 ? "bad" : l >= 0.02 ? "warn" : "ok");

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
      <header className="board-head">
        <h2>Worst exits right now</h2>
        <span className="live" title="Refreshes every 30 seconds">
          <i aria-hidden />
          {ago === null ? "Live" : ago < 5 ? "Just now" : `${ago}s ago`}
        </span>
      </header>
      <p className="board-sub">What {usd(size)} of today&apos;s trending Solana tokens actually sells for.</p>

      <ol className="board-rows">
        {(rows ?? Array.from({ length: 6 }, () => null)).map((r, i) =>
          r ? (
            <li key={r.mint} className="brow">
              {r.image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={r.image} alt="" width={30} height={30} loading="lazy" />
              ) : (
                <span className="tok-ph sm">{r.symbol.slice(0, 1)}</span>
              )}
              <span className="b-sym">{r.symbol}</span>
              <span className="b-out">{usd(r.out)}</span>
              <span className={`chip ${sev(r.loss)}`}>{loss(r.loss * 100)}</span>
            </li>
          ) : (
            <li key={i} className="brow is-skel" aria-hidden>
              <span className="tok-ph sm" />
              <span className="skel-line" />
            </li>
          ),
        )}
      </ol>
    </section>
  );
}
