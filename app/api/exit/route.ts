import { getHoldings, getSlot, resolveSol } from "@/lib/solana";
import { getTokens } from "@/lib/coingecko";
import { quoteToUsdc, estimateExit, USDC } from "@/lib/jupiter";
import { MOCK, MOCK_EMPTY_WALLET, MOCK_ERR_WALLET, MOCK_WALLET, mockRows, mockExit, sleep } from "@/lib/mock";
import { isSolName, isSolanaAddress, type ExitResult, type Row, type StreamEvent } from "@/lib/types";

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
  const input = new URL(req.url).searchParams.get("wallet")?.trim() ?? "";
  let wallet = input;
  if (isSolName(input) && !MOCK) {
    const resolved = await resolveSol(input);
    if (!resolved) return Response.json({ error: `Couldn't find ${input}.` }, { status: 404 });
    wallet = resolved;
  }
  if (isSolName(input) && MOCK) wallet = MOCK_WALLET;
  if (!isSolanaAddress(wallet)) {
    return Response.json({ error: "That isn't a Solana address or .sol name." }, { status: 400 });
  }

  const t0 = performance.now();
  const enc = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (e: StreamEvent) => controller.enqueue(enc.encode(JSON.stringify(e) + "\n"));
      if (MOCK && wallet === MOCK_ERR_WALLET) {
        await sleep(400);
        send({ type: "error", message: "Solana RPC is rate limiting us. Give it a second." });
        controller.close();
        return;
      }
      if (MOCK && wallet === MOCK_EMPTY_WALLET) {
        await sleep(300);
        send({ type: "tokens", wallet, slot: 312_480_117, rows: [], skipped: 0, ms: 300 });
        send({ type: "done", ms: 300 });
        controller.close();
        return;
      }
      if (MOCK) {
        await sleep(280);
        send({ type: "tokens", wallet, slot: 312_480_117, rows: mockRows, skipped: 3, ms: 280 });
        for (const r of mockRows) {
          await sleep(120 + Math.random() * 160);
          send({ type: "exit", result: mockExit(r) });
        }
        send({ type: "done", ms: Math.round(performance.now() - t0) });
        controller.close();
        return;
      }
      try {
        const [holdings, slot] = await Promise.all([
          getHoldings(wallet).catch(() => {
            throw new Error("Couldn't reach Solana to read this wallet. Try again in a few seconds.");
          }),
          getSlot().catch(() => null),
        ]);
        const data = await getTokens(holdings.map((h) => h.mint)).catch(() => {
          throw new Error("Couldn't reach Coingecko for prices right now. Try again in a few seconds.");
        });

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
          wallet,
          slot,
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
