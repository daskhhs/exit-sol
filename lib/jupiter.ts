const JUP = process.env.JUPITER_API_URL || "https://lite-api.jup.ag/swap/v1";

export const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

/** Real executable sell quote: how many USDC you'd get for the whole bag, right now. */
export async function quoteToUsdc(mint: string, rawAmount: string): Promise<number | null> {
  const url =
    `${JUP}/quote?inputMint=${mint}&outputMint=${USDC}` +
    `&amount=${rawAmount}&slippageBps=50&restrictIntermediateTokens=true`;
  const headers: Record<string, string> = { accept: "application/json" };
  if (process.env.JUPITER_API_KEY) headers["x-api-key"] = process.env.JUPITER_API_KEY;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 6000);
  try {
    const res = await fetch(url, { headers, cache: "no-store", signal: ctrl.signal });
    if (!res.ok) return null;
    const json = await res.json();
    if (!json?.outAmount) return null;
    return Number(json.outAmount) / 1e6;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fallback when no quote comes back: constant-product estimate against the
 * token's total pool reserves (half of the reserve sits on each side).
 */
export function estimateExit(chartValue: number, liquidity: number): number {
  const side = liquidity / 2;
  if (side <= 0) return 0;
  return ((side * chartValue) / (side + chartValue)) * 0.997;
}
