import { getMostTraded, getStocks, getTrending, type Trending } from "@/lib/coingecko";
import { quoteToUsdc } from "@/lib/jupiter";
import { MOCK, mockBoard, mockMarketBoard, mockStocksBoard } from "@/lib/mock";
import type { BoardRow } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 20;

const SIZE_USD = 1000;
const TTL = 25_000; // under the 30s client poll, so every refresh brings new prices
type Kind = "trending" | "market" | "stocks";
const KINDS: Kind[] = ["trending", "market", "stocks"];
const cached: Partial<Record<Kind, { t: number; rows: BoardRow[] }>> = {};
const inflight: Partial<Record<Kind, Promise<BoardRow[]>>> = {};

/** Raw token amount worth `usd` at `price`, as an integer string. */
function rawFor(usd: number, price: number, decimals: number): string {
  const tokens = usd / price;
  const [i, f = ""] = tokens.toFixed(Math.min(decimals, 12)).split(".");
  return (BigInt(i + f.padEnd(decimals, "0").slice(0, decimals)) || BigInt(0)).toString();
}

async function build(kind: Kind): Promise<BoardRow[]> {
  const trending: Trending[] =
    kind === "stocks" ? await getStocks() : (await (kind === "market" ? getMostTraded() : getTrending())).slice(0, 10);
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

export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const asked = params.get("kind") as Kind;
  const kind: Kind = KINDS.includes(asked) ? asked : "trending";
  if (MOCK) {
    const rows = kind === "stocks" ? mockStocksBoard : kind === "market" ? mockMarketBoard : mockBoard;
    return Response.json({ size: SIZE_USD, at: Date.now(), rows });
  }
  try {
    const c = cached[kind];
    const age = c ? Date.now() - c.t : Infinity;
    if (age > TTL) {
      inflight[kind] ??= build(kind).finally(() => delete inflight[kind]);
      const rows = await inflight[kind]!;
      cached[kind] = { t: Date.now(), rows };
    }
    const out = cached[kind]!;
    return Response.json(
      { kind, size: SIZE_USD, at: out.t, rows: out.rows },
      { headers: { "cache-control": "public, s-maxage=20, stale-while-revalidate=20" } },
    );
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : "failed" }, { status: 502 });
  }
}
