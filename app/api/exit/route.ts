import { getHoldings } from "@/lib/solana";
import { getTokens } from "@/lib/coingecko";
import { quoteToUsdc, estimateExit, USDC } from "@/lib/jupiter";
import { isSolanaAddress, type ExitResult, type Row, type StreamEvent } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const MAX_ROWS = 40;
const MIN_VALUE = 0.5; // ignore dust under $0.50
const CONCURRENCY = 8;

async function pool<T>(items: T[], n: number, fn: (x: T) => Promise<void>) {
  let i = 0;
  const worker = async () => {
    while (i < items.length) await fn(items[i++]);
  };
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, worker));
}

export async function GET(req: Request) {
  const wallet = new URL(req.url).searchParams.get("wallet")?.trim() ?? "";
  if (!isSolanaAddress(wallet)) {
    return Response.json({ error: "That doesn't look like a Solana address." }, { status: 400 });
  }

  const t0 = performance.now();
  const enc = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (e: StreamEvent) => controller.enqueue(enc.encode(JSON.stringify(e) + "\n"));
      try {
        const holdings = await getHoldings(wallet);
        const data = await getTokens(holdings.map((h) => h.mint));

        const rows: Row[] = holdings
          .map((h) => {
            const d = data.get(h.mint);
            if (!d) return null;
            return {
              mint: h.mint,
              symbol: d.symbol,
              name: d.name,
              image: d.image,
              amount: h.amount,
              rawAmount: h.rawAmount,
              decimals: h.decimals,
              price: d.price,
              chartValue: h.amount * d.price,
              liquidity: d.liquidity,
              volume24h: d.volume24h,
            } satisfies Row;
          })
          .filter((r): r is Row => r !== null && r.chartValue >= MIN_VALUE)
          .sort((a, b) => b.chartValue - a.chartValue)
          .slice(0, MAX_ROWS);

        send({
          type: "tokens",
          rows,
          skipped: holdings.length - rows.length,
          ms: Math.round(performance.now() - t0),
        });

        await pool(rows, CONCURRENCY, async (row) => {
          let result: ExitResult;
          if (row.mint === USDC) {
            result = { mint: row.mint, exitValue: row.chartValue, method: "quote" };
          } else {
            const q = await quoteToUsdc(row.mint, row.rawAmount);
            if (q !== null) result = { mint: row.mint, exitValue: q, method: "quote" };
            else if (row.liquidity)
              result = { mint: row.mint, exitValue: estimateExit(row.chartValue, row.liquidity), method: "estimate" };
            else result = { mint: row.mint, exitValue: 0, method: "none" };
          }
          send({ type: "exit", result });
        });

        send({ type: "done", ms: Math.round(performance.now() - t0) });
      } catch (err) {
        send({ type: "error", message: err instanceof Error ? err.message : "Something broke" });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "content-type": "application/x-ndjson; charset=utf-8",
      "cache-control": "no-store",
      "x-accel-buffering": "no",
    },
  });
}
