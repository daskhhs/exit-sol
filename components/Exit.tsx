"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Ticker } from "./Ticker";
import { Board, RefreshIcon } from "./Board";
import { Detail } from "./Detail";
import { Logo, Pictogram } from "./Logo";
import { WalletSheet } from "./WalletSheet";
import { ShareSheet, type ShareOption } from "./ShareSheet";
import { useWallet, isMobile } from "./useWallet";
import { usd, amount, pct, loss, short } from "@/lib/format";
import {
  categoryOf,
  isWalletInput,
  type Category,
  type Detail as DetailData,
  type ExitResult,
  type Row,
  type StreamEvent,
} from "@/lib/types";

const UPDATED = process.env.NEXT_PUBLIC_UPDATED_AT
  ? new Date(process.env.NEXT_PUBLIC_UPDATED_AT).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" })
  : null;

type Status = "idle" | "loading" | "done" | "error";
const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
type Sev = "ok" | "warn" | "bad" | "pending";
type Sort = "worst" | "safest" | "largest";
const CAT_LABEL: Record<Category, string> = { token: "Tokens", stock: "Stocks", stable: "Stablecoins" };

const DEMO = process.env.NEXT_PUBLIC_DEMO_WALLET || "";
const severity = (gapPct: number): Sev => (gapPct >= 10 ? "bad" : gapPct >= 2 ? "warn" : "ok");

function ageText(ms: number) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 5) return "just now";
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  return m < 60 ? `${m}m ago` : `${Math.floor(m / 60)}h ago`;
}

