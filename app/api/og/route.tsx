import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export const runtime = "nodejs";

const money = (n: number) => "$" + Math.round(n).toLocaleString("en-US");

const font = (file: string) => readFile(join(process.cwd(), "app/api/og", file));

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
  const has = Number.isFinite(c) && Number.isFinite(e) && c > 0;
  const g = Number(p.get("g"));
  const gap = has ? (Number.isFinite(g) && g >= 0 ? g : Math.max(0, c - e)) : 0;
  const pctLost = has ? (gap / c) * 100 : 0;
  const pctLabel = pctLost >= 10 ? Math.round(pctLost) + "%" : pctLost.toFixed(1) + "%";

  const [bold, medium] = await Promise.all([font("overpass-800.woff"), font("overpass-500.woff")]);

  // Sign colour follows the same rule as the app.
  const sign = !has
    ? { bg: "#00843D", fg: "#FFFFFF" }
    : pctLost >= 10
      ? { bg: "#C8283A", fg: "#FFFFFF" }
      : pctLost >= 2
        ? { bg: "#F2B705", fg: "#241A00" }
        : { bg: "#00843D", fg: "#FFFFFF" };

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          padding: 56,
          background: "#14181B",
          color: "#F4F5F2",
          fontFamily: "Overpass",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <Mark size={48} />
            <div style={{ display: "flex", fontSize: 40, fontWeight: 800, letterSpacing: -1, paddingTop: 6 }}>Exit</div>
          </div>
          <div style={{ display: "flex", fontSize: 24, fontWeight: 500, color: "#A3ACB1" }}>exit-sol.vercel.app</div>
        </div>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            marginTop: 36,
            flex: 1,
            padding: "36px 44px",
            borderRadius: 28,
            background: sign.bg,
            color: sign.fg,
          }}
        >
          {has ? (
            <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
              <div style={{ display: "flex", fontSize: 30, fontWeight: 800 }}>Selling everything right now gets</div>
              <div style={{ display: "flex", fontSize: 150, fontWeight: 800, letterSpacing: -6, lineHeight: 1, marginTop: 18 }}>
                {money(e)}
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 24, marginTop: "auto", fontSize: 30 }}>
                <div style={{ display: "flex", fontWeight: 500, gap: 12 }}>
                  Chart says <span style={{ textDecoration: "line-through" }}>{money(c)}</span>
                </div>
                <div style={{ display: "flex", fontWeight: 800 }}>
                  {money(gap)} lost to slippage ({pctLabel})
                </div>
              </div>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
              <div style={{ display: "flex", fontSize: 92, fontWeight: 800, letterSpacing: -3, lineHeight: 1.05 }}>
                Charts lie.
              </div>
              <div style={{ display: "flex", fontSize: 92, fontWeight: 800, letterSpacing: -3, lineHeight: 1.05 }}>
                Exits don&apos;t.
              </div>
              <div style={{ display: "flex", marginTop: "auto", fontSize: 32, fontWeight: 500 }}>
                See what your Solana bag really sells for, after slippage.
              </div>
            </div>
          )}
        </div>
        <div style={{ display: "flex", marginTop: 20, fontSize: 20, fontWeight: 500, color: "#707A80" }}>
          Data by Coingecko API. Sell quotes from Jupiter.
        </div>
      </div>
    ),
    {
      width: 1200,
      height: 630,
      fonts: [
        { name: "Overpass", data: bold, weight: 800, style: "normal" },
        { name: "Overpass", data: medium, weight: 500, style: "normal" },
      ],
    },
  );
}
