const JUP = process.env.JUPITER_API_URL || "https://lite-api.jup.ag/swap/v1";

export const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const SLIPPAGE_BPS = 100;

const headers = (): Record<string, string> => {
  const h: Record<string, string> = { accept: "application/json" };
  if (process.env.JUPITER_API_KEY) h["x-api-key"] = process.env.JUPITER_API_KEY;
  return h;
};

export type Quote = { out: number; resp: any };

/** Real executable sell quote into USDC. */
export async function quote(mint: string, rawAmount: string): Promise<Quote | null> {
  if (!/^\d+$/.test(rawAmount) || rawAmount === "0") return null;
  const url =
    `${JUP}/quote?inputMint=${mint}&outputMint=${USDC}` +
    `&amount=${rawAmount}&slippageBps=${SLIPPAGE_BPS}&restrictIntermediateTokens=true`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 6000);
  try {
    const res = await fetch(url, { headers: headers(), cache: "no-store", signal: ctrl.signal });
    if (!res.ok) return null;
    const json = await res.json();
    if (!json?.outAmount) return null;
    return { out: Number(json.outAmount) / 1e6, resp: json };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function quoteToUsdc(mint: string, rawAmount: string): Promise<number | null> {
  return (await quote(mint, rawAmount))?.out ?? null;
}

/** Unsigned swap transaction (base64) for the user's wallet to sign. */
export async function buildSwap(quoteResponse: any, userPublicKey: string): Promise<string | null> {
  const res = await fetch(`${JUP}/swap`, {
    method: "POST",
    headers: { ...headers(), "content-type": "application/json" },
    body: JSON.stringify({
      quoteResponse,
      userPublicKey,
      dynamicComputeUnitLimit: true,
      prioritizationFeeLamports: {
        priorityLevelWithMaxLamports: { maxLamports: 1_000_000, priorityLevel: "high" },
      },
    }),
    cache: "no-store",
  });
  if (!res.ok) return null;
  const json = await res.json();
  return typeof json?.swapTransaction === "string" ? json.swapTransaction : null;
}

/** Fallback when no route comes back: constant-product estimate against pool reserves. */
export function estimateExit(chartValue: number, liquidity: number): number {
  const side = liquidity / 2;
  if (side <= 0) return 0;
  return ((side * chartValue) / (side + chartValue)) * 0.997;
}
