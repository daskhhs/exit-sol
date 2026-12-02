import { buildSwap, quote } from "@/lib/jupiter";
import { isSolanaAddress } from "@/lib/types";
import { MOCK, sleep } from "@/lib/mock";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const { mint, raw, user } = body as { mint?: string; raw?: string; user?: string };
  if (!mint || !user || !raw || !isSolanaAddress(mint) || !isSolanaAddress(user) || !/^\d+$/.test(raw)) {
    return Response.json({ error: "bad params" }, { status: 400 });
  }
  if (MOCK) {
    await sleep(500);
    return Response.json({ tx: btoa("mock-transaction"), out: 0 });
  }
  const q = await quote(mint, raw);
  if (!q) return Response.json({ error: "No route to sell this right now." }, { status: 404 });
  const tx = await buildSwap(q.resp, user);
  if (!tx) return Response.json({ error: "Couldn't build the transaction. Try again." }, { status: 502 });
  return Response.json({ tx, out: q.out }, { headers: { "cache-control": "no-store" } });
}
