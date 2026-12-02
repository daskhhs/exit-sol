import React from "react";
/* eslint-disable @next/next/no-img-element */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import QRCode from "qrcode";
import { getTokens } from "./coingecko";
import { isSolanaAddress } from "./types";

/* ── data ──────────────────────────────────────────────────── */

type Sev = "ok" | "warn" | "bad";
export type CardToken = { symbol: string; pct: number; none: boolean; image: string | null };
export type CardData = {
  mode: "wallet" | "token";
  chart: number;
  exit: number;
  gap: number;
  lostPct: number;
  keep: number;
  sev: Sev;
  none: boolean;
  symbol: string;
  image: string | null;
  liq: number | null;
  extra: number | null;
  tokens: CardToken[];
};

const SITE = "exit-sol.vercel.app";
const clean = (s: string) => s.replace(/[^A-Za-z0-9$._-]/g, "").slice(0, 12);
const sevOf = (pct: number): Sev => (pct >= 10 ? "bad" : pct >= 2 ? "warn" : "ok");
const num = (v: string | null) => {
  const n = Number(v);
  return v !== null && v !== "" && Number.isFinite(n) ? n : null;
};

/** Token logos as data URIs, so a slow or missing image can never break the card. */
async function logos(mints: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const valid = mints.filter((m) => isSolanaAddress(m)).slice(0, 3);
  if (!valid.length) return out;
  try {
    const data = await Promise.race([
      getTokens(valid),
      new Promise<never>((_, rej) => setTimeout(() => rej(new Error("timeout")), 2500)),
    ]);
    await Promise.all(
      valid.map(async (m) => {
        const url = data.get(m)?.image;
        if (!url) return;
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 2500);
        try {
          const res = await fetch(url, { signal: ctrl.signal });
          const type = res.headers.get("content-type") ?? "";
          if (!res.ok || !/image\/(png|jpe?g)/.test(type)) return;
          const buf = Buffer.from(await res.arrayBuffer());
          if (buf.length > 400_000) return;
          out.set(m, `data:${type.split(";")[0]};base64,${buf.toString("base64")}`);
        } catch {
          /* fall back to a monogram */
        } finally {
          clearTimeout(t);
        }
      }),
    );
  } catch {
    /* no logos, monograms instead */
  }
  return out;
}

export async function parseCard(p: URLSearchParams): Promise<CardData> {
  const c = num(p.get("c"));
  const e = num(p.get("e"));
  const valid = c !== null && e !== null && c > 0 && e >= 0 && c < 1e13;
  const chart = valid ? c! : 10_000;
  const exit = valid ? Math.min(e!, chart) : 7_420;
  const g = num(p.get("g"));
  const gap = valid && g !== null && g >= 0 ? Math.min(g, chart) : Math.max(0, chart - exit);
  const none = p.get("none") === "1";
  const lostPct = none ? 100 : (gap / chart) * 100;
  const symbol = clean(p.get("s") ?? "");
  const mints = (p.get("m") ?? "").split(",").filter(Boolean);
  const imgs = await logos(mints);

  const tokens: CardToken[] = (p.get("t") ?? "")
    .split(",")
    .slice(0, 3)
    .map((part, i) => {
      const [sym, v] = part.split(":");
      const s = clean(sym ?? "");
      if (!s) return null;
      const image = imgs.get(mints[i] ?? "") ?? null;
      if (v === "none") return { symbol: s, pct: 100, none: true, image };
      const pct = Number(v);
      return Number.isFinite(pct) && pct >= 0 && pct <= 100 ? { symbol: s, pct, none: false, image } : null;
    })
    .filter((x): x is CardToken => x !== null);

  const liq = num(p.get("liq"));
  const extra = num(p.get("x"));
  return {
    mode: symbol ? "token" : "wallet",
    chart,
    exit: none ? 0 : exit,
    gap: none ? chart : gap,
    lostPct,
    keep: Math.max(0, Math.min(100, 100 - lostPct)),
    sev: none ? "bad" : sevOf(lostPct),
    none,
    symbol,
    image: symbol ? imgs.get(mints[0] ?? "") ?? null : null,
    liq: liq !== null && liq > 0 ? liq : null,
    extra: extra !== null && extra > 1 ? extra : null,
    tokens,
  };
}

