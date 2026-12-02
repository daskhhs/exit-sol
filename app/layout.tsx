import type { Metadata, Viewport } from "next";
import "@fontsource-variable/overpass";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://exit-sol.vercel.app"),
  title: "Exit: what your Solana bag actually sells for",
  description: "Paste any Solana wallet. See chart value vs. what you'd really get after slippage.",
  icons: { icon: "/icon.svg" },
};

export const viewport: Viewport = {
  themeColor: "#14181B",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
