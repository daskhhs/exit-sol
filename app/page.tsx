import type { Metadata } from "next";
import Exit from "@/components/Exit";
import { activeFeeBps } from "@/lib/fee";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const sp = await searchParams;
  const c = Number(one(sp.c));
  const e = Number(one(sp.e));
  const has = Number.isFinite(c) && Number.isFinite(e) && c > 0;
  const g = Number(one(sp.g));
  const og = has
    ? `/api/og?c=${Math.round(c)}&e=${Math.round(e)}${Number.isFinite(g) ? `&g=${Math.round(g)}` : ""}`
    : "/api/og";
  const title = has
    ? `Chart says $${Math.round(c).toLocaleString("en-US")}. Selling now gets $${Math.round(e).toLocaleString("en-US")}.`
    : "Exit: what your Solana bag actually sells for";
  const description = "Paste any Solana wallet. See chart value vs. what you'd really get after slippage.";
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
