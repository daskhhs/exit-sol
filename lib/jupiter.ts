const JUP = process.env.JUPITER_API_URL || "https://lite-api.jup.ag/swap/v1";

import { USDC } from "./constants";
export { USDC };
const SLIPPAGE_BPS = 100;

const headers = (): Record<string, string> => {
  const h: Record<string, string> = { accept: "application/json" };
  if (process.env.JUPITER_API_KEY) h["x-api-key"] = process.env.JUPITER_API_KEY;
  return h;
};

export type Quote = { out: number; feeUsd: number; resp: any };

/** Real executable sell quote into USDC. `out` is what the user receives, after any platform fee. */
export async function quote(mint: string, rawAmount: string, feeBps = 0): Promise<Quote | null> {
  if (!/^\d+$/.test(rawAmount) || /^0+$/.test(rawAmount) || mint === USDC) return null;
  const url =
    `${JUP}/quote?inputMint=${mint}&outputMint=${USDC}` +
    `&amount=${rawAmount}&slippageBps=${SLIPPAGE_BPS}&restrictIntermediateTokens=true` +
    (feeBps > 0 ? `&platformFeeBps=${feeBps}` : "");
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 6000);
  try {
    const res = await fetch(url, { headers: headers(), cache: "no-store", signal: ctrl.signal });
    if (!res.ok) return null;
    const json = await res.json();
    const out = Number(json?.outAmount);
    if (!Number.isFinite(out) || out <= 0) return null;
    const fee = Number(json?.platformFee?.amount ?? 0);
    return { out: out / 1e6, feeUsd: Number.isFinite(fee) ? fee / 1e6 : 0, resp: json };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function quoteToUsdc(mint: string, rawAmount: string): Promise<number | null> {
  return (await quote(mint, rawAmount))?.out ?? null;
}

export type Built = { tx: string; lastValidBlockHeight: number | null; simulationError: string | null };

/** Unsigned swap transaction (base64) for the user's wallet to sign. */
export async function buildSwap(quoteResponse: any, userPublicKey: string, feeAccount: string | null): Promise<Built | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10_000);
  try {
    const res = await fetch(`${JUP}/swap`, {
      method: "POST",
      headers: { ...headers(), "content-type": "application/json" },
      body: JSON.stringify({
        quoteResponse,
        userPublicKey,
        wrapAndUnwrapSol: true,
        dynamicComputeUnitLimit: true,
        ...(feeAccount ? { feeAccount } : {}),
        prioritizationFeeLamports: {
          priorityLevelWithMaxLamports: { maxLamports: 1_000_000, priorityLevel: "high" },
        },
      }),
      cache: "no-store",
      signal: ctrl.signal,
    });
    if (!res.ok) return null;
    const json = await res.json();
    if (typeof json?.swapTransaction !== "string") return null;
    const sim = json.simulationError;
    return {
      tx: json.swapTransaction,
      lastValidBlockHeight: Number.isFinite(json.lastValidBlockHeight) ? json.lastValidBlockHeight : null,
      simulationError: sim ? (typeof sim === "string" ? sim : sim.error || sim.errorCode || "simulation failed") : null,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Fallback when no route comes back: constant-product estimate against pool reserves. */
export function estimateExit(chartValue: number, liquidity: number): number {
  const side = liquidity / 2;
  if (side <= 0) return 0;
  return ((side * chartValue) / (side + chartValue)) * 0.997;
}
