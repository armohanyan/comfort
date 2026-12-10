import { Google_Sans, Manrope } from "next/font/google";

/**
 * Primary UI face — Latin + Cyrillic (EN / RU). Weight axis 200–800.
 * Armenian glyphs are missing here; Google Sans fills those codepoints.
 */
export const manrope = Manrope({
  subsets: ["latin", "latin-ext", "cyrillic", "cyrillic-ext"],
  variable: "--font-manrope",
  display: "swap",
});

/**
 * Armenian glyph fallback only — Manrope already covers Latin + Cyrillic.
 * Missing codepoints resolve per-character down this stack.
 */
export const googleSans = Google_Sans({
  subsets: ["armenian"],
  variable: "--font-google-sans",
  display: "swap",
  // Google Sans has no metrics override table in next/font yet.
  adjustFontFallback: false,
});

export const comfortFontVariables = `${manrope.variable} ${googleSans.variable}`;
