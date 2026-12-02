"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Ticker } from "./Ticker";
import { Board } from "./Board";
import { Detail } from "./Detail";
import { useWallet, phantomBrowseLink, isMobile } from "./useWallet";
import { usd, amount, loss, short } from "@/lib/format";
import { isWalletInput, type Detail as DetailData, type ExitResult, type Row, type StreamEvent } from "@/lib/types";

type Status = "idle" | "loading" | "done" | "error";

const DEMO = process.env.NEXT_PUBLIC_DEMO_WALLET || "";

const severity = (gapPct: number) => (gapPct >= 10 ? "bad" : gapPct >= 2 ? "warn" : "ok");

export default function Exit() {
  const wallet = useWallet();
  const [input, setInput] = useState("");
  const [owner, setOwner] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [rows, setRows] = useState<Row[]>([]);
  const [exits, setExits] = useState<Record<string, ExitResult>>({});
  const [slot, setSlot] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [elapsed, setElapsed] = useState(0);
  const [finalMs, setFinalMs] = useState<number | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [details, setDetails] = useState<Record<string, DetailData | null>>({});
  const [picker, setPicker] = useState(false);
  const [copied, setCopied] = useState(false);
  const [summaryOut, setSummaryOut] = useState(false);
  const [narrow, setNarrow] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 480px)");
    const sync = () => setNarrow(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  const abort = useRef<AbortController | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const summaryRef = useRef<HTMLDivElement>(null);
  const lastRun = useRef("");

  /* ── core run ─────────────────────────────────────────────── */
  const run = useCallback(async (raw: string) => {
    const addr = raw.trim();
    if (!isWalletInput(addr)) return;
    abort.current?.abort();
    const ctrl = new AbortController();
    abort.current = ctrl;
    lastRun.current = addr;

    setStatus("loading");
    setRows([]);
    setExits({});
    setSlot(null);
    setError("");
    setFinalMs(null);
    setOpen(null);
    setDetails({});
    window.history.replaceState(null, "", `?w=${encodeURIComponent(addr)}`);
    const el = inputRef.current;
    if (el) {
      el.blur();
      el.scrollLeft = 0;
    }

    const t0 = performance.now();
    const clock = setInterval(() => setElapsed(performance.now() - t0), 33);

    try {
      const res = await fetch(`/api/exit?wallet=${encodeURIComponent(addr)}`, { signal: ctrl.signal });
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
          if (ev.type === "tokens") {
            setRows(ev.rows);
            setOwner(ev.wallet);
            setSlot(ev.slot);
          } else if (ev.type === "exit") setExits((p) => ({ ...p, [ev.result.mint]: ev.result }));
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

  useEffect(() => {
    const w = new URLSearchParams(window.location.search).get("w");
    if (w && isWalletInput(w)) {
      setInput(w);
      run(w);
    } else if (!isMobile()) inputRef.current?.focus();
  }, [run]);

  const onChange = (v: string) => {
    setInput(v);
    if (isWalletInput(v) && v.trim() !== lastRun.current) run(v);
  };

  const paste = async () => {
    try {
      const t = (await navigator.clipboard.readText()).trim();
      if (t) onChange(t);
    } catch {
      inputRef.current?.focus();
    }
  };

  /* ── wallet ───────────────────────────────────────────────── */
  const connectWith = async (w: unknown) => {
    setPicker(false);
    try {
      const addr = await wallet.connect(w);
      if (status === "idle" || !owner) onChange(addr);
    } catch {
      /* user closed the popup */
    }
  };

  const onConnect = () => {
    if (wallet.wallets.length === 1) return connectWith(wallet.wallets[0]);
    if (wallet.wallets.length > 1) return setPicker((p) => !p);
    window.open(isMobile() ? phantomBrowseLink() : "https://phantom.app/download", "_blank");
  };

  /* ── token detail ─────────────────────────────────────────── */
  const toggle = (r: Row) => {
    const next = open === r.mint ? null : r.mint;
    setOpen(next);
    if (next && !(r.mint in details)) {
      const q = new URLSearchParams({ mint: r.mint, raw: r.rawAmount, value: String(r.chartValue) });
      fetch(`/api/token?${q}`)
        .then((res) => (res.ok ? res.json() : null))
        .catch(() => null)
        .then((d) => setDetails((p) => ({ ...p, [r.mint]: d })));
    }
  };

  /* ── derived view ─────────────────────────────────────────── */
  const view = useMemo(() => {
    const list = rows.map((r) => {
      const e = exits[r.mint];
      const exitValue = e ? e.exitValue : null;
      const gap = exitValue === null ? 0 : Math.max(0, r.chartValue - exitValue);
      const gapPct = r.chartValue > 0 ? (gap / r.chartValue) * 100 : 0;
      return { ...r, exit: e, exitValue, gap, gapPct };
    });
    list.sort((a, b) => {
      if (a.exit && !b.exit) return -1;
      if (!a.exit && b.exit) return 1;
      return b.gap - a.gap || b.chartValue - a.chartValue;
    });
    const chart = list.reduce((s, r) => s + r.chartValue, 0);
    const exit = list.reduce((s, r) => s + (r.exitValue ?? r.chartValue), 0);
    const gap = Math.max(0, chart - exit);
    const resolved = list.filter((r) => r.exit).length;
    const worst = list.find((r) => r.exit && r.gap > 0) ?? null;
    return { list, chart, exit, gap, gapPct: chart ? (gap / chart) * 100 : 0, resolved, worst };
  }, [rows, exits]);

  const verdict = useMemo(() => {
    if (status !== "done" || !view.list.length) return null;
    if (view.gapPct < 1) return "Clean. You could sell everything right now and keep almost all of it.";
    const w = view.worst;
    if (!w) return null;
    const share = view.gap ? (w.gap / view.gap) * 100 : 0;
    const lead = share >= 60 ? `Most of the damage is ${w.symbol}.` : `${w.symbol} is your worst exit.`;
    return w.exit?.method === "none"
      ? `${lead} Nobody is buying it right now: there's no route to sell.`
      : `${lead} Selling it all at once costs ${usd(w.gap)}. Tap it for a smarter way out.`;
  }, [status, view]);

  const showSummary = status === "loading" || view.list.length > 0;

  // Sticky mini summary once the big one scrolls away.
  useEffect(() => {
    const el = summaryRef.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setSummaryOut(!e.isIntersecting && e.boundingClientRect.top < 0));
    io.observe(el);
    return () => io.disconnect();
  }, [showSummary]);

  /* ── share ────────────────────────────────────────────────── */
  const share = async () => {
    const top = view.worst?.symbol ?? "";
    const url = `${location.origin}/?w=${encodeURIComponent(owner || input)}&c=${Math.round(view.chart)}&e=${Math.round(view.exit)}&g=${Math.round(view.gap)}${top ? `&t=${encodeURIComponent(top)}` : ""}`;
    const text = `Chart says ${usd(view.chart)}.\nSelling now gets ${usd(view.exit)}.\n\nThat's ${loss(view.gapPct)} lost to slippage. Check yours:`;
    if (navigator.share && isMobile()) {
      try {
        await navigator.share({ text, url });
        return;
      } catch {
        /* fall through */
      }
    }
    window.open(`https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`, "_blank");
  };

  const copyLink = async () => {
    await navigator.clipboard.writeText(location.href).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  };

  const started = status !== "idle";
  const ms = finalMs ?? elapsed;
  // Stay neutral until every quote is in, so the colour never lies mid-stream.
  const sev = status === "done" ? severity(view.gapPct) : status === "error" ? "bad" : "pending";

  return (
    <main className={`shell ${started ? "is-started" : "is-idle"}`}>
      {/* ── header ── */}
      <header className="top">
        <button
          className="sign"
          aria-label="Exit, back to start"
          onClick={() => {
            abort.current?.abort();
            lastRun.current = "";
            setStatus("idle");
            setInput("");
            window.history.replaceState(null, "", "/");
          }}
        >
          <span aria-hidden>→</span> EXIT
        </button>

        <div className="top-right">
          {started && (
            <div className={`clock ${status}`} aria-live="polite">
              <span className="dot" />
              <span className="clock-label">
                {status === "loading" ? "reading chain" : status === "done" ? "answered in" : "stopped at"}
              </span>
              <b>{(ms / 1000).toFixed(2)}s</b>
            </div>
          )}
          <div className="wallet">
            {wallet.address ? (
              <button className="wbtn on" onClick={wallet.disconnect} title="Disconnect">
                <i /> {short(wallet.address)}
              </button>
            ) : (
              <button className="wbtn" onClick={onConnect}>
                Connect
              </button>
            )}
            {picker && (
              <div className="picker" role="menu">
                {wallet.wallets.map((w: any) => (
                  <button key={w.name} role="menuitem" onClick={() => connectWith(w)}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={w.icon} alt="" width={20} height={20} /> {w.name}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </header>

      {/* ── hero / input ── */}
      <section className="hero">
        {!started && (
          <>
            <span className="eyebrow">
              <i /> Live on Solana
            </span>
            <h1>
              Charts lie.
              <br />
              <em>Exits don&apos;t.</em>
            </h1>
            <p className="lede">
              Paste any Solana wallet. See what every token would actually sell for right now, after slippage, not
              before.
            </p>
          </>
        )}

        <div className="field">
          <input
            ref={inputRef}
            value={input}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && run(input)}
            placeholder={narrow ? "Wallet or .sol name" : "Paste a wallet address or .sol name"}
            spellCheck={false}
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            aria-label="Solana wallet address or .sol name"
          />
          {input && !isWalletInput(input) ? (
            <span className="hint">not a Solana wallet</span>
          ) : (
            !input && (
              <button className="paste" onClick={paste}>
                Paste
              </button>
            )
          )}
        </div>

        {!started && (
          <p className="assure">
            Read-only. No connect needed.{" "}
            {!wallet.address && (
              <button className="link" onClick={onConnect}>
                Or use my wallet →
              </button>
            )}
            {DEMO && (
              <button className="link" onClick={() => onChange(DEMO)}>
                Try an example →
              </button>
            )}
          </p>
        )}
      </section>

      {!started && <Board />}

      {/* ── results ── */}
      {started && (
        <section className="result">
          {showSummary && (
          <div ref={summaryRef} className={`summary ${sev} ${view.resolved ? "resolving" : ""} ${status}`}>
            <div className="col">
              <span className="label">Chart says</span>
              <span className="chart-wrap">
                <Ticker className="chart-num" value={view.chart} format={(n) => usd(n)} />
                <span className="strike" aria-hidden />
              </span>
            </div>
            <div className="col">
              <span className="label">Selling now gets you</span>
              <Ticker className="exit-num" value={view.exit} format={(n) => usd(n)} />
            </div>
            <div className={`gap-badge ${sev}`}>
              <span className="gl">Lost to slippage</span>
              <span className="gv">
                <Ticker value={view.gap} format={(n) => "−" + usd(n)} />
                <b>
                  <Ticker value={view.gapPct} format={(n) => loss(n)} />
                </b>
              </span>
            </div>
          </div>
          )}

          {verdict && <p className={`verdict ${sev}`}>{verdict}</p>}

          <div className="meta">
            <button className="mono-btn" onClick={copyLink} title="Copy link">
              {copied ? "link copied" : short(owner || input)}
            </button>
            {slot && <span className="slot">priced at slot {slot.toLocaleString("en-US")}</span>}
            {status === "done" && view.list.length > 0 && (
              <button className="share" onClick={share}>
                Share ↗
              </button>
            )}
          </div>

          {status === "error" && (
            <div className="notice err">
              {error}{" "}
              <button className="link" onClick={() => run(input)}>
                Try again
              </button>
            </div>
          )}
          {status === "done" && view.list.length === 0 && (
            <div className="notice">Nothing to sell here. It&apos;s empty, or it&apos;s all dust under $0.50.</div>
          )}

          <ol className="rows">
            {status === "loading" && !rows.length &&
              Array.from({ length: 4 }, (_, i) => (
                <li key={i} className="row skel">
                  <div className="tok">
                    <span className="ph" />
                    <span className="bar-skel" />
                  </div>
                </li>
              ))}
            {view.list.map((r, i) => {
              const s = r.exit ? (r.exit.method === "none" ? "bad" : severity(r.gapPct)) : "pending";
              const fill =
                r.exitValue === null ? 100 : Math.max(0, Math.min(100, (r.exitValue / r.chartValue) * 100));
              const isOpen = open === r.mint;
              return (
                <li
                  key={r.mint}
                  className={`row ${s} ${isOpen ? "open" : ""}`}
                  style={{ animationDelay: `${Math.min(i, 12) * 30}ms` }}
                >
                  <button className="row-main" onClick={() => toggle(r)} aria-expanded={isOpen}>
                    <div className="tok">
                      {r.image ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={r.image} alt="" width={36} height={36} loading="lazy" />
                      ) : (
                        <span className="ph">{r.symbol.slice(0, 1)}</span>
                      )}
                      <div className="tok-txt">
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
                            {r.exit?.method === "estimate" && (
                              <i title="No live route. Estimated from pool reserves.">est</i>
                            )}
                          </>
                        )}
                      </span>
                      <span className="g">
                        {r.exit ? (r.exit.method === "none" ? "−100%" : loss(r.gapPct)) : ""}
                      </span>
                      <span className="chev" aria-hidden>
                        ›
                      </span>
                    </div>
                    <div className="bar">
                      <span style={{ width: `${fill}%` }} />
                    </div>
                  </button>
                  {isOpen && (
                    <Detail
                      row={r}
                      owner={owner}
                      data={r.mint in details ? details[r.mint] : undefined}
                      wallet={wallet}
                      onConnect={onConnect}
                      onSold={() => run(owner)}
                    />
                  )}
                </li>
              );
            })}
          </ol>
          {status === "done" && view.list.length > 0 && <p className="tap-hint">Tap a token for a smarter exit.</p>}
        </section>
      )}

      {/* sticky mini summary */}
      {started && view.list.length > 0 && (
        <div className={`mini ${summaryOut ? "show" : ""} ${sev}`} aria-hidden={!summaryOut}>
          <span>
            <s>{usd(view.chart)}</s> → <b>{usd(view.exit)}</b>
          </span>
          <span className="mg">{loss(view.gapPct)}</span>
        </div>
      )}

      <footer className="foot">
        <div className="credit">
          <span>
            Created by{" "}
            <a href="https://x.com/dsamkingston" target="_blank" rel="noreferrer" className="by">
              dask
            </a>
          </span>
          <a
            className="gh"
            href="https://github.com/daskhhs/exit-sol"
            target="_blank"
            rel="noreferrer"
            aria-label="Exit is open source on GitHub"
          >
            <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden fill="currentColor">
              <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
            </svg>
            Open source
          </a>
        </div>
        <div className="sources">
          <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">
            Data by Coingecko API
          </a>
          <span aria-hidden>·</span>
          <span>Quotes via Jupiter</span>
          <span aria-hidden>·</span>
          <span>Built for Long Tail</span>
        </div>
      </footer>
    </main>
  );
}
