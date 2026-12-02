import { ImageResponse } from "next/og";
import { PortraitCard, SoldPortrait, cardFonts, parseCard, parseSold } from "@/lib/card";

export const runtime = "nodejs";

/** Downloadable share card, 1080×1350. Built entirely from the query string. */
export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const [fonts, el] = await Promise.all([
    cardFonts(),
    params.get("k") === "sold"
      ? parseSold(params).then((d) => <SoldPortrait d={d} />)
      : parseCard(params).then((d) => <PortraitCard d={d} />),
  ]);
  return new ImageResponse(el, {
    width: 1080,
    height: 1350,
    fonts,
    headers: { "cache-control": "public, max-age=86400, immutable" },
  });
}
