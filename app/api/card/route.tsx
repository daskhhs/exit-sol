import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export const runtime = "nodejs";

/**
 * Downloadable share card, 1080×1350 (portrait, fits X, Telegram, Instagram).
 * Everything comes from query params so the card is reproducible from the share link.
 *   c = chart value, e = exit value, g = lost to slippage, t = "SYM:pct,SYM:pct,SYM:none"
 */

const money = (n: number) => "$" + Math.round(n).toLocaleString("en-US");
const font = (file: string) => readFile(join(process.cwd(), "app/api/og", file));

const SIGN = {
  ok: { bg: "#00843D", fg: "#FFFFFF", label: "Clean exit" },
  warn: { bg: "#F2B705", fg: "#241A00", label: "Careful exit" },
  bad: { bg: "#C8283A", fg: "#FFFFFF", label: "Bad exit" },
};
const CHIP = {
  ok: { bg: "#00843D", fg: "#FFFFFF" },
  warn: { bg: "#F2B705", fg: "#241A00" },
  bad: { bg: "#C8283A", fg: "#FFFFFF" },
};
const sevOf = (pct: number) => (pct >= 10 ? "bad" : pct >= 2 ? "warn" : "ok");

function parseTokens(raw: string | null) {
  if (!raw) return [];
  return raw
    .split(",")
    .slice(0, 3)
    .map((part) => {
      const [sym, v] = part.split(":");
      const symbol = (sym ?? "").replace(/[^A-Za-z0-9$._-]/g, "").slice(0, 12);
      if (!symbol) return null;
      if (v === "none") return { symbol, pct: 100, none: true };
      const pct = Number(v);
      return Number.isFinite(pct) && pct >= 0 && pct <= 100 ? { symbol, pct, none: false } : null;
    })
    .filter((x): x is { symbol: string; pct: number; none: boolean } => x !== null);
}

