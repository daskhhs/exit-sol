import bs58 from "bs58";
import type { PoolInfo, SellStats } from "./coingecko";
import type { Smart } from "./smart";

export type Row = {
  mint: string;
  symbol: string;
  name: string;
  image: string | null;
  amount: number;
  rawAmount: string;
  decimals: number;
  price: number;
  chartValue: number;
  liquidity: number | null;
  volume24h: number | null;
};

export type ExitMethod = "quote" | "estimate" | "none";

export type ExitResult = {
  mint: string;
  exitValue: number;
  method: ExitMethod;
};

export type StreamEvent =
  | { type: "tokens"; wallet: string; slot: number | null; rows: Row[]; skipped: number; ms: number }
  | { type: "exit"; result: ExitResult }
  | { type: "done"; ms: number }
  | { type: "error"; message: string };

export type Detail = {
  smart: Smart | null;
  pools: PoolInfo[];
  sells: SellStats;
};

export type BoardRow = {
  mint: string;
  symbol: string;
  image: string | null;
  liquidity: number | null;
  change24h: number | null;
  out: number;
  loss: number;
};

/** A real Solana address: base58 that decodes to exactly 32 bytes. */
export const isSolanaAddress = (s: unknown) => {
  if (typeof s !== "string") return false;
  const v = s.trim();
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(v)) return false;
  try {
    return bs58.decode(v).length === 32;
  } catch {
    return false;
  }
};
export const isSolName = (s: unknown) => typeof s === "string" && /^[a-z0-9-_]{1,63}\.sol$/i.test(s.trim());
export const isWalletInput = (s: string) => isSolanaAddress(s) || isSolName(s);

export const isStockName = (name: string) => /xstock/i.test(name);
const STABLES = new Set(["USDC", "USDT", "PYUSD", "USDS", "USDE", "FDUSD", "EURC", "USDG", "USD1"]);
export type Category = "token" | "stock" | "stable";
export const categoryOf = (r: { symbol: string; name: string }): Category =>
  isStockName(r.name) ? "stock" : STABLES.has(r.symbol.toUpperCase()) ? "stable" : "token";
