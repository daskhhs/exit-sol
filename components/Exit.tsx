"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Ticker } from "./Ticker";
import { usd, amount, pct, short } from "@/lib/format";
import { isSolanaAddress, type ExitResult, type Row, type StreamEvent } from "@/lib/types";

type Status = "idle" | "loading" | "done" | "error";

const DEMO = process.env.NEXT_PUBLIC_DEMO_WALLET || "";

function severity(gapPct: number) {
  if (gapPct >= 10) return "bad";
  if (gapPct >= 2) return "warn";
  return "ok";
}

export default function Exit() {
  const [input, setInput] = useState("");
  const [wallet, setWallet] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [rows, setRows] = useState<Row[]>([]);
  const [exits, setExits] = useState<Record<string, ExitResult>>({});
  const [error, setError] = useState("");
  const [elapsed, setElapsed] = useState(0);
  const [finalMs, setFinalMs] = useState<number | null>(null);
  const abort = useRef<AbortController | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const run = useCallback(async (addr: string) => {
    addr = addr.trim();
    if (!isSolanaAddress(addr)) return;
    abort.current?.abort();
    const ctrl = new AbortController();
    abort.current = ctrl;

    setWallet(addr);
    setStatus("loading");
    setRows([]);
    setExits({});
    setError("");
    setFinalMs(null);
    window.history.replaceState(null, "", `?w=${addr}`);

    const t0 = performance.now();
    const clock = setInterval(() => setElapsed(performance.now() - t0), 33);

    try {
      const res = await fetch(`/api/exit?wallet=${addr}`, { signal: ctrl.signal });
      if (!res.ok || !res.body) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error || `Request failed (${res.status})`);
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let nl: number;
        while ((nl = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line) continue;
          const ev = JSON.parse(line) as StreamEvent;
          if (ev.type === "tokens") setRows(ev.rows);
          else if (ev.type === "exit") setExits((p) => ({ ...p, [ev.result.mint]: ev.result }));
          else if (ev.type === "error") throw new Error(ev.message);
          else if (ev.type === "done") {
            setFinalMs(performance.now() - t0);
            setStatus("done");
          }
        }
      }
    } catch (e) {
      if (ctrl.signal.aborted) return;
      setError(e instanceof Error ? e.message : "Something broke");
      setStatus("error");
    } finally {
      clearInterval(clock);
    }
  }, []);

  // Deep links: /?w=<address>
  useEffect(() => {
    const w = new URLSearchParams(window.location.search).get("w");
    if (w && isSolanaAddress(w)) {
      setInput(w);
      run(w);
    } else inputRef.current?.focus();
  }, [run]);

  const onChange = (v: string) => {
    setInput(v);
    if (isSolanaAddress(v) && v.trim() !== wallet) run(v);
  };

  const view = useMemo(() => {
    const list = rows.map((r) => {
      const e = exits[r.mint];
      const exitValue = e ? e.exitValue : null;
      const gap = exitValue === null ? 0 : Math.max(0, r.chartValue - exitValue);
      const gapPct = r.chartValue > 0 ? (gap / r.chartValue) * 100 : 0;
      return { ...r, exit: e, exitValue, gap, gapPct };
    });
    // Rows that have resolved sort by how much you'd lose; pending stay below.
    list.sort((a, b) => {
      if (a.exit && !b.exit) return -1;
      if (!a.exit && b.exit) return 1;
      return b.gap - a.gap || b.chartValue - a.chartValue;
    });
    const chart = list.reduce((s, r) => s + r.chartValue, 0);
    const resolved = list.filter((r) => r.exit);
    const exit = list.reduce((s, r) => s + (r.exitValue ?? r.chartValue), 0);
    const gap = Math.max(0, chart - exit);
    return { list, chart, exit, gap, gapPct: chart ? (gap / chart) * 100 : 0, resolved: resolved.length };
  }, [rows, exits]);

  const started = status !== "idle";
  const ms = finalMs ?? elapsed;

  return (
    <main className={`shell ${started ? "is-started" : ""}`}>
      <header className="top">
        <div className="sign" aria-label="Exit">
          <span className="sign-run" aria-hidden>
            ⟶
          </span>
          EXIT
        </div>
        {started && (
          <div className={`clock ${status}`}>
            <span className="dot" />
            {status === "loading" ? "reading chain" : status === "done" ? "answered in" : "stopped at"}{" "}
            <b>{(ms / 1000).toFixed(2)}s</b>
          </div>
        )}
      </header>

      <section className="hero">
        {!started && (
          <h1>
            What your bag is <em>really</em> worth
            <br />
            if you sold right now.
          </h1>
        )}
        <label className="field">
          <input
            ref={inputRef}
            value={input}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && run(input)}
            placeholder="Paste a Solana wallet"
            spellCheck={false}
            autoComplete="off"
            autoCapitalize="off"
            inputMode="text"
          />
          {input && !isSolanaAddress(input) && <span className="hint">not a Solana address</span>}
        </label>
        {!started && (
          <p className="sub">
            Chart price vs. what you&apos;d actually get after slippage. No connect, no signing.
            {DEMO && (
              <>
                {" "}
                <button className="link" onClick={() => onChange(DEMO)}>
                  Try a wallet →
                </button>
              </>
            )}
          </p>
        )}
      </section>

      {started && (
        <section className="result">
          <div className="summary">
            <div className="col">
              <span className="label">Chart says</span>
              <Ticker className="chart-num" value={view.chart} format={(n) => usd(n)} />
            </div>
            <div className="arrow" aria-hidden>
              →
            </div>
            <div className="col">
              <span className="label">You&apos;d actually get</span>
              <Ticker className="exit-num" value={view.exit} format={(n) => usd(n)} />
            </div>
            <div className={`gap-badge ${severity(view.gapPct)}`}>
              <Ticker value={view.gap} format={(n) => "−" + usd(n)} />
              <span className="gap-pct">
                <Ticker value={view.gapPct} format={(n) => "−" + pct(n)} />
              </span>
            </div>
          </div>

          <div className="meta">
            <span>{short(wallet)}</span>
            <span>
              {view.resolved}/{view.list.length} tokens priced
            </span>
          </div>

          {status === "error" && <div className="error">{error}</div>}
          {status === "done" && view.list.length === 0 && (
            <div className="empty">Nothing sellable here. Either it&apos;s empty or it&apos;s all dust.</div>
          )}

          <ol className="rows">
            {view.list.map((r, i) => {
              const sev = r.exit ? (r.exit.method === "none" ? "bad" : severity(r.gapPct)) : "pending";
              const fill = r.exitValue === null ? 100 : Math.max(0, Math.min(100, (r.exitValue / r.chartValue) * 100));
              return (
                <li key={r.mint} className={`row ${sev}`} style={{ animationDelay: `${Math.min(i, 12) * 28}ms` }}>
                  <div className="tok">
                    {r.image ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={r.image} alt="" width={36} height={36} loading="lazy" />
                    ) : (
                      <span className="ph">{r.symbol.slice(0, 1)}</span>
                    )}
                    <div>
                      <b>{r.symbol}</b>
                      <small>
                        {amount(r.amount)} · liq {r.liquidity ? usd(r.liquidity, true) : "?"}
                      </small>
                    </div>
                  </div>
                  <div className="nums">
                    <span className="c">{usd(r.chartValue)}</span>
                    <span className="e">
                      {r.exitValue === null ? (
                        <span className="shimmer">quoting</span>
                      ) : r.exit?.method === "none" ? (
                        "no exit"
                      ) : (
                        <>
                          {usd(r.exitValue)}
                          {r.exit?.method === "estimate" && <i title="No live route, estimated from pool reserves">est</i>}
                        </>
                      )}
                    </span>
                    <span className="g">{r.exit ? (r.exit.method === "none" ? "−100%" : "−" + pct(r.gapPct)) : ""}</span>
                  </div>
                  <div className="bar">
                    <span style={{ width: `${fill}%` }} />
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
      )}

      <footer className="foot">
        <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">
          Data by Coingecko API
        </a>
        <span>·</span>
        <span>Exit quotes via Jupiter</span>
        <span>·</span>
        <span>Built for Long Tail</span>
      </footer>
    </main>
  );
}
