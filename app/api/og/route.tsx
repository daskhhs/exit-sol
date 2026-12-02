import { ImageResponse } from "next/og";

export const runtime = "edge";

const money = (n: number) =>
  "$" + Math.round(n).toLocaleString("en-US");

export async function GET(req: Request) {
  const p = new URL(req.url).searchParams;
  const c = Number(p.get("c"));
  const e = Number(p.get("e"));
  const has = Number.isFinite(c) && Number.isFinite(e) && c > 0;
  const g = Number(p.get("g"));
  const gap = has ? (Number.isFinite(g) && g >= 0 ? g : Math.max(0, c - e)) : 0;
  const pct = has ? Math.round((gap / c) * 100) : 0;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: 72,
          background: "radial-gradient(900px 400px at 50% -10%, rgba(34,224,122,0.16), #050606 70%)",
          color: "#f2f4f3",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 12,
              padding: "10px 22px 10px 16px",
              borderRadius: 10,
              background: "#22e07a",
              color: "#021a0c",
              fontSize: 30,
              fontWeight: 800,
              letterSpacing: 6,
              boxShadow: "0 0 60px rgba(34,224,122,0.5)",
            }}
          >
<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#021a0c" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 12h15m-6-7 7 7-7 7" /></svg>
            EXIT
          </div>
          <div style={{ display: "flex", fontSize: 26, color: "#7d8584" }}>exit-sol.vercel.app</div>
        </div>

        {has ? (
          <div style={{ display: "flex", alignItems: "flex-end", gap: 56 }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <div style={{ display: "flex", fontSize: 26, color: "#7d8584" }}>Chart says</div>
              <div style={{ display: "flex", fontSize: 60, color: "#7d8584", textDecoration: "line-through", lineHeight: 1.1 }}>
                {money(c)}
              </div>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <div style={{ display: "flex", fontSize: 26, color: "#7d8584" }}>Selling now gets</div>
              <div style={{ display: "flex", fontSize: 112, fontWeight: 700, letterSpacing: -4, lineHeight: 1 }}>
                {money(e)}
              </div>
            </div>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", fontSize: 92, fontWeight: 700, letterSpacing: -3 }}>
            <div style={{ display: "flex" }}>Charts lie.</div>
            <div style={{ display: "flex", color: "#22e07a" }}>Exits don&apos;t.</div>
          </div>
        )}

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          {has ? (
            <div
              style={{
                display: "flex",
                padding: "14px 24px",
                borderRadius: 14,
                background: pct >= 10 ? "rgba(255,77,77,0.14)" : "rgba(34,224,122,0.12)",
                color: pct >= 10 ? "#ff4d4d" : "#22e07a",
                fontSize: 40,
                fontWeight: 700,
              }}
            >
              −{money(gap)} lost to slippage · −{pct}%
            </div>
          ) : (
            <div style={{ display: "flex", fontSize: 34, color: "#7d8584" }}>
              What your Solana bag sells for, right now.
            </div>
          )}
          <div style={{ display: "flex", fontSize: 24, color: "#4a5150" }}>Data by Coingecko API</div>
        </div>
      </div>
    ),
    { width: 1200, height: 630 },
  );
}
