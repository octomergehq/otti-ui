/**
 * Wrapped's display type: Anybody, variable in weight (100 to 900) and width (50% to
 * 150%), whose width the story animates as its numbers count up. Only Wrapped's pages use it, so its faces are added
 * when one of them first shows, never with the app's own fonts (src/fonts.ts); each subset downloads only when a page
 * shows its characters. The link preview's picture draws with the same files on the server (wrapped-card.ts).
 */
import latin from "@fontsource-variable/anybody/files/anybody-latin-standard-normal.woff2";
import latinExt from "@fontsource-variable/anybody/files/anybody-latin-ext-standard-normal.woff2";

export const WRAPPED_DISPLAY_FAMILY = "Wrapped Anybody";

const FACES: ReadonlyArray<[url: string, unicodeRange: string]> = [
  [
    latinExt,
    "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF",
  ],
  [latin, "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD"],
];

/** Adds the display faces to the document once. */
export function ensureWrappedFonts() {
  if (typeof document === "undefined" || document.querySelector("style[data-wrapped-fonts]")) return;
  const style = document.createElement("style");
  style.dataset.wrappedFonts = "";
  style.textContent = FACES.map(
    ([url, unicodeRange]) =>
      `@font-face{font-family:${JSON.stringify(WRAPPED_DISPLAY_FAMILY)};font-style:normal;font-display:swap;font-weight:100 900;font-stretch:50% 150%;src:url(${JSON.stringify(url)}) format("woff2-variations");unicode-range:${unicodeRange}}`,
  ).join("\n");
  document.head.append(style);
}
