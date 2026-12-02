import { getSellStats, getTokenPools } from "@/lib/coingecko";
import { MOCK, mockDetail, sleep } from "@/lib/mock";
import { smartExit } from "@/lib/smart";
import { isSolanaAddress, type Detail } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function GET(req: Request) {
  const p = new URL(req.url).searchParams;
  const mint = p.get("mint") ?? "";
  const raw = p.get("raw") ?? "";
  const value = Number(p.get("value"));
  if (!isSolanaAddress(mint) || !/^\d+$/.test(raw) || !Number.isFinite(value)) {
    return Response.json({ error: "bad params" }, { status: 400 });
  }

  if (MOCK) {
    await sleep(700);
    return Response.json(mockDetail(value));
  }

  const market = (async () => {
    const pools = await getTokenPools(mint).catch(() => []);
    const sells = pools[0] ? await getSellStats(pools[0].address).catch(() => null) : null;
    return { pools, sells };
  })();

  const [smart, { pools, sells }] = await Promise.all([smartExit(mint, raw, value).catch(() => null), market]);
  const body: Detail = { smart, pools, sells };
  return Response.json(body, { headers: { "cache-control": "no-store" } });
}
