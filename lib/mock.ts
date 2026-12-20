/**
 * Offline fixtures for UI work and screenshots. Only active when EXIT_MOCK=1.
 * Never set this in production.
 */
import type { BoardRow, Detail, ExitResult, Row } from "./types";

export const MOCK = process.env.EXIT_MOCK === "1";

// Real-format addresses (random keys) so mock data passes the same validation as live data.
export const MOCK_WALLET = "F1zr4vLMxdd33VAUMgQbVxWibFm1hf7TXk4tqbCHhXi5";
export const MOCK_ERR_WALLET = "FW7Q82SqhCjCDKpXJEvqXhFBjhNkpj4rWS95vjKtgpbp";
export const MOCK_EMPTY_WALLET = "4Ad8GVfrEXkwKcL7QpFy61sASB6S5Hu97c5L1CFCpEQS";
const MINTS: Record<string, string> = {"WARREN": "12MssDNJMj3GEmJ3HvkM9rZ7NSczzbseta7dDBiTjmfV", "USDC": "HzMJhRqagPgYa1UqhRJaCX6N6NhCkzrMzhy7eTdHVLh9", "BONKERS": "BGYUyB8sDntk61EByUHbodb4XC7EQCFKwVEaxPoB5ysC", "JUP": "7kD4xZ4qvAafSLMFxp7ePAr8NrcmsMsWiDmga3EE1BUd", "MOODENG": "AjKzPNe9owhsxscHxgrGhwkb8njaMvLxwCPL41MJdt4N", "SOL": "DkkBWGNq3aNVr88r4BTQgd3y9hB9D5imrmw9pRxeAbe1", "TSLAx": "9UaAkqPXqfLeh5EK3FjFvAnQ4FpSCa72Nak7Y3XnDCJZ"};

const icon = (letter: string, bg: string) =>
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 36 36'><circle cx='18' cy='18' r='18' fill='${bg}'/><text x='18' y='23.5' font-family='Arial' font-weight='700' font-size='15' text-anchor='middle' fill='white'>${letter}</text></svg>`,
  );

const mk = (
  symbol: string,
  name: string,
  bg: string,
  amount: number,
  price: number,
  liquidity: number,
): Row => ({
  mint: symbol === "USDC" ? "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v" : symbol === "SOL" ? "So11111111111111111111111111111111111111112" : MINTS[symbol],
  symbol,
  name,
  image: icon(symbol[0], bg),
  amount,
  rawAmount: String(Math.round(amount * 1e6)),
  decimals: 6,
  price,
  chartValue: amount * price,
  liquidity,
  volume24h: liquidity * 0.8,
});

export const mockRows: Row[] = [
  mk("WARREN", "Warren Buffett", "#c9a227", 419_900, 0.0857, 81_300),
  mk("USDC", "USD Coin", "#2775ca", 18_138, 1, 314_300_000),
  mk("BONKERS", "Bonkers", "#e85d2a", 2_400_000, 0.0021, 9_800),
  mk("JUP", "Jupiter", "#1ec28b", 1_250, 0.81, 42_000_000),
  mk("MOODENG", "Moo Deng", "#8a63d2", 3_100, 0.62, 610_000),
  mk("SOL", "Solana", "#14141a", 0.0106, 72.3, 16_100_000_000),
  mk("TSLAx", "Tesla xStock", "#cc0000", 12.4, 378.4, 1_100_000),
];

const lossBy: Record<string, number | null> = {
  WARREN: 0.163,
  USDC: 0,
  BONKERS: null,
  JUP: 0.002,
  MOODENG: 0.031,
  SOL: 0.0004,
  TSLAx: 0.011,
};

export const mockExit = (r: Row): ExitResult => {
  const l = lossBy[r.symbol];
  if (l === null) return { mint: r.mint, exitValue: 0, method: "none" };
  if (r.symbol === "MOODENG") return { mint: r.mint, exitValue: r.chartValue * (1 - l), method: "estimate" };
  return { mint: r.mint, exitValue: r.chartValue * (1 - (l ?? 0)), method: "quote" };
};