/* ── assets ────────────────────────────────────────────────── */

let fontsP: Promise<{ name: string; data: Buffer; weight: 500 | 800; style: "normal" }[]> | null = null;
export const cardFonts = () =>
  (fontsP ??= Promise.all([
    readFile(join(process.cwd(), "app/api/og/overpass-800.woff")),
    readFile(join(process.cwd(), "app/api/og/overpass-500.woff")),
  ]).then(([b, m]) => [
    { name: "Overpass", data: b, weight: 800 as const, style: "normal" as const },
    { name: "Overpass", data: m, weight: 500 as const, style: "normal" as const },
  ]));

const qr = (() => {
  const q = QRCode.create(`https://${SITE}`, { errorCorrectionLevel: "M" });
  const n = q.modules.size;
  let d = "";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.modules.get(x, y)) d += `M${x} ${y}h1v1h-1z`;
  return { n, d };
})();

/* ── look ──────────────────────────────────────────────────── */

const SIGN: Record<Sev, { bg: string; deep: string; fg: string; glow: string; label: string }> = {
  ok: { bg: "#00843D", deep: "#006B31", fg: "#FFFFFF", glow: "rgba(0,180,84,", label: "Clean exit" },
  warn: { bg: "#F2B705", deep: "#D9A200", fg: "#241A00", glow: "rgba(242,183,5,", label: "Careful exit" },
  bad: { bg: "#D02A3F", deep: "#A81F31", fg: "#FFFFFF", glow: "rgba(220,40,60,", label: "Bad exit" },
};
const CHIP: Record<Sev, { bg: string; fg: string }> = {
  ok: { bg: "#00843D", fg: "#FFFFFF" },
  warn: { bg: "#F2B705", fg: "#241A00" },
  bad: { bg: "#D02A3F", fg: "#FFFFFF" },
};
const MONO = ["#5B6CFF", "#E0732C", "#9D5CE6", "#1FA67A", "#D9488B", "#3A8FD9"];
const money = (n: number) => "$" + Math.round(n).toLocaleString("en-US");
const short = (n: number) =>
  n >= 1e9 ? `$${(n / 1e9).toFixed(1)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : n >= 1e4 ? `$${(n / 1e3).toFixed(1)}K` : money(n);
const pctLabel = (n: number) => (n >= 10 ? Math.round(n) + "%" : n.toFixed(1) + "%");

function Mark({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32">
      <rect width="32" height="32" rx="7" fill="#00843D" />
      <path d="M14 7H9.5A2.5 2.5 0 0 0 7 9.5v13A2.5 2.5 0 0 0 9.5 25H14" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M11 19.5l4-4 3 3 7-7.5M20.5 11h4.5v4.5" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Pictogram({ sev, size }: { sev: Sev; size: number }) {
  const c = SIGN[sev].fg;
  if (sev === "bad")
    return (
      <svg width={size} height={size} viewBox="0 0 32 32">
        <circle cx="16" cy="16" r="11.5" fill="none" stroke={c} strokeWidth="2.8" />
        <path d="M9.5 16h13" stroke={c} strokeWidth="3.4" strokeLinecap="round" />
      </svg>
    );
  if (sev === "warn")
    return (
      <svg width={size} height={size} viewBox="0 0 32 32">
        <path d="M16 5l12 21H4z" fill="none" stroke={c} strokeWidth="2.8" strokeLinejoin="round" />
        <path d="M16 13v6M16 22.5v.5" stroke={c} strokeWidth="3" strokeLinecap="round" />
      </svg>
    );
  return (
    <svg width={size} height={size} viewBox="0 0 32 32">
      <path d="M14 6H8.5A2.5 2.5 0 0 0 6 8.5v15A2.5 2.5 0 0 0 8.5 26H14" fill="none" stroke={c} strokeWidth="2.8" strokeLinecap="round" />
      <path d="M12.5 16H27m-5-5 5 5-5 5" fill="none" stroke={c} strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Avatar({ symbol, image, size }: { symbol: string; image: string | null; size: number }) {
  if (image) return <img src={image} width={size} height={size} style={{ borderRadius: size, objectFit: "cover" }} />;
  const h = [...symbol].reduce((a, ch) => a + ch.charCodeAt(0), 0);
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        width: size,
        height: size,
        borderRadius: size,
        background: MONO[h % MONO.length],
        color: "#fff",
        fontSize: size * 0.44,
        fontWeight: 800,
        paddingTop: size * 0.06,
      }}
    >
      {symbol.slice(0, 1).toUpperCase()}
    </div>
  );
}

function QR({ size }: { size: number }) {
  return (
    <div
      style={{
        display: "flex",
        padding: size * 0.075,
        borderRadius: size * 0.14,
        background: "#F4F5F2",
        border: "2px solid rgba(255,255,255,0.9)",
      }}
    >
      <svg width={size * 0.85} height={size * 0.85} viewBox={`0 0 ${qr.n} ${qr.n}`} shapeRendering="crispEdges">
        <path d={qr.d} fill="#14181B" />
      </svg>
    </div>
  );
}

/** Backlit acrylic exit sign: sheen, bevel, reflection and a glow spilling onto the wall. */
function Sign({ d, scale = 1 }: { d: CardData; scale?: number }) {
  const s = SIGN[d.sev];
  const k = (n: number) => Math.round(n * scale);
  const lead =
    d.mode === "token" ? (d.none ? `Nobody is buying ${d.symbol} right now` : `Selling all my ${d.symbol} right now gets`) : "Selling everything right now gets";
  return (
    <div
      style={{
        position: "relative",
        display: "flex",
        flexDirection: "column",
        padding: `${k(40)}px ${k(46)}px ${k(40)}px`,
        borderRadius: k(36),
        background: `linear-gradient(165deg, ${s.bg} 0%, ${s.deep} 100%)`,
        color: s.fg,
        border: `${k(2)}px solid rgba(255,255,255,0.10)`,
        borderTop: `${k(2)}px solid rgba(255,255,255,0.42)`,
        borderBottom: `${k(3)}px solid rgba(0,0,0,0.22)`,
        overflow: "hidden",
      }}
    >
      {/* sheen across the top of the acrylic */}
      <div
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          right: 0,
          height: "48%",
          background: "linear-gradient(180deg, rgba(255,255,255,0.20) 0%, rgba(255,255,255,0) 100%)",
          display: "flex",
        }}
      />
      {/* specular streak across the acrylic */}
      <div
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          right: 0,
          bottom: 0,
          backgroundImage:
            "linear-gradient(115deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.16) 18%, rgba(255,255,255,0) 38%, rgba(255,255,255,0) 100%)",
          display: "flex",
        }}
      />
      <div style={{ display: "flex", alignItems: "center", gap: k(18) }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: k(76),
            height: k(76),
            borderRadius: k(20),
            background: "rgba(0,0,0,0.18)",
          }}
        >
          {d.mode === "token" ? <Avatar symbol={d.symbol} image={d.image} size={k(58)} /> : <Pictogram sev={d.sev} size={k(48)} />}
        </div>
        <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
          <div style={{ display: "flex", fontSize: k(30), fontWeight: 800, lineHeight: 1.15 }}>{lead}</div>
          <div style={{ display: "flex", fontSize: k(22), fontWeight: 500, opacity: 0.8, marginTop: k(4) }}>
            Live sell quotes on Solana
          </div>
        </div>
        <div
          style={{
            display: "flex",
            padding: `${k(9)}px ${k(18)}px ${k(5)}px`,
            borderRadius: 99,
            background: "rgba(0,0,0,0.2)",
            fontSize: k(22),
            fontWeight: 800,
          }}
        >
          {d.none ? "Can't sell" : s.label}
        </div>
      </div>

      <div style={{ display: "flex", fontSize: k(184), fontWeight: 800, letterSpacing: -k(8), lineHeight: 1, marginTop: k(30) }}>
        {d.none ? "$0" : money(d.exit)}
      </div>

      <div style={{ display: "flex", marginTop: k(30), height: k(16), borderRadius: k(8), background: "rgba(0,0,0,0.26)" }}>
        <div
          style={{
            display: "flex",
            width: `${d.keep}%`,
            height: k(16),
            borderRadius: k(8),
            background: s.fg,
          }}
        />
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginTop: k(22), fontSize: k(30) }}>
        <div style={{ display: "flex", gap: k(12), fontWeight: 500 }}>
          <span style={{ opacity: 0.85 }}>Chart says</span>
          <span style={{ textDecoration: "line-through", opacity: 0.85 }}>{money(d.chart)}</span>
        </div>
        <div style={{ display: "flex", fontWeight: 800 }}>
          {d.none ? "No buyers" : d.gap < 0.5 ? "Nothing lost" : `${money(d.gap)} lost · ${pctLabel(d.lostPct)}`}
        </div>
      </div>
    </div>
  );
}

/** Frosted glass panel. */
function Glass({ children, pad = 30, radius = 30, grow = false }: { children: React.ReactNode; pad?: number; radius?: number; grow?: boolean }) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        padding: pad,
        borderRadius: radius,
        background: "linear-gradient(160deg, rgba(255,255,255,0.075) 0%, rgba(255,255,255,0.025) 100%)",
        border: "1.5px solid rgba(255,255,255,0.09)",
        borderTop: "1.5px solid rgba(255,255,255,0.20)",
        ...(grow ? { flex: 1 } : {}),
      }}
    >
      {children}
    </div>
  );
}

function TokenRows({ d, big }: { d: CardData; big: boolean }) {
  const f = big ? 1 : 0.78;
  const r = (n: number) => Math.round(n * f);
  return (
    <div style={{ display: "flex", flexDirection: "column" }}>
      {d.tokens.map((t, i) => {
        const chip = CHIP[t.none ? "bad" : sevOf(t.pct)];
        const keep = t.none ? 0 : Math.max(0, 100 - t.pct);
        return (
          <div
            key={i}
            style={{
              display: "flex",
              alignItems: "center",
              gap: r(20),
              padding: `${r(18)}px 0 ${r(16)}px`,
              borderTop: i ? "1.5px solid rgba(255,255,255,0.08)" : "none",
            }}
          >
            <Avatar symbol={t.symbol} image={t.image} size={r(56)} />
            <div style={{ display: "flex", flexDirection: "column", flex: 1, gap: r(10) }}>
              <div style={{ display: "flex", fontSize: r(36), fontWeight: 800, lineHeight: 1 }}>{t.symbol}</div>
              <div style={{ display: "flex", height: r(8), width: "100%", borderRadius: r(4), background: "rgba(255,255,255,0.08)" }}>
                <div style={{ display: "flex", width: `${keep}%`, height: r(8), borderRadius: r(4), background: chip.bg }} />
              </div>
            </div>
            <div
              style={{
                display: "flex",
                padding: `${r(9)}px ${r(16)}px ${r(5)}px`,
                borderRadius: r(10),
                background: chip.bg,
                color: chip.fg,
                fontSize: r(30),
                fontWeight: 800,
              }}
            >
              {t.none ? "Can't sell" : t.pct < 0.05 ? "0%" : `−${pctLabel(t.pct)}`}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function Facts({ d, big }: { d: CardData; big: boolean }) {
  const f = big ? 1 : 0.78;
  const r = (n: number) => Math.round(n * f);
  const rows: [string, string, string?][] = [];
  if (d.liq) rows.push([`All ${d.symbol} liquidity`, short(d.liq)]);
  if (d.liq && !d.none) rows.push(["Your bag vs. liquidity", `${Math.max(1, Math.round((d.chart / d.liq) * 100))}%`]);
  if (d.extra) rows.push(["Selling in 4 parts", `+${money(d.extra)} kept`, "#45D483"]);
  if (!rows.length) rows.push(["Slippage on a full sell", d.none ? "100%" : pctLabel(d.lostPct)]);
  return (
    <div style={{ display: "flex", flexDirection: "column" }}>
      {rows.map(([k, v, color], i) => (
        <div
          key={i}
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "baseline",
            padding: `${r(18)}px 0 ${r(14)}px`,
            borderTop: i ? "1.5px solid rgba(255,255,255,0.08)" : "none",
            fontSize: r(32),
          }}
        >
          <div style={{ display: "flex", color: "#A3ACB1", fontWeight: 500 }}>{k}</div>
          <div style={{ display: "flex", fontWeight: 800, color: color ?? "#F4F5F2", whiteSpace: "nowrap" }}>{v}</div>
        </div>
      ))}
    </div>
  );
}

function Backdrop({ d, children, pad }: { d: CardData; children: React.ReactNode; pad: string }) {
  const g = SIGN[d.sev].glow;
  return (
    <div
      style={{
        position: "relative",
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        padding: pad,
        backgroundColor: "#0E1215",
        // light from the sign spilling down the corridor, and a faint green exit glow below
        backgroundImage: `radial-gradient(circle at 50% 30%, ${g}0.42) 0%, ${g}0.16) 30%, ${g}0) 60%), radial-gradient(circle at 92% 100%, rgba(0,132,61,0.20) 0%, rgba(0,132,61,0) 45%)`,
        color: "#F4F5F2",
        fontFamily: "Overpass",
        overflow: "hidden",
      }}
    >
      {children}
    </div>
  );
}

function Header({ size }: { size: number }) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
      <div style={{ display: "flex", alignItems: "center", gap: Math.round(size * 0.3) }}>
        <Mark size={size} />
        <div style={{ display: "flex", fontSize: size * 0.82, fontWeight: 800, letterSpacing: -1, paddingTop: size * 0.12 }}>Exit</div>
      </div>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
          padding: `${size * 0.16}px ${size * 0.34}px ${size * 0.1}px`,
          borderRadius: 99,
          background: "rgba(255,255,255,0.06)",
          border: "1.5px solid rgba(255,255,255,0.09)",
        borderTop: "1.5px solid rgba(255,255,255,0.20)",
          fontSize: size * 0.42,
          fontWeight: 500,
          color: "#C9CFD2",
        }}
      >
        <div style={{ display: "flex", width: size * 0.17, height: size * 0.17, borderRadius: 99, background: "#45D483", marginTop: -3 }} />
        {SITE}
      </div>
    </div>
  );
}

/* ── layouts ───────────────────────────────────────────────── */

/** 1080×1350 portrait card for downloading and sharing anywhere. */
export function PortraitCard({ d }: { d: CardData }) {
  return (
    <Backdrop d={d} pad="60px 60px 56px">
      <Header size={56} />
      <div style={{ display: "flex", marginTop: 46 }}>
        <div style={{ display: "flex", flexDirection: "column", width: "100%" }}>
          <Sign d={d} />
        </div>
      </div>

      <div style={{ display: "flex", marginTop: 34 }}>
        <div style={{ display: "flex", flexDirection: "column", width: "100%" }}>
          <Glass pad={30}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 24, fontWeight: 800, color: "#A3ACB1", marginBottom: 6 }}>
              <span>
                {d.mode === "token"
                  ? "Why it slips"
                  : d.tokens.some((t) => t.none || t.pct >= 2)
                    ? "Worst exits in this wallet"
                    : "Exits in this wallet"}
              </span>
              <span style={{ fontWeight: 500 }}>{d.mode === "token" ? "" : "kept on a full sell"}</span>
            </div>
            {d.mode === "token" || !d.tokens.length ? <Facts d={d} big /> : <TokenRows d={d} big />}
          </Glass>
        </div>
      </div>

      <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", marginTop: "auto", gap: 32 }}>
        <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
          <div style={{ display: "flex", fontSize: 60, fontWeight: 800, letterSpacing: -2, lineHeight: 1.02 }}>Charts lie.</div>
          <div style={{ display: "flex", fontSize: 60, fontWeight: 800, letterSpacing: -2, lineHeight: 1.02, color: "#45D483" }}>
            Exits don&apos;t.
          </div>
          <div style={{ display: "flex", fontSize: 26, fontWeight: 500, color: "#A3ACB1", marginTop: 16 }}>
            Scan to see what your Solana bag really sells for.
          </div>
          <div style={{ display: "flex", fontSize: 20, fontWeight: 500, color: "#6E787E", marginTop: 14 }}>Data by Coingecko API</div>
        </div>
        <QR size={196} />
      </div>
    </Backdrop>
  );
}

/** 1200×630 landscape card used as the X / link preview. */
export function LandscapeCard({ d }: { d: CardData }) {
  return (
    <Backdrop d={d} pad="44px 48px 40px">
      <Header size={44} />
      <div style={{ display: "flex", gap: 28, marginTop: 30, flex: 1 }}>
        <div style={{ display: "flex", flexDirection: "column", width: 660 }}>
          <Sign d={d} scale={0.66} />
        </div>
        <div style={{ display: "flex", flexDirection: "column", flex: 1, gap: 18 }}>
          <Glass pad={22} radius={24} grow>
            <div style={{ display: "flex", fontSize: 19, fontWeight: 800, color: "#A3ACB1", marginBottom: 2 }}>
              {d.mode === "token" ? "Why it slips" : d.tokens.some((t) => t.none || t.pct >= 2) ? "Worst exits" : "Exits in this wallet"}
            </div>
            {d.mode === "token" || !d.tokens.length ? <Facts d={d} big={false} /> : <TokenRows d={d} big={false} />}
          </Glass>
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <QR size={92} />
            <div style={{ display: "flex", flexDirection: "column" }}>
              <div style={{ display: "flex", fontSize: 26, fontWeight: 800, lineHeight: 1.05 }}>Charts lie.</div>
              <div style={{ display: "flex", fontSize: 26, fontWeight: 800, lineHeight: 1.05, color: "#45D483" }}>Exits don&apos;t.</div>
              <div style={{ display: "flex", fontSize: 15, fontWeight: 500, color: "#6E787E", marginTop: 6 }}>Data by Coingecko API</div>
            </div>
          </div>
        </div>
      </div>
    </Backdrop>
  );
}

/* ── "I exited" card, shown after a sell lands ─────────────── */

export type SoldData = {
  symbol: string;
  image: string | null;
  received: number;
  valueSold: number;
  keptPct: number;
  saved: number | null;
  how: "all" | "parts" | "safe";
  part: number;
  parts: number;
  qty: string;
  when: string;
  whenShort: string;
  sig: string;
};

export async function parseSold(p: URLSearchParams): Promise<SoldData> {
  const received = Math.max(0, num(p.get("r")) ?? 0);
  const valueSold = Math.max(received, num(p.get("v")) ?? received);
  const sv = num(p.get("sv"));
  const howRaw = p.get("how");
  const how = howRaw === "parts" || howRaw === "safe" ? howRaw : "all";
  const ts = num(p.get("ts"));
  const date = ts ? new Date(ts * 1000) : new Date();
  const when =
    date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }) +
    " · " +
    date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) +
    " UTC";
  const whenShort =
    date.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }) +
    ", " +
    date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) +
    " UTC";
  const sig = (p.get("sig") ?? "").replace(/[^1-9A-HJ-NP-Za-km-z]/g, "");
  const mint = p.get("m") ?? "";
  const imgs = await logos([mint]);
  return {
    symbol: clean(p.get("s") ?? "") || "TOKEN",
    image: imgs.get(mint) ?? null,
    received,
    valueSold,
    keptPct: valueSold > 0 ? Math.min(100, (received / valueSold) * 100) : 100,
    saved: sv !== null && sv >= 1 ? sv : null,
    how,
    part: Math.max(1, Math.min(9, num(p.get("pt")) ?? 1)),
    parts: Math.max(1, Math.min(9, num(p.get("pn")) ?? 4)),
    qty: (p.get("q") ?? "").replace(/[^0-9.,KMB]/g, "").slice(0, 10),
    when,
    whenShort,
    sig: sig.length > 12 ? `${sig.slice(0, 4)}…${sig.slice(-4)}` : sig,
  };
}

const howLine = (d: SoldData) =>
  d.how === "parts" ? `Sold in ${d.parts} parts · part ${d.part} of ${d.parts}` : d.how === "safe" ? "Sold only the safe amount" : "Sold all at once";
const stamp = (d: SoldData) => (d.saved ? "Smart exit" : d.keptPct >= 98 ? "Clean exit" : "Exited");

function SoldSign({ d, scale = 1 }: { d: SoldData; scale?: number }) {
  const k = (n: number) => Math.round(n * scale);
  return (
    <div
      style={{
        position: "relative",
        display: "flex",
        flexDirection: "column",
        padding: `${k(40)}px ${k(46)}px ${k(38)}px`,
        borderRadius: k(36),
        background: "linear-gradient(165deg, #00954A 0%, #006B31 100%)",
        color: "#FFFFFF",
        border: `${k(2)}px solid rgba(255,255,255,0.10)`,
        borderTop: `${k(2)}px solid rgba(255,255,255,0.45)`,
        borderBottom: `${k(3)}px solid rgba(0,0,0,0.22)`,
        overflow: "hidden",
      }}
    >
      <div
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          right: 0,
          bottom: 0,
          backgroundImage:
            "linear-gradient(180deg, rgba(255,255,255,0.18) 0%, rgba(255,255,255,0) 45%), linear-gradient(115deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.14) 18%, rgba(255,255,255,0) 38%)",
          display: "flex",
        }}
      />
      <div style={{ display: "flex", alignItems: "center", gap: k(18) }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: k(76),
            height: k(76),
            borderRadius: k(20),
            background: "rgba(0,0,0,0.18)",
          }}
        >
          <Avatar symbol={d.symbol} image={d.image} size={k(58)} />
        </div>
        <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
          <div style={{ display: "flex", fontSize: k(34), fontWeight: 800, lineHeight: 1.1 }}>Exited {d.symbol}</div>
          <div style={{ display: "flex", fontSize: k(23), fontWeight: 500, opacity: 0.85, marginTop: k(4) }}>{howLine(d)}</div>
        </div>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: k(8),
            padding: `${k(9)}px ${k(18)}px ${k(5)}px`,
            borderRadius: 99,
            background: "rgba(255,255,255,0.18)",
            border: "1.5px solid rgba(255,255,255,0.35)",
            fontSize: k(22),
            fontWeight: 800,
          }}
        >
          <svg width={k(20)} height={k(20)} viewBox="0 0 20 20">
            <path d="M4 10.5l4 4 8-9" fill="none" stroke="#fff" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          {stamp(d)}
        </div>
      </div>

      <div style={{ display: "flex", alignItems: "baseline", gap: k(18), marginTop: k(30) }}>
        <div style={{ display: "flex", fontSize: k(168), fontWeight: 800, letterSpacing: -k(7), lineHeight: 1 }}>
          +{money(d.received)}
        </div>
        <div style={{ display: "flex", fontSize: k(40), fontWeight: 800, opacity: 0.85 }}>USDC</div>
      </div>

      <div style={{ display: "flex", marginTop: k(30), height: k(16), borderRadius: k(8), background: "rgba(0,0,0,0.26)" }}>
        <div style={{ display: "flex", width: `${d.keptPct}%`, height: k(16), borderRadius: k(8), background: "#FFFFFF" }} />
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", marginTop: k(20), fontSize: k(29) }}>
        <div style={{ display: "flex", fontWeight: 500, opacity: 0.9 }}>{d.qty ? `${d.qty} ${d.symbol} sold` : `${d.symbol} sold`}</div>
        <div style={{ display: "flex", fontWeight: 800 }}>Kept {pctLabel(d.keptPct)} of chart value</div>
      </div>
    </div>
  );
}

function SoldStats({ d, big }: { d: SoldData; big: boolean }) {
  const f = big ? 1 : 0.72;
  const r = (n: number) => Math.round(n * f);
  const cell = (label: string, value: string, color?: string) => (
    <div style={{ display: "flex", flexDirection: "column", gap: r(6), width: "50%", padding: `${r(18)}px ${r(4)}px ${r(14)}px` }}>
      <div style={{ display: "flex", fontSize: r(23), fontWeight: 500, color: "#A3ACB1" }}>{label}</div>
      <div style={{ display: "flex", fontSize: r(38), fontWeight: 800, color: color ?? "#F4F5F2", letterSpacing: -0.5 }}>{value}</div>
    </div>
  );
  return (
    <div style={{ display: "flex", flexDirection: "column" }}>
      <div style={{ display: "flex" }}>
        {d.saved
          ? cell("Kept vs. dumping it all", `+${money(d.saved)}`, "#45D483")
          : cell("Slippage on this sell", pctLabel(Math.max(0, 100 - d.keptPct)), "#45D483")}
        {cell("Chart value sold", money(d.valueSold))}
      </div>
      <div style={{ display: "flex", borderTop: "1.5px solid rgba(255,255,255,0.08)" }}>
        {cell("Exit time", big ? d.when : d.whenShort)}
        {cell("On-chain proof", d.sig ? `${d.sig}` : "Solana")}
      </div>
    </div>
  );
}

function SoldBackdrop({ children, pad }: { children: React.ReactNode; pad: string }) {
  return (
    <div
      style={{
        position: "relative",
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        padding: pad,
        backgroundColor: "#0E1215",
        backgroundImage:
          "radial-gradient(circle at 50% 28%, rgba(0,180,84,0.40) 0%, rgba(0,180,84,0.14) 30%, rgba(0,180,84,0) 60%), radial-gradient(circle at 8% 100%, rgba(69,212,131,0.12) 0%, rgba(69,212,131,0) 40%)",
        color: "#F4F5F2",
        fontFamily: "Overpass",
        overflow: "hidden",
      }}
    >
      {children}
    </div>
  );
}

/** Portrait 1080×1350 "I exited" card. The user is the hero; Exit signs it quietly. */
export function SoldPortrait({ d }: { d: SoldData }) {
  return (
    <SoldBackdrop pad="60px 60px 56px">
      <Header size={56} />
      <div style={{ display: "flex", marginTop: 46 }}>
        <div style={{ display: "flex", flexDirection: "column", width: "100%" }}>
          <SoldSign d={d} />
        </div>
      </div>
      <div style={{ display: "flex", marginTop: 34 }}>
        <div style={{ display: "flex", flexDirection: "column", width: "100%" }}>
          <Glass pad={26}>
            <SoldStats d={d} big />
          </Glass>
        </div>
      </div>
      <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", marginTop: "auto", gap: 32 }}>
        <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
          <div style={{ display: "flex", fontSize: 46, fontWeight: 800, letterSpacing: -1.5, lineHeight: 1.08 }}>
            Checked the exit before selling.
          </div>
          <div style={{ display: "flex", fontSize: 26, fontWeight: 500, color: "#A3ACB1", marginTop: 14 }}>
            Exited with Exit. Scan to check yours.
          </div>
          <div style={{ display: "flex", fontSize: 20, fontWeight: 500, color: "#6E787E", marginTop: 14 }}>
            Quotes via Jupiter · Data by Coingecko API
          </div>
        </div>
        <QR size={180} />
      </div>
    </SoldBackdrop>
  );
}

/** Landscape 1200×630 version for the X link preview. */
export function SoldLandscape({ d }: { d: SoldData }) {
  return (
    <SoldBackdrop pad="44px 48px 40px">
      <Header size={44} />
      <div style={{ display: "flex", gap: 28, marginTop: 30, flex: 1 }}>
        <div style={{ display: "flex", flexDirection: "column", width: 660 }}>
          <SoldSign d={d} scale={0.66} />
        </div>
        <div style={{ display: "flex", flexDirection: "column", flex: 1, gap: 18 }}>
          <Glass pad={18} radius={24} grow>
            <SoldStats d={d} big={false} />
          </Glass>
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <QR size={88} />
            <div style={{ display: "flex", flexDirection: "column" }}>
              <div style={{ display: "flex", fontSize: 22, fontWeight: 800, lineHeight: 1.1 }}>Checked the exit</div>
              <div style={{ display: "flex", fontSize: 22, fontWeight: 800, lineHeight: 1.1 }}>before selling.</div>
              <div style={{ display: "flex", fontSize: 15, fontWeight: 500, color: "#6E787E", marginTop: 6 }}>Exited with Exit</div>
            </div>
          </div>
        </div>
      </div>
    </SoldBackdrop>
  );
}
