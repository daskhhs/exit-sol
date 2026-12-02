const BASE = process.env.COINGECKO_API_BASE || "https://pro-api.coingecko.com/api/v3";
const BATCH = 30;
const TTL = 15_000;

export type TokenData = {
  mint: string;
  symbol: string;
  name: string;
  image: string | null;
  price: number;
  liquidity: number | null;
  volume24h: number | null;
};

// Per-instance cache so repeat lookups of popular tokens are instant.
const cache = new Map<string, { t: number; v: TokenData | null }>();

const num = (v: unknown) => {
  const n = typeof v === "string" || typeof v === "number" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
};

async function fetchBatch(mints: string[]): Promise<TokenData[]> {
  const key = process.env.COINGECKO_API_KEY;
  if (!key) throw new Error("COINGECKO_API_KEY is not set");
  const url = `${BASE}/onchain/networks/solana/tokens/multi/${mints.join(",")}`;
  const res = await fetch(url, {
    headers: { "x-cg-pro-api-key": key, accept: "application/json" },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Coingecko ${res.status}`);
  const json = await res.json();
  const list: any[] = Array.isArray(json?.data) ? json.data : [];
  return list
    .map((d) => {
      const a = d?.attributes ?? {};
      const price = num(a.price_usd);
      if (!a.address || price === null) return null;
      const img: string | null = a.image_url && !String(a.image_url).includes("missing") ? a.image_url : null;
      return {
        mint: a.address as string,
        symbol: (a.symbol as string) || "?",
        name: (a.name as string) || "Unknown",
        image: img,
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
    const hit = cache.get(m);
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
    cache.set(m, { t: now, v });
    if (v) out.set(m, v);
  }
  return out;
}