export const mockBoard: BoardRow[] = [
  { mint: "a", symbol: "GIGACHAD", image: icon("G", "#444c4c"), liquidity: 38_000, change24h: 140, out: 742, loss: 0.258 },
  { mint: "b", symbol: "PNUT2", image: icon("P", "#b0743c"), liquidity: 61_000, change24h: 82, out: 861, loss: 0.139 },
  { mint: "c", symbol: "CATWIFHAT", image: icon("C", "#d14d72"), liquidity: 120_000, change24h: 33, out: 931, loss: 0.069 },
  { mint: "d", symbol: "FWOG", image: icon("F", "#3a8f5c"), liquidity: 410_000, change24h: -12, out: 976, loss: 0.024 },
  { mint: "e", symbol: "POPCAT", image: icon("P", "#e0b23a"), liquidity: 2_900_000, change24h: 4, out: 994, loss: 0.006 },
  { mint: "f", symbol: "JUP", image: icon("J", "#1ec28b"), liquidity: 42_000_000, change24h: 1, out: 998, loss: 0.002 },
];

export const mockMarketBoard: BoardRow[] = [
  { mint: "m1", symbol: "FARTCOIN", image: icon("F", "#8a5a2b"), liquidity: 9_800_000, change24h: 6, out: 979, loss: 0.021 },
  { mint: "m2", symbol: "PENGU", image: icon("P", "#3d7fd1"), liquidity: 6_400_000, change24h: -3, out: 986, loss: 0.014 },
  { mint: "m3", symbol: "WIF", image: icon("W", "#9b6a3c"), liquidity: 12_000_000, change24h: 2, out: 991, loss: 0.009 },
  { mint: "m4", symbol: "BONK", image: icon("B", "#d98a1c"), liquidity: 18_000_000, change24h: 1, out: 994, loss: 0.006 },
  { mint: "m5", symbol: "JUP", image: icon("J", "#1ec28b"), liquidity: 42_000_000, change24h: 0, out: 997, loss: 0.003 },
  { mint: "m6", symbol: "JTO", image: icon("J", "#3a8f5c"), liquidity: 15_000_000, change24h: -1, out: 998, loss: 0.002 },
];

export const mockStocksBoard: BoardRow[] = [
  { mint: "s1", symbol: "MSTRx", image: icon("M", "#f7931a"), liquidity: 210_000, change24h: null, out: 954, loss: 0.046 },
  { mint: "s2", symbol: "HOODx", image: icon("H", "#00c805"), liquidity: 340_000, change24h: null, out: 968, loss: 0.032 },
  { mint: "s3", symbol: "AAPLx", image: icon("A", "#555"), liquidity: 820_000, change24h: null, out: 984, loss: 0.016 },
  { mint: "s4", symbol: "NVDAx", image: icon("N", "#76b900"), liquidity: 1_400_000, change24h: null, out: 991, loss: 0.009 },
  { mint: "s5", symbol: "TSLAx", image: icon("T", "#cc0000"), liquidity: 1_100_000, change24h: null, out: 993, loss: 0.007 },
  { mint: "s6", symbol: "SPYx", image: icon("S", "#1f4e9c"), liquidity: 1_900_000, change24h: null, out: 997, loss: 0.003 },
];

export const mockDetail = (value: number): Detail => ({
  smart: {
    fair: value,
    ladder: [
      { pct: 10, amountUsd: value * 0.1, out: value * 0.1 * 0.988, loss: 0.012 },
      { pct: 25, amountUsd: value * 0.25, out: value * 0.25 * 0.962, loss: 0.038 },
      { pct: 50, amountUsd: value * 0.5, out: value * 0.5 * 0.921, loss: 0.079 },
      { pct: 100, amountUsd: value, out: value * 0.837, loss: 0.163 },
    ],
    clean: { pct: 8.4, out: value * 0.084 * 0.99 },
    split: { parts: 4, total: value * 0.962, full: value * 0.837, extra: value * 0.125 },
  },
  pools: [
    { address: "p1", name: "WARREN / SOL", dex: "Raydium", liquidity: 64_200, volume24h: 210_000 },
    { address: "p2", name: "WARREN / USDC", dex: "Meteora", liquidity: 12_900, volume24h: 41_000 },
    { address: "p3", name: "WARREN / SOL", dex: "Orca", liquidity: 4_200, volume24h: 9_000 },
  ],
  sells: { biggest: 2_140, median: 86, count: 214 },
});

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