function Mark({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32">
      <rect width="32" height="32" rx="7" fill="#00843D" />
      <path d="M14 7H9.5A2.5 2.5 0 0 0 7 9.5v13A2.5 2.5 0 0 0 9.5 25H14" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M11 19.5l4-4 3 3 7-7.5M20.5 11h4.5v4.5" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export async function GET(req: Request) {
  const p = new URL(req.url).searchParams;
  const c = Number(p.get("c"));
  const e = Number(p.get("e"));
  const valid = Number.isFinite(c) && Number.isFinite(e) && c > 0 && e >= 0 && c < 1e13;
  const chart = valid ? c : 10_000;
  const exit = valid ? Math.min(e, chart) : 7_420;
  const g = Number(p.get("g"));
  const gap = valid && Number.isFinite(g) && g >= 0 ? Math.min(g, chart) : Math.max(0, chart - exit);
  const lostPct = (gap / chart) * 100;
  const sev = p.get("none") === "1" ? "bad" : sevOf(lostPct);
  const sign = SIGN[sev];
  const keep = p.get("none") === "1" ? 0 : Math.max(0, Math.min(100, 100 - lostPct));
  const tokens = parseTokens(p.get("t"));
  const single = (p.get("s") ?? "").replace(/[^A-Za-z0-9$._-]/g, "").slice(0, 12);
  const none = p.get("none") === "1";
  const liq = Number(p.get("liq"));
  const extra = Number(p.get("x")); // extra kept by selling in parts
  const pctLabel = (n: number) => (n >= 10 ? Math.round(n) + "%" : n.toFixed(1) + "%");

  const [bold, medium] = await Promise.all([font("overpass-800.woff"), font("overpass-500.woff")]);

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          padding: "64px 64px 56px",
          background: "#14181B",
          color: "#F4F5F2",
          fontFamily: "Overpass",
        }}
      >
        {/* header */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <Mark size={56} />
            <div style={{ display: "flex", fontSize: 46, fontWeight: 800, letterSpacing: -1, paddingTop: 8 }}>Exit</div>
          </div>
          <div style={{ display: "flex", fontSize: 26, fontWeight: 500, color: "#A3ACB1" }}>Solana exit check</div>
        </div>

        {/* the sign */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            marginTop: 48,
            padding: "40px 44px 40px",
            borderRadius: 32,
            background: sign.bg,
            color: sign.fg,
            boxShadow: `0 40px 90px -40px ${sign.bg}`,
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div style={{ display: "flex", fontSize: 30, fontWeight: 800 }}>
              {single ? `Selling all my ${single} right now gets` : "Selling everything right now gets"}
            </div>
            <div
              style={{
                display: "flex",
                padding: "8px 16px 4px",
                borderRadius: 99,
                background: "rgba(0,0,0,0.18)",
                fontSize: 22,
                fontWeight: 800,
              }}
            >
              {none ? "Can't sell" : sign.label}
            </div>
          </div>
          <div style={{ display: "flex", fontSize: 168, fontWeight: 800, letterSpacing: -7, lineHeight: 1, marginTop: 24 }}>
            {none ? "$0" : money(exit)}
          </div>
          <div style={{ display: "flex", marginTop: 34, height: 14, borderRadius: 7, background: "rgba(0,0,0,0.24)" }}>
            <div style={{ display: "flex", width: `${keep}%`, height: 14, borderRadius: 7, background: sign.fg }} />
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", marginTop: 22, fontSize: 30 }}>
            <div style={{ display: "flex", gap: 12, fontWeight: 500 }}>
              Chart says <span style={{ textDecoration: "line-through" }}>{money(chart)}</span>
            </div>
            <div style={{ display: "flex", fontWeight: 800 }}>
              {none ? "Nobody is buying" : gap < 0.5 ? "Nothing lost" : `${money(gap)} lost (${pctLabel(lostPct)})`}
            </div>
          </div>
        </div>

        {/* single token: the facts behind the number */}
        {single && (
          <div style={{ display: "flex", flexDirection: "column", marginTop: 44 }}>
            {Number.isFinite(liq) && liq > 0 && (
              <div style={{ display: "flex", justifyContent: "space-between", padding: "20px 0 16px", borderTop: "2px solid #2A3237", fontSize: 34 }}>
                <div style={{ display: "flex", color: "#A3ACB1", fontWeight: 500 }}>All {single} liquidity</div>
                <div style={{ display: "flex", fontWeight: 800 }}>{money(liq)}</div>
              </div>
            )}
            {Number.isFinite(extra) && extra > 1 && (
              <div style={{ display: "flex", justifyContent: "space-between", padding: "20px 0 16px", borderTop: "2px solid #2A3237", fontSize: 34 }}>
                <div style={{ display: "flex", color: "#A3ACB1", fontWeight: 500 }}>Selling in 4 parts keeps</div>
                <div style={{ display: "flex", fontWeight: 800, color: "#45D483" }}>{money(extra)} more</div>
              </div>
            )}
          </div>
        )}

        {/* worst exits in this wallet */}
        {!single && tokens.length > 0 && (
          <div style={{ display: "flex", flexDirection: "column", marginTop: 44 }}>
            <div style={{ display: "flex", fontSize: 28, fontWeight: 800, color: "#A3ACB1", marginBottom: 8 }}>
              Worst exits in this wallet
            </div>
            {tokens.map((t, i) => {
              const s = CHIP[t.none ? "bad" : sevOf(t.pct)];
              return (
                <div
                  key={i}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "20px 0 16px",
                    borderTop: "2px solid #2A3237",
                  }}
                >
                  <div style={{ display: "flex", fontSize: 40, fontWeight: 800 }}>{t.symbol}</div>
                  <div
                    style={{
                      display: "flex",
                      padding: "8px 18px 4px",
                      borderRadius: 10,
                      background: s.bg,
                      color: s.fg,
                      fontSize: 32,
                      fontWeight: 800,
                    }}
                  >
                    {t.none ? "Can't sell" : t.pct < 0.05 ? "0%" : `−${pctLabel(t.pct)}`}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* call to action */}
        <div style={{ display: "flex", flexDirection: "column", marginTop: "auto" }}>
          <div style={{ display: "flex", fontSize: 44, fontWeight: 800, letterSpacing: -1, lineHeight: 1.15 }}>
            Charts lie. Check what your bag really sells for.
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 26 }}>
            <div
              style={{
                display: "flex",
                padding: "16px 26px 12px",
                borderRadius: 16,
                background: "#F4F5F2",
                color: "#14181B",
                fontSize: 32,
                fontWeight: 800,
              }}
            >
              exit-sol.vercel.app
            </div>
            <div style={{ display: "flex", fontSize: 22, fontWeight: 500, color: "#707A80" }}>Data by Coingecko API</div>
          </div>
        </div>
      </div>
    ),
    {
      width: 1080,
      height: 1350,
      fonts: [
        { name: "Overpass", data: bold, weight: 800, style: "normal" },
        { name: "Overpass", data: medium, weight: 500, style: "normal" },
      ],
      headers: { "cache-control": "public, max-age=3600, immutable" },
    },
  );
}
