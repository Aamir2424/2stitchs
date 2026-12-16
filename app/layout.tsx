import type { Metadata } from "next";
import Header from "@/src/components/Header";
import PageBackground from "@/src/components/PageBackground";
import PromoStrip from "@/src/components/PromoStrip";
import { jost } from "@/src/fonts/jost";
import "./globals.css";

// Typeface: Jost (src/fonts/jost.ts, DESIGN.md). Its class sets --font-jost on <html>, which
// --font-sans in app/globals.css reads.

export const metadata: Metadata = {
  title: "2Stitchs | Stitch Your Dream Suit",
  description: "Design a made-to-measure suit with 2Stitchs, tailored to your measurements.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${jost.variable} h-full antialiased`}>
      <body className="isolate flex min-h-full flex-col">
        <PageBackground />
        <Header />
        <PromoStrip />
        <main className="relative flex flex-1 flex-col">{children}</main>
      </body>
    </html>
  );
}
