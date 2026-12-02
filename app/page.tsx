import type { Metadata } from "next";
import Exit from "@/components/Exit";
import { activeFeeBps } from "@/lib/fee";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

const CARD_KEYS = ["c", "e", "g", "t", "m", "s", "none", "liq", "x", "k", "r", "v", "sv", "how", "pt", "pn", "q", "ts", "sig"];

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const sp = await searchParams;
  const sold = one(sp.k) === "sold";
  const c = Number(one(sp.c));
  const e = Number(one(sp.e));
  const has = sold || (Number.isFinite(c) && Number.isFinite(e) && c > 0);
  // Pass the card params straight through, so the preview is exactly the card that was shared.
  const q = new URLSearchParams();
  for (const k of CARD_KEYS) {
    const v = one(sp[k]);
    if (v) q.set(k, v.slice(0, 400));
  }
  const og = has ? `/api/og?${q}` : "/api/og";
  const sym = (one(sp.s) ?? "").replace(/[^A-Za-z0-9$._-]/g, "").slice(0, 12);
  const received = Math.round(Number(one(sp.r)) || 0);
  const title = sold
    ? `Exited ${sym || "a token"} for $${received.toLocaleString("en-US")}. Checked the exit first.`
    : !has
    ? "Exit: what your Solana bag actually sells for"
    : sym
      ? `Chart says $${Math.round(c).toLocaleString("en-US")} of ${sym}. Selling gets $${Math.round(e).toLocaleString("en-US")}.`
      : `Chart says $${Math.round(c).toLocaleString("en-US")}. Selling now gets $${Math.round(e).toLocaleString("en-US")}.`;
  const description = "Charts lie. Exits don't. See what any Solana wallet really sells for after slippage.";
  return {
    title: has ? `${title} · Exit` : title,
    description,
    openGraph: { title, description, images: [{ url: og, width: 1200, height: 630 }] },
    twitter: { card: "summary_large_image", title, description, images: [og] },
  };
}

export default function Page() {
  return <Exit feeBps={activeFeeBps()} />;
}
