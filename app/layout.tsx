import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import "./globals.css";

export const metadata: Metadata = {
  title: "Exit — what your Solana bag is really worth",
  description: "Paste a Solana wallet. See chart value vs. what you'd actually get if you sold right now.",
  openGraph: {
    title: "Exit",
    description: "Chart says $10k. You'd actually get $6.2k. See the real exit value of any Solana wallet.",
  },
};

export const viewport: Viewport = {
  themeColor: "#050606",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
