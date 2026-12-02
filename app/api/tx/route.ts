import { getTxState } from "@/lib/solana";
import { MOCK } from "@/lib/mock";

export const dynamic = "force-dynamic";

const firstSeen = new Map<string, number>();

/** Where a sent sell stands on Solana: pending, confirmed, failed or expired. */
export async function GET(req: Request) {
  const p = new URL(req.url).searchParams;
  const sig = p.get("sig") ?? "";
  const lvbh = Number(p.get("lvbh"));
  if (!/^[1-9A-HJ-NP-Za-km-z]{64,90}$/.test(sig)) return Response.json({ error: "bad signature" }, { status: 400 });

  if (MOCK) {
    const t = firstSeen.get(sig) ?? Date.now();
    firstSeen.set(sig, t);
    return Response.json({ state: Date.now() - t > 1800 ? "confirmed" : "pending" });
  }

  try {
    const r = await getTxState(sig, Number.isFinite(lvbh) && lvbh > 0 ? lvbh : null);
    return Response.json(r, { headers: { "cache-control": "no-store" } });
  } catch {
    // Can't reach Solana right now; the client keeps polling.
    return Response.json({ state: "pending" }, { headers: { "cache-control": "no-store" } });
  }
}
