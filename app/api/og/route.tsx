import { ImageResponse } from "next/og";
import { LandscapeCard, SoldLandscape, cardFonts, parseCard, parseSold } from "@/lib/card";

export const runtime = "nodejs";

/** Link preview (X, Telegram, iMessage…), 1200×630. Same params as /api/card. */
export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const [fonts, el] = await Promise.all([
    cardFonts(),
    params.get("k") === "sold"
      ? parseSold(params).then((d) => <SoldLandscape d={d} />)
      : parseCard(params).then((d) => <LandscapeCard d={d} />),
  ]);
  return new ImageResponse(el, {
    width: 1200,
    height: 630,
    fonts,
    headers: { "cache-control": "public, max-age=86400, immutable" },
  });
}
