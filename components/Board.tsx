"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usd, loss } from "@/lib/format";
import type { BoardRow } from "@/lib/types";

type Kind = "trending" | "market" | "stocks";
const TABS: [Kind, string][] = [
  ["trending", "Trending"],
  ["market", "Most traded"],
  ["stocks", "Stocks"],
];
const sev = (l: number) => (l >= 0.1 ? "bad" : l >= 0.02 ? "warn" : "ok");

const SUB: Record<Kind, (size: string) => string> = {
  trending: (s) => `What ${s} of today's trending Solana tokens actually sells for.`,
  market: (s) => `What ${s} of Solana's most traded tokens actually sells for.`,
  stocks: (s) => `What ${s} of tokenized US stocks on Solana actually sells for.`,
};

export function Board() {
  const [kind, setKind] = useState<Kind>("trending");
  const [data, setData] = useState<Partial<Record<Kind, { rows: BoardRow[]; at: number }>>>({});
  const [size, setSize] = useState(1000);
  const [busy, setBusy] = useState(false);
  const [fetchedAt, setFetchedAt] = useState<number | null>(null);
  const [failed, setFailed] = useState<Partial<Record<Kind, boolean>>>({});
  const [now, setNow] = useState(Date.now());
  const kindRef = useRef(kind);
  kindRef.current = kind;

  const load = useCallback(async (k: Kind) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/trending?kind=${k}`);
      const j = await res.json();
      if (!res.ok || !Array.isArray(j.rows)) throw new Error();
      setData((d) => ({ ...d, [k]: { rows: j.rows, at: j.at } }));
      setSize(j.size);
      setFailed((f) => ({ ...f, [k]: false }));
      setFetchedAt(Date.now());
    } catch {
      setFailed((f) => ({ ...f, [k]: true }));
    } finally {
      setBusy(false);
    }
  }, []);

  // Live: refresh whichever list is showing every 30s.
  useEffect(() => {
    load("trending");
    const poll = setInterval(() => load(kindRef.current), 30_000);
    const tick = setInterval(() => setNow(Date.now()), 250);
    return () => {
      clearInterval(poll);
      clearInterval(tick);
    };
  }, [load]);

  const pick = (k: Kind) => {
    setKind(k);
    if (!data[k]) load(k);
  };

  const cur = data[kind];
  const ago = cur ? Math.max(0, Math.round((now - cur.at) / 1000)) : null;
  if (failed.trending && !data.trending && kind === "trending") return null;

  return (
    <section className="board" aria-label="Worst exits right now">
      <header className="board-head">
        <h2>Worst exits right now</h2>
        <div className="board-tools" title="Prices update on their own every 30 seconds">
          <span className="live">
            {ago === null ? "Live" : ago < 5 ? "Just now" : ago < 60 ? `${ago}s ago` : `${Math.floor(ago / 60)}m ago`}
          </span>
          <LiveRing progress={fetchedAt ? Math.min(1, (now - fetchedAt) / 30_000) : 0} busy={busy} />
        </div>
      </header>

      <div className="seg" role="tablist" aria-label="What to show">
        {TABS.map(([k, label]) => (
          <button key={k} role="tab" aria-selected={kind === k} className={kind === k ? "on" : ""} onClick={() => pick(k)}>
            {label}
          </button>
        ))}
      </div>
      <p className="board-sub">{SUB[kind](usd(size))}</p>

      {failed[kind] && !cur ? (
        <p className="board-empty">Couldn&apos;t load this list. Try the refresh button.</p>
      ) : (
        <ol className="board-rows" aria-busy={!cur}>
          {(cur?.rows ?? Array.from({ length: 6 }, () => null)).map((r, i) =>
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
          {cur && cur.rows.length === 0 && <li className="board-empty">No quotes came back for this list right now.</li>}
        </ol>
      )}
    </section>
  );
}

/** Fills over 30s, then the board refreshes and it starts again. */
function LiveRing({ progress, busy }: { progress: number; busy: boolean }) {
  const r = 7;
  const c = 2 * Math.PI * r;
  return (
    <span className={`live-ring ${busy ? "is-busy" : ""}`} role="img" aria-label="Updates every 30 seconds">
      <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden>
        <circle cx="10" cy="10" r={r} className="lr-track" />
        <circle
          cx="10"
          cy="10"
          r={r}
          className="lr-fill"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - progress)}
          transform="rotate(-90 10 10)"
        />
        <circle cx="10" cy="10" r="2.2" className="lr-dot" />
      </svg>
    </span>
  );
}

export function RefreshIcon() {
  return (
    <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden>
      <path
        d="M16 10a6 6 0 1 1-1.76-4.24M16 3.5v3.5h-3.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
