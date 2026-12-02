import { buildSwap, quote } from "@/lib/jupiter";
import { getLamports, getMintBalance } from "@/lib/solana";
import { activeFeeBps, feeAccount } from "@/lib/fee";
import { FEE_BPS, MIN_SOL_FOR_FEES_LAMPORTS, SOL_RESERVE_LAMPORTS, USDC, WSOL } from "@/lib/constants";
import { isSolanaAddress } from "@/lib/types";
import { MOCK, sleep } from "@/lib/mock";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const fail = (status: number, error: string) => Response.json({ error }, { status, headers: { "cache-control": "no-store" } });

/**
 * Build a sell of `raw` units of `mint` into USDC for `user`.
 * Every check runs before the wallet ever opens, so the user only sees transactions that should land.
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const { mint, raw, user } = (body ?? {}) as { mint?: unknown; raw?: unknown; user?: unknown };

  // Strings only: amounts are u64 integers and must never pass through a JS number.
  if (
    typeof mint !== "string" ||
    typeof user !== "string" ||
    typeof raw !== "string" ||
    raw.length > 30 ||
    !/^\d+$/.test(raw) ||
    !isSolanaAddress(mint) ||
    !isSolanaAddress(user)
  ) {
    return fail(400, "Something was off with that request. Refresh the page and try again.");
  }
  if (mint === USDC) return fail(400, "This is already USDC, so there's nothing to sell it into.");

  const wanted = BigInt(raw);
  if (wanted <= BigInt(0)) return fail(400, "That amount is zero.");

  if (MOCK) {
    await sleep(500);
    return Response.json({ tx: btoa("mock-transaction"), out: 0, feeUsd: 0, feeBps: activeFeeBps(), clamped: false, lastValidBlockHeight: 1 });
  }

  // 1. What does the wallet hold right now? Balances can change after the page loaded.
  let held: bigint;
  let lamports: number;
  try {
    [held, lamports] = await Promise.all([getMintBalance(user, mint), getLamports(user)]);
  } catch {
    return fail(503, "Couldn't read your wallet from Solana just now. Try again in a few seconds.");
  }

  let amount = wanted > held ? held : wanted;

  // 2. Never sell the SOL needed to pay for the transaction itself.
  if (mint === WSOL) {
    const sellable = held - SOL_RESERVE_LAMPORTS;
    if (sellable <= BigInt(0)) return fail(400, "Exit keeps 0.01 SOL in your wallet for network fees, and that's all the SOL here.");
    if (amount > sellable) amount = sellable;
  } else if (lamports < MIN_SOL_FOR_FEES_LAMPORTS) {
    return fail(400, "You need a little SOL (about 0.003) in this wallet to pay Solana's network fee.");
  }

  if (amount <= BigInt(0)) return fail(409, "This wallet doesn't hold this token anymore. Hit Refresh to update.");

  // 3. Fresh quote with Exit's fee, only if the fee account really exists.
  const feeAcct = await feeAccount();
  const feeBps = feeAcct ? FEE_BPS : 0;
  const q = await quote(mint, amount.toString(), feeBps);
  if (!q) return fail(404, "There's no route to sell this right now. Nobody is buying on the other side.");

  // 4. Build it and refuse anything Jupiter's own simulation says would fail.
  const built = await buildSwap(q.resp, user, feeAcct);
  if (!built) return fail(502, "Jupiter couldn't build this sell just now. Try again in a few seconds.");
  if (built.simulationError) {
    return fail(
      422,
      "This sell would fail if you sent it right now, so Exit stopped it. Nothing was sent. Try a smaller amount or try again shortly.",
    );
  }

  return Response.json(
    {
      tx: built.tx,
      out: q.out,
      feeUsd: q.feeUsd,
      feeBps,
      clamped: amount < wanted,
      lastValidBlockHeight: built.lastValidBlockHeight,
    },
    { headers: { "cache-control": "no-store" } },
  );
}
