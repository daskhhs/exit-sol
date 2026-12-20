const BASE = process.env.COINGECKO_API_BASE || "https://pro-api.coingecko.com/api/v3";
const NET = "/onchain/networks/solana";
const BATCH = 30;
const TTL = 15_000;

export type TokenData = {
  mint: string;
  symbol: string;
  name: string;
  image: string | null;
  decimals: number | null;
  price: number;
  liquidity: number | null;
  volume24h: number | null;
};

const num = (v: unknown) => {
  const n = typeof v === "string" || typeof v === "number" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
};

const img = (u: unknown): string | null =>
  typeof u === "string" && u && !u.includes("missing") ? u : null;

export async function cg(path: string): Promise<any> {
  const key = process.env.COINGECKO_API_KEY;
  if (!key) throw new Error("COINGECKO_API_KEY is not set");
  const res = await fetch(BASE + path, {
    headers: { "x-cg-pro-api-key": key, accept: "application/json" },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Coingecko ${res.status}`);
  return res.json();
}

/* ── token prices + liquidity, batched ───────────────────────── */

const tokenCache = new Map<string, { t: number; v: TokenData | null }>();

async function fetchBatch(mints: string[]): Promise<TokenData[]> {
  const json = await cg(`${NET}/tokens/multi/${mints.join(",")}`);
  const list: any[] = Array.isArray(json?.data) ? json.data : [];
  return list
    .map((d) => {
      const a = d?.attributes ?? {};
      const price = num(a.price_usd);
      if (!a.address || price === null) return null;
      return {
        mint: a.address as string,
        symbol: (a.symbol as string) || "?",
        name: (a.name as string) || "Unknown",
        image: img(a.image_url),
        decimals: num(a.decimals),
        price,
        liquidity: num(a.total_reserve_in_usd),
        volume24h: num(a.volume_usd?.h24),
      } satisfies TokenData;
    })
    .filter((x): x is TokenData => x !== null);
}

export async function getTokens(mints: string[]): Promise<Map<string, TokenData>> {
  const out = new Map<string, TokenData>();
  const now = Date.now();
  const need: string[] = [];
  for (const m of mints) {
    const hit = tokenCache.get(m);
    if (hit && now - hit.t < TTL) {
      if (hit.v) out.set(m, hit.v);
    } else need.push(m);
  }
  const batches: string[][] = [];
  for (let i = 0; i < need.length; i += BATCH) batches.push(need.slice(i, i + BATCH));
  const results = await Promise.all(batches.map(fetchBatch));
  const found = new Map(results.flat().map((t) => [t.mint, t]));
  for (const m of need) {
    const v = found.get(m) ?? null;
    tokenCache.set(m, { t: now, v });
    if (v) out.set(m, v);
  }
  return out;
}

/* ── trending pools (landing board) ──────────────────────────── */

export type Trending = {
  mint: string;
  symbol: string;
  image: string | null;
  decimals: number;
  price: number;
  liquidity: number | null;
  change24h: number | null;
};

const SKIP = new Set([
  "So11111111111111111111111111111111111111112",
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
]);

/** Base tokens of a page of pools, deduped, with stables and SOL skipped. */
function poolTokens(json: any): Trending[] {
  const included: any[] = Array.isArray(json?.included) ? json.included : [];
  const tokens = new Map(included.filter((i) => i.type === "token").map((i) => [i.id, i.attributes]));
  const seen = new Set<string>();
  const out: Trending[] = [];
  for (const p of Array.isArray(json?.data) ? json.data : []) {
    const t = tokens.get(p?.relationships?.base_token?.data?.id);
    const a = p?.attributes ?? {};
    const price = num(a.base_token_price_usd);
    const decimals = num(t?.decimals);
    if (!t?.address || SKIP.has(t.address) || seen.has(t.address) || !price || decimals === null) continue;
    seen.add(t.address);
    out.push({
      mint: t.address,
      symbol: t.symbol || "?",
      image: img(t.image_url),
      decimals,
      price,
      liquidity: num(a.reserve_in_usd),
      change24h: num(a.price_change_percentage?.h24),
    });
  }
  return out;
}

/** Today's trending Solana pools. */
export async function getTrending(): Promise<Trending[]> {
  return poolTokens(await cg(`${NET}/trending_pools?include=base_token&page=1`));
}

/** Pools below this are ignored for the general market: bots can spam trades through near-empty pools. */
const MIN_MARKET_LIQUIDITY = 100_000;

/** The general market: Solana's biggest pools by 24h volume, skipping near-empty ones. */
export async function getMostTraded(): Promise<Trending[]> {
  let json: any;
  try {
    json = await cg(`${NET}/pools?include=base_token&page=1&sort=h24_volume_usd_desc`);
  } catch {
    json = await cg(`${NET}/pools?include=base_token&page=1`);
  }
  return poolTokens(json).filter((t) => (t.liquidity ?? 0) >= MIN_MARKET_LIQUIDITY);
}

/* ── where a token trades + how big sells usually are ───────── */

export type PoolInfo = {
  address: string;
  name: string;
  dex: string;
  liquidity: number | null;
  volume24h: number | null;
};

export async function getTokenPools(mint: string): Promise<PoolInfo[]> {
  const json = await cg(`${NET}/tokens/${mint}/pools?include=dex&page=1`);
  const included: any[] = Array.isArray(json?.included) ? json.included : [];
  const dexes = new Map(included.filter((i) => i.type === "dex").map((i) => [i.id, i.attributes?.name]));
  return (Array.isArray(json?.data) ? json.data : [])
    .map((p: any) => {
      const a = p?.attributes ?? {};
      const dexId = p?.relationships?.dex?.data?.id as string | undefined;
      return {
        address: a.address,
        name: a.name || "Pool",
        dex: (dexId && dexes.get(dexId)) || dexId || "DEX",
        liquidity: num(a.reserve_in_usd),
        volume24h: num(a.volume_usd?.h24),
      } as PoolInfo;
    })
    .filter((p: PoolInfo) => p.address)
    .sort((a: PoolInfo, b: PoolInfo) => (b.liquidity ?? 0) - (a.liquidity ?? 0))
    .slice(0, 3);
}

export type SellStats = { biggest: number; median: number; count: number } | null;

export async function getSellStats(pool: string): Promise<SellStats> {
  const json = await cg(`${NET}/pools/${pool}/trades`);
  const sells = (Array.isArray(json?.data) ? json.data : [])
    .map((t: any) => t?.attributes)
    .filter((a: any) => a?.kind === "sell")
    .map((a: any) => num(a.volume_in_usd))
    .filter((v: number | null): v is number => v !== null && v > 0)
    .sort((a: number, b: number) => a - b);
  if (!sells.length) return null;
  return { biggest: sells[sells.length - 1], median: sells[Math.floor(sells.length / 2)], count: sells.length };
}

/* ── tokenized stocks (xStocks) ──────────────────────────────── */

// Most-held xStocks on Solana. Addresses are discovered through Coingecko
// pool search and only accepted when the token is named as an official xStock.
export const STOCK_TICKERS = ["TSLAx", "NVDAx", "SPYx", "AAPLx", "QQQx", "GOOGLx", "MSTRx", "HOODx", "METAx", "AMZNx"];

import { isStockName } from "./types";
const STOCK_TTL = 6 * 60 * 60 * 1000;
let stockMints: { t: number; mints: string[] } | null = null;

async function findStockMint(ticker: string): Promise<string | null> {
  const json = await cg(`/onchain/search/pools?query=${encodeURIComponent(ticker)}&network=solana&include=base_token,quote_token&page=1`);
  const included: any[] = Array.isArray(json?.included) ? json.included : [];
  const match = included.find(
    (i) =>
      i.type === "token" &&
      String(i.attributes?.symbol ?? "").toLowerCase() === ticker.toLowerCase() &&
      isStockName(String(i.attributes?.name ?? "")),
  );
  return match?.attributes?.address ?? null;
}

export async function getStockMints(): Promise<string[]> {
  if (stockMints && Date.now() - stockMints.t < STOCK_TTL && stockMints.mints.length) return stockMints.mints;
  const found = await Promise.all(STOCK_TICKERS.map((t) => findStockMint(t).catch(() => null)));
  const mints = found.filter((m): m is string => !!m);
  stockMints = { t: Date.now(), mints };
  return mints;
}

export async function getStocks(): Promise<Trending[]> {
  const mints = await getStockMints();
  const data = await getTokens(mints);
  return mints
    .map((m) => data.get(m))
    .filter((d): d is TokenData => !!d && d.decimals !== null)
    .map((d) => ({
      mint: d.mint,
      symbol: d.symbol,
      image: d.image,
      decimals: d.decimals!,
      price: d.price,
      liquidity: d.liquidity,
      change24h: null,
    }));
}