export default function Exit({ feeBps = 0 }: { feeBps?: number }) {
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
  const [sheet, setSheet] = useState(false);
  const [menu, setMenu] = useState(false);
  const [copied, setCopied] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [shareKey, setShareKey] = useState("wallet");
  const [soldShare, setSoldShare] = useState<ShareOption | null>(null);
  const [summaryOut, setSummaryOut] = useState(false);
  const [narrow, setNarrow] = useState(false);
  const [heroVal, setHeroVal] = useState(10_000);
  const [cat, setCat] = useState<"all" | Category>("all");
  const [sort, setSort] = useState<Sort>("worst");
  const [pricedAt, setPricedAt] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const abort = useRef<AbortController | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const summaryRef = useRef<HTMLDivElement>(null);
  const [scrolled, setScrolled] = useState(false);
  const lastRun = useRef("");

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 480px)");
    const sync = () => setNarrow(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    const t = setTimeout(() => setHeroVal(7_420), 900);
    return () => {
      mq.removeEventListener("change", sync);
      clearTimeout(t);
    };
  }, []);

  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 8);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);

  // Move the sign's specular highlight with the pointer, like light on acrylic.
  const glint = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse") return;
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--gx", `${((e.clientX - r.left) / r.width) * 100}%`);
    e.currentTarget.style.setProperty("--gy", `${((e.clientY - r.top) / r.height) * 100}%`);
  };

  /* ── core run ─────────────────────────────────────────────── */
  const run = useCallback(async (raw: string) => {
    const addr = raw.trim();
    if (!isWalletInput(addr)) return;
    abort.current?.abort();
    const ctrl = new AbortController();
    abort.current = ctrl;
    lastRun.current = addr;

    setInput(addr);
    setStatus("loading");
    setRows([]);
    setExits({});
    setSlot(null);
    setError("");
    setFinalMs(null);
    setOpen(null);
    setDetails({});
    setPricedAt(null);
    setCat("all");
    window.history.replaceState(null, "", `?w=${encodeURIComponent(addr)}`);
    const el = inputRef.current;
    if (el) {
      el.blur();
      el.scrollLeft = 0;
    }
    window.scrollTo({ top: 0 });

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
            setPricedAt(Date.now());
            setStatus("done");
          }
        }
      }
    } catch (e) {
      if (ctrl.signal.aborted) return;
      setError(e instanceof Error ? e.message : "Something broke.");
      setStatus("error");
    } finally {
      clearInterval(clock);
    }
  }, []);

  useEffect(() => {
    const w = new URLSearchParams(window.location.search).get("w");
    if (w && isWalletInput(w)) run(w);
    else if (!isMobile()) inputRef.current?.focus();
  }, [run]);

  const onChange = (v: string) => {
    setInput(v);
    if (isWalletInput(v) && v.trim() !== lastRun.current) run(v);
  };

  const paste = async () => {
    try {
      const t = (await navigator.clipboard.readText()).trim();
      if (t) onChange(t);
      else inputRef.current?.focus();
    } catch {
      inputRef.current?.focus();
    }
  };

  const reset = () => {
    abort.current?.abort();
    lastRun.current = "";
    setStatus("idle");
    setInput("");
    setRows([]);
    setExits({});
    setOpen(null);
    window.history.replaceState(null, "", "/");
    window.scrollTo({ top: 0 });
  };

  /* ── token detail ─────────────────────────────────────────── */
  const toggle = (r: Row) => {
    const next = open === r.mint ? null : r.mint;
    setOpen(next);
    if (next && !(r.mint in details) && r.mint !== USDC_MINT) {
      const q = new URLSearchParams({ mint: r.mint, raw: r.rawAmount, value: String(r.chartValue) });
      fetch(`/api/token?${q}`)
        .then((res) => (res.ok ? res.json() : null))
        .catch(() => null)
        .then((d) => setDetails((p) => ({ ...p, [r.mint]: d })));
    }
  };

  /* ── derived view ─────────────────────────────────────────── */
  const view = useMemo(() => {
    const all = rows.map((r) => {
      const e = exits[r.mint];
      const exitValue = e ? e.exitValue : null;
      const gap = exitValue === null ? 0 : Math.max(0, r.chartValue - exitValue);
      const gapPct = r.chartValue > 0 ? (gap / r.chartValue) * 100 : e?.method === "none" ? 100 : 0;
      return { ...r, exit: e, exitValue, gap, gapPct: e?.method === "none" ? 100 : gapPct, cat: categoryOf(r) };
    });
    // Totals always describe the whole wallet, whatever is filtered below.
    const chart = all.reduce((s, r) => s + r.chartValue, 0);
    const exit = all.reduce((s, r) => s + (r.exitValue ?? r.chartValue), 0);
    const gap = Math.max(0, chart - exit);
    const resolved = all.filter((r) => r.exit).length;
    const worst = [...all].filter((r) => r.exit && r.gap > 0).sort((a, b) => b.gap - a.gap)[0] ?? null;

    const counts = all.reduce<Record<Category, number>>((c, r) => ((c[r.cat] += 1), c), { token: 0, stock: 0, stable: 0 });
    const list = all.filter((r) => cat === "all" || r.cat === cat);
    list.sort((a, b) => {
      if (sort === "largest") return b.chartValue - a.chartValue;
      if (a.exit && !b.exit) return -1;
      if (!a.exit && b.exit) return 1;
      if (sort === "safest") return a.gapPct - b.gapPct || b.chartValue - a.chartValue;
      return b.gap - a.gap || b.chartValue - a.chartValue;
    });
    return { all, list, chart, exit, gap, gapPct: chart ? (gap / chart) * 100 : 0, resolved, worst, counts };
  }, [rows, exits, cat, sort]);

  const verdict = useMemo(() => {
    if (status !== "done" || !view.all.length) return null;
    if (view.gapPct < 1) return "Clean. You could sell everything right now and keep almost all of it.";
    const w = view.worst;
    if (!w) return null;
    const share = view.gap ? (w.gap / view.gap) * 100 : 0;
    const lead = share >= 60 ? `Most of the damage is ${w.symbol}.` : `${w.symbol} is your worst exit.`;
    return w.exit?.method === "none"
      ? `${lead} Nobody is buying it right now, so there's no way to sell.`
      : `${lead} Selling it all at once costs you ${usd(w.gap)}. Open it to see a smarter way out.`;
  }, [status, view]);

  const showSummary = status === "loading" || view.all.length > 0;

  useEffect(() => {
    const el = summaryRef.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setSummaryOut(!e.isIntersecting && e.boundingClientRect.top < 0));
    io.observe(el);
    return () => io.disconnect();
  }, [showSummary]);

  /* ── share ────────────────────────────────────────────────── */
  const shareData = useMemo(() => {
    if (typeof window === "undefined" || !view.all.length) return null;
    const who = owner || input;
    const id = who.slice(0, 6);
    const site = location.origin;
    const symOf = (x: string) => x.replace(/[^A-Za-z0-9$._-]/g, "").slice(0, 12) || "token";

    // Whole wallet: the three worst exits, with mints so the card can show their logos.
    const worst = [...view.all]
      .filter((r) => r.exit && (r.gap > 0 || r.exit.method === "none"))
      .sort((a, b) => (b.exit?.method === "none" ? 1e15 : b.gap) - (a.exit?.method === "none" ? 1e15 : a.gap))
      .slice(0, 3);
    const walletQ =
      `c=${Math.round(view.chart)}&e=${Math.round(view.exit)}&g=${Math.round(view.gap)}` +
      (worst.length
        ? `&t=${encodeURIComponent(worst.map((r) => `${symOf(r.symbol)}:${r.exit?.method === "none" ? "none" : r.gapPct.toFixed(1)}`).join(","))}` +
          `&m=${worst.map((r) => r.mint).join(",")}`
        : "");
    const walletText =
      view.gapPct < 1
        ? `My Solana bag would sell for ${usd(view.exit)} right now, almost exactly what the chart says. Check yours on Exit:`
        : `My chart says ${usd(view.chart)}. Selling right now gets ${usd(view.exit)}. That's ${usd(view.gap)} lost to slippage. Check yours on Exit:`;

    // The page link carries the same numbers, so X and Telegram show this exact card in the post.
    const page = (q: string) => `${site}/?w=${encodeURIComponent(who)}&${q}`;
    const options: ShareOption[] = [
      { key: "wallet", label: "Whole wallet", cardUrl: `/api/card?${walletQ}`, pageUrl: page(walletQ), text: walletText, fileName: `exit-${id}.png` },
    ];

    for (const r of [...view.all].filter((x) => x.exit && x.mint !== USDC_MINT).sort((a, b) => b.gap - a.gap)) {
      const sym = symOf(r.symbol);
      const none = r.exit?.method === "none";
      const extra = details[r.mint]?.smart?.split?.extra;
      const q =
        `c=${Math.round(r.chartValue)}&e=${Math.round(r.exitValue ?? 0)}&g=${Math.round(r.gap)}&s=${encodeURIComponent(sym)}&m=${r.mint}` +
        (none ? "&none=1" : "") +
        (r.liquidity ? `&liq=${Math.round(r.liquidity)}` : "") +
        (extra && extra > 1 ? `&x=${Math.round(extra)}` : "");
      options.push({
        key: r.mint,
        label: sym,
        cardUrl: `/api/card?${q}`,
        pageUrl: page(q),
        fileName: `exit-${sym.toLowerCase()}.png`,
        text: none
          ? `The chart says my ${sym} is worth ${usd(r.chartValue)}. Right now nobody is buying it, so it can't be sold. Check yours on Exit:`
          : r.gapPct < 1
            ? `My ${sym} sells for ${usd(r.exitValue ?? 0)} right now, right on the chart. Check yours on Exit:`
            : `The chart says my ${sym} is worth ${usd(r.chartValue)}. Selling it right now gets ${usd(r.exitValue ?? 0)}. That's ${usd(r.gap)} lost to slippage. Check yours on Exit:`,
      });
    }
    return { options };
  }, [view, owner, input, details]);

  const copyLink = async () => {
    await navigator.clipboard.writeText(location.href).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  };

  const onConnected = (addr: string) => {
    if (status === "idle" || !owner) run(addr);
  };

  const started = status !== "idle";
  const ms = finalMs ?? elapsed;
  const sev: Sev = status === "done" ? severity(view.gapPct) : status === "error" ? "bad" : "pending";
  const keepPct = view.chart ? Math.max(0, Math.min(100, (view.exit / view.chart) * 100)) : 100;

  return (
    <main className={`shell ${started ? "is-started" : "is-idle"}`}>
      <header className={`top ${scrolled ? "is-scrolled" : ""}`}>
        <Logo onClick={reset} />
        <div className="top-right">
          <a
            className="top-gh"
            href="https://github.com/daskhhs/exit-sol"
            target="_blank"
            rel="noreferrer"
            aria-label="Exit is open source on GitHub"
            title="Open source on GitHub"
          >
            <svg viewBox="0 0 16 16" width="19" height="19" aria-hidden fill="currentColor">
              <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
            </svg>
          </a>
          {wallet.address ? (
            <div className="acct">
              <button className="acct-btn" onClick={() => setMenu((m) => !m)} aria-expanded={menu}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {wallet.wallet?.icon && <img src={wallet.wallet.icon} alt="" width={18} height={18} />}
                {short(wallet.address)}
              </button>
              {menu && (
                <div className="acct-menu" role="menu">
                  <button
                    role="menuitem"
                    onClick={() => {
                      setMenu(false);
                      run(wallet.address!);
                    }}
                  >
                    Check this wallet
                  </button>
                  <button
                    role="menuitem"
                    onClick={() => {
                      setMenu(false);
                      wallet.disconnect();
                    }}
                  >
                    Disconnect
                  </button>
                </div>
              )}
            </div>
          ) : (
            <button className="connect" onClick={() => setSheet(true)}>
              Connect wallet
            </button>
          )}
        </div>
      </header>

      {!started && (
        <section className="intro">
          <div className="intro-copy">
            <h1 className="headline">
              <span className="hl-a">
                Your chart says <span className="hl-strike">$10,000</span>.
              </span>
              <span className="hl-b">
                Selling gets you <Ticker value={heroVal} duration={1500} format={(n) => usd(n)} className="hl-num" />.
              </span>
            </h1>
            <p className="lede">
              Charts lie, exits don&apos;t. Paste any Solana wallet to see what every token really sells for right now,
              after slippage.
            </p>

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
                <span className="hint">That isn&apos;t a Solana wallet</span>
              ) : (
                <button className="paste" onClick={paste}>
                  Paste
                </button>
              )}
            </div>
            <p className="assure">
              Read-only. Nothing to connect or sign.{" "}
              {!wallet.address && (
                <button className="textlink" onClick={() => setSheet(true)}>
                  Use my wallet instead
                </button>
              )}
              {DEMO && (
                <button className="textlink" onClick={() => onChange(DEMO)}>
                  Try an example wallet
                </button>
              )}
            </p>
          </div>
          <Board />
        </section>
      )}

      {started && (
        <section className="result">
          <div className="field compact has-clear">
            <input
              ref={inputRef}
              value={input}
              onChange={(e) => onChange(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && run(input)}
              placeholder="Check another wallet"
              spellCheck={false}
              autoComplete="off"
              autoCapitalize="off"
              autoCorrect="off"
              aria-label="Solana wallet address or .sol name"
            />
            {input && !isWalletInput(input) ? (
              <span className="hint">That isn&apos;t a Solana wallet</span>
            ) : (
              <button className="paste ghost" onClick={paste}>
                Paste
              </button>
            )}
            <button className="clear" onClick={reset} aria-label="Clear and go back" title="Clear and check another wallet">
              <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden>
                <path d="M5.5 5.5l9 9M14.5 5.5l-9 9" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </button>
          </div>

          {showSummary && (
            <div
              ref={summaryRef}
              className={`exit-sign s-${sev} ${status === "done" ? "is-lit" : ""}`}
              aria-live="polite"
              onPointerMove={glint}
            >
              <span className="sign-glint" aria-hidden />
              <div className="sign-top">
                <span className="sign-pic">
                  <Pictogram kind={sev} />
                </span>
                <span className="sign-label">
                  {status === "loading" ? "Pricing every token…" : "Selling everything right now gets you"}
                </span>
                <span className="sign-time" title="Time to answer">
                  {(ms / 1000).toFixed(2)}s
                </span>
              </div>
              <Ticker className="sign-num" value={view.exit} format={(n) => usd(n)} />
              <div className="keep" aria-hidden>
                <span style={{ width: `${keepPct}%` }} />
              </div>
              <div className="sign-foot">
                <span className="sign-chart">
                  Chart says <s>{usd(view.chart)}</s>
                </span>
                <span className="sign-loss">
                  {status === "loading"
                    ? `${view.resolved} of ${view.all.length} priced`
                    : view.gap < 0.5
                      ? "Nothing lost to slippage"
                      : `${usd(view.gap)} lost to slippage (${pct(view.gapPct)})`}
                </span>
              </div>
            </div>
          )}

          {verdict && (
            <p className="verdict">
              <b>{verdict.split(". ")[0]}.</b> {verdict.split(". ").slice(1).join(". ")}
            </p>
          )}

          {(status !== "error" || view.all.length > 0) && (
            <div className="meta">
              <button className="meta-wallet" onClick={copyLink} title="Copy a link to this result">
                {copied ? "Link copied" : short(owner || input)}
              </button>
              {slot && (
                <span className="meta-slot">
                  {pricedAt ? `Priced ${ageText(now - pricedAt)}` : "Pricing"} at Solana slot {slot.toLocaleString("en-US")}
                </span>
              )}
              <span className="meta-actions">
                {status !== "loading" && (owner || input) && (
                  <button className="refresh-btn" onClick={() => run(owner || input)} title="Get fresh prices">
                    <RefreshIcon />
                    Refresh
                  </button>
                )}
                {status === "done" && view.all.length > 0 && (
                  <button
                    className="share"
                    onClick={() => {
                      setShareKey("wallet");
                      setShareOpen(true);
                    }}
                  >
                    Share result
                  </button>
                )}
              </span>
            </div>
          )}

          {status === "error" && (
            <div className="notice is-err">
              <p>{error}</p>
              <button className="textlink" onClick={() => run(input)}>
                Try again
              </button>
            </div>
          )}
          {status === "done" && view.all.length === 0 && (
            <div className="notice">
              <p>Nothing to sell in this wallet. It&apos;s empty, or every token is worth less than $0.50.</p>
            </div>
          )}

          {view.all.length > 1 && (
            <div className="list-tools">
              {(Object.keys(view.counts) as Category[]).filter((c) => view.counts[c] > 0).length > 1 ? (
                <div className="seg sm" role="tablist" aria-label="Show">
                  <button role="tab" aria-selected={cat === "all"} className={cat === "all" ? "on" : ""} onClick={() => setCat("all")}>
                    All <span className="n">{view.all.length}</span>
                  </button>
                  {(Object.keys(view.counts) as Category[])
                    .filter((c) => view.counts[c] > 0)
                    .map((c) => (
                      <button key={c} role="tab" aria-selected={cat === c} className={cat === c ? "on" : ""} onClick={() => setCat(c)}>
                        {CAT_LABEL[c]} <span className="n">{view.counts[c]}</span>
                      </button>
                    ))}
                </div>
              ) : (
                <span className="list-count">
                  {view.all.length} tokens
                </span>
              )}
              <label className="sort">
                <span className="sort-label">Sort</span>
                <select value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
                  <option value="worst">Biggest loss first</option>
                  <option value="safest">Safest first</option>
                  <option value="largest">Largest first</option>
                </select>
              </label>
            </div>
          )}

          <ol className="rows">
            {status === "loading" &&
              !rows.length &&
              Array.from({ length: 4 }, (_, i) => (
                <li key={i} className="row is-skel" aria-hidden>
                  <span className="tok-ph" />
                  <span className="skel-line" />
                </li>
              ))}
            {view.list.map((r) => {
              const s: Sev = r.exit ? (r.exit.method === "none" ? "bad" : severity(r.gapPct)) : "pending";
              const isOpen = open === r.mint;
              return (
                <li key={r.mint} className={`row r-${s} ${isOpen ? "is-open" : ""}`}>
                  <button className="row-main" onClick={() => toggle(r)} aria-expanded={isOpen}>
                    {r.image ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img className="tok-img" src={r.image} alt="" width={38} height={38} loading="lazy" />
                    ) : (
                      <span className="tok-ph">{r.symbol.slice(0, 1)}</span>
                    )}
                    <span className="tok-txt">
                      <b>{r.symbol}</b>
                      <small>
                        <span className="amt">{amount(r.amount)} tokens</span>
                        <span className="sep" aria-hidden />
                        <span>{r.liquidity ? `${usd(r.liquidity, true)} liquidity` : "liquidity unknown"}</span>
                      </small>
                    </span>
                    <span className="tok-vals">
                      <span className="v-chart">{usd(r.chartValue)}</span>
                      <span key={r.exit ? "q" : "p"} className="v-exit">
                        {r.exitValue === null ? (
                          <span className="pending-dots" aria-label="Quoting">
                            <i />
                            <i />
                            <i />
                          </span>
                        ) : r.exit?.method === "none" ? (
                          "Can't sell"
                        ) : (
                          <>
                            {r.exit?.method === "estimate" && (
                              <abbr className="est" title="No live route. Estimated from pool size.">
                                ≈
                              </abbr>
                            )}
                            {usd(r.exitValue)}
                          </>
                        )}
                      </span>
                    </span>
                    <span key={r.exit ? "q" : "p"} className={`chip ${r.exit ? s : "pending"}`}>
                      {r.exit ? (r.exit.method === "none" ? "−100%" : loss(r.gapPct)) : ""}
                    </span>
                    <svg className="chev" viewBox="0 0 16 16" width="16" height="16" aria-hidden>
                      <path d="M6 4l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                    </svg>
                  </button>
                  {isOpen && (
                    <Detail
                      row={r}
                      owner={owner}
                      data={r.mint in details ? details[r.mint] : undefined}
                      wallet={wallet}
                      feeBps={feeBps}
                      onConnect={() => setSheet(true)}
                      onSold={() => run(owner)}
                      onShareSold={(opt) => {
                        setSoldShare(opt);
                        setShareOpen(true);
                      }}
                      onShare={
                        r.mint === USDC_MINT || !r.exit
                          ? undefined
                          : () => {
                              setShareKey(r.mint);
                              setShareOpen(true);
                            }
                      }
                    />
                  )}
                </li>
              );
            })}
          </ol>
          {status === "done" && view.all.length > 1 && !open && (
            <p className="rows-hint">Open any token to see how to sell it with less slippage.</p>
          )}
        </section>
      )}

      {started && view.all.length > 0 && (
        <div className={`mini s-${sev} ${summaryOut ? "show" : ""}`} aria-hidden={!summaryOut}>
          <s>{usd(view.chart)}</s>
          <b>{usd(view.exit)}</b>
          <span className="mini-loss">{loss(view.gapPct)}</span>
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
          <a className="gh" href="https://github.com/daskhhs/exit-sol" target="_blank" rel="noreferrer">
            <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden fill="currentColor">
              <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
            </svg>
            Open source
          </a>
          {UPDATED && (
            <span className="upd" title="The day this version went live">
              <i aria-hidden /> Last updated {UPDATED}
            </span>
          )}
        </div>
        <p className="sources src-main">
          <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">
            Data by Coingecko API.
          </a>
        </p>
        <p className="sources">Sell quotes from Jupiter. Built for Long Tail.</p>
        <p className="sources">
          Checking a wallet is free.
          {feeBps > 0 && ` Selling through Exit includes a ${(feeBps / 100).toFixed(1)}% fee, shown before you approve.`}
        </p>
      </footer>

      {(soldShare || shareData) && (
        <ShareSheet
          open={shareOpen}
          onClose={() => {
            setShareOpen(false);
            setSoldShare(null);
          }}
          title={soldShare ? "Share your exit" : "Share your exit check"}
          options={soldShare ? [soldShare] : shareData!.options}
          initial={soldShare ? soldShare.key : shareKey}
        />
      )}

      <WalletSheet open={sheet} onClose={() => setSheet(false)} wallet={wallet} onConnected={onConnected} />
    </main>
  );
}
