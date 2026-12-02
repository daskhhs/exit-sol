import { quoteToUsdc } from "./jupiter";

export type Smart = {
  /** What the whole bag would fetch at the marginal (tiny-sell) price. */
  fair: number;
  ladder: { pct: number; amountUsd: number; out: number | null; loss: number | null }[];
  clean: { pct: number; out: number } | null;
  split: { parts: number; total: number; full: number; extra: number } | null;
};

const CLEAN_LIMIT = 0.01; // 1% price impact

export async function smartExit(mint: string, rawAmount: string, chartValue: number): Promise<Smart | null> {
  const raw = BigInt(rawAmount);
  if (raw <= BigInt(0)) return null;
  const SCALE = BigInt(1_000_000);
  const part = (f: number) => ((raw * BigInt(Math.round(f * 1_000_000))) / SCALE).toString();
  const q = (f: number) => quoteToUsdc(mint, part(f));

  // Tiny reference sell (~$25) gives the real marginal price.
  const refF = Math.min(1, 25 / Math.max(chartValue, 1e-9));
  const fracs = [0.1, 0.25, 0.5, 1];
  const [ref, ...outs] = await Promise.all([q(refF), ...fracs.map(q)]);
  if (ref === null) return null;

  const fair = ref / refF;
  const loss = (f: number, out: number | null) => (out === null ? null : Math.max(0, 1 - out / (fair * f)));

  const ladder = fracs.map((f, i) => ({
    pct: f * 100,
    amountUsd: chartValue * f,
    out: outs[i],
    loss: loss(f, outs[i]),
  }));

  // Largest slice that sells under 1% impact. Bracket with the ladder, then bisect.
  let clean: Smart["clean"] = null;
  const firstBad = ladder.findIndex((s) => s.loss === null || s.loss > CLEAN_LIMIT);
  if (firstBad === -1) {
    clean = { pct: 100, out: outs[3]! };
  } else {
    let lo = firstBad === 0 ? refF : fracs[firstBad - 1];
    let loOut: number | null = firstBad === 0 ? ref : outs[firstBad - 1];
    let hi = fracs[firstBad];
    for (let i = 0; i < 5 && hi - lo > 0.005; i++) {
      const mid = (lo + hi) / 2;
      const out = await q(mid);
      const l = loss(mid, out);
      if (l !== null && l <= CLEAN_LIMIT) {
        lo = mid;
        loOut = out;
      } else hi = mid;
    }
    if (loOut !== null) clean = { pct: lo * 100, out: loOut };
  }

  // Selling in 4 parts, assuming the pool refills between sells.
  const quarter = outs[1];
  const full = outs[3];
  const split =
    quarter !== null && full !== null && quarter * 4 > full
      ? { parts: 4, total: quarter * 4, full, extra: quarter * 4 - full }
      : null;

  return { fair, ladder, clean, split };
}
