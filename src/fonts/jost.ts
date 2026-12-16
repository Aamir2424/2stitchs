import { Jost } from "next/font/google";

// Jost, the site typeface (DESIGN.md, "Typeface"): headings, body, buttons, prices and labels. It
// replaces Muller, whose files were never available. A variable Google font, so one file covers the
// two weights the theme uses (400 and 700). next/font downloads it at build time and serves it from
// this site, so the browser never contacts Google.
//
// It sets --font-jost on <html> (app/layout.tsx); --font-sans in app/globals.css (@theme inline)
// reads it, so it is the page default.
export const jost = Jost({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-jost",
});
