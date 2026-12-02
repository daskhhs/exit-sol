import { getTrending } from "@/lib/coingecko";
import { quoteToUsdc } from "@/lib/jupiter";
import { MOCK, mockBoard } from "@/lib/mock";
import type { BoardRow } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 20;

const SIZE_USD = 1000;
const TTL = 45_000;
let cached: { t: number; rows: BoardRow[] } | null = null;
let inflight: Promise<BoardRow[]> | null = null;

/** Raw token amount worth `usd` at `price`, as an integer string. */
function rawFor(usd: number, price: number, decimals: number): string {
  const tokens = usd / price;
  const [i, f = ""] = tokens.toFixed(Math.min(decimals, 12)).split(".");
  return (BigInt(i + f.padEnd(decimals, "0").slice(0, decimals)) || BigInt(0)).toString();
}

async function build(): Promise<BoardRow[]> {
  const trending = (await getTrending()).slice(0, 10);
  const rows = await Promise.all(
    trending.map(async (t) => {
      const out = await quoteToUsdc(t.mint, rawFor(SIZE_USD, t.price, t.decimals));
      if (out === null) return null;
      return {
        mint: t.mint,
        symbol: t.symbol,
        image: t.image,
        liquidity: t.liquidity,
        change24h: t.change24h,
        out,
        loss: Math.max(0, 1 - out / SIZE_USD),
      } satisfies BoardRow;
    }),
  );
  return rows
    .filter((r): r is BoardRow => r !== null)
    .sort((a, b) => b.loss - a.loss)
    .slice(0, 6);
}

export async function GET() {
  if (MOCK) return Response.json({ size: SIZE_USD, at: Date.now(), rows: mockBoard });
  try {
    if (!cached || Date.now() - cached.t > TTL) {
      inflight ??= build().finally(() => (inflight = null));
      const rows = await inflight;
      cached = { t: Date.now(), rows };
    }
    return Response.json(
      { size: SIZE_USD, at: cached.t, rows: cached.rows },
      { headers: { "cache-control": "public, s-maxage=30, stale-while-revalidate=60" } },
    );
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : "failed" }, { status: 502 });
  }
}
