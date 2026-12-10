// The Raiz brand for PDFs (docs/design-system.md → Documents): Poppins, the brand colours and the documents' type
// scale. react-pdf reads none of the web styles, so the fonts are registered from the TTFs here (SIL OFL, see
// fonts/OFL.txt) and the marks are the favicon's root symbol. next.config.ts traces both into the PDF functions.
import { Font } from "@react-pdf/renderer";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const fonts = join(process.cwd(), "lib/documents/pdf/fonts");
Font.register({
  family: "Poppins",
  fonts: [
    { src: join(fonts, "Poppins-Regular.ttf"), fontWeight: 400 },
    { src: join(fonts, "Poppins-SemiBold.ttf"), fontWeight: 600 },
  ],
});
// Poppins with every digit one width (fonts/README.md), for amounts: a column of figures lines up digit by digit
Font.register({
  family: "Poppins Tabular",
  fonts: [
    { src: join(fonts, "PoppinsTabular-Regular.ttf"), fontWeight: 400 },
    { src: join(fonts, "PoppinsTabular-SemiBold.ttf"), fontWeight: 600 },
  ],
});
// names and addresses break at spaces only: react-pdf's default hyphenation printed "Ac-counts" and "Abdul-rahman"
Font.registerHyphenationCallback((word) => [word]);

const png = (path: string) => {
  let bytes: Buffer | undefined;
  return () => (bytes ??= readFileSync(join(process.cwd(), path)));
};
/** The green root mark and its white cut, as PNG bytes. Read on first render, not on import: staff pages import this
 * module (via `lib/documents/read.ts`) without ever rendering a PDF. */
export const markPng = png("app/icon.png");
export const markWhitePng = png("public/brand/mark-white.png"); // the card previews show the same file
/** The root mark in purple, drawn pale behind the admission letter as the designer's letterhead page has it. */
export const watermarkPng = png("public/brand/mark-watermark.png");

export const BRAND = {
  purple: "#6e4099", // the title, section headings, the rule under the head
  deep: "#2e1a47", // names, totals, the cards' band
  green: "#47a87e",
  yellow: "#fcd535",
  ink: "#1f1a27",
  muted: "#5f586b",
  line: "#c9c0d6", // cut lines, empty photo boxes
  hair: "#d4cce0", // rules between rows: still a line on an office laser printer
  red: "#b42318", // CANCELLED only (the design system's destructive)
} as const;

export const POPPINS = { fontFamily: "Poppins", fontWeight: 400 } as const;
export const POPPINS_BOLD = { fontFamily: "Poppins", fontWeight: 600 } as const;
export const FIGURES = { fontFamily: "Poppins Tabular", fontWeight: 400 } as const;
export const FIGURES_BOLD = { fontFamily: "Poppins Tabular", fontWeight: 600 } as const;

/** The A4 documents' type scale (pt): labels and captions, data, prose and key totals, the institution, the title. */
export const SIZE = { label: 7.5, data: 8.5, prose: 10, name: 12, title: 14 } as const;

// Poppins Regular's advance widths (units of 1/1000 em) for space … tilde, read from the TTF with fontTools.
const ADVANCE = [
  267, 298, 292, 840, 622, 759, 739, 159, 454, 454, 486, 683, 198, 551, 210, 476, 628, 320, 575, 589, 629, 628, 635,
  546, 631, 630, 213, 264, 555, 723, 539, 524, 1013, 674, 613, 772, 707, 513, 504, 778, 692, 246, 530, 599, 432, 861,
  703, 786, 579, 788, 608, 587, 541, 675, 676, 976, 621, 584, 541, 423, 658, 423, 629, 733, 257, 676, 676, 607, 676,
  620, 329, 676, 640, 246, 248, 515, 246, 1030, 640, 640, 676, 676, 373, 522, 364, 640, 561, 820, 479, 563, 455, 462,
  291, 462, 519,
];
const em = (word: string) => [...word].reduce((w, c) => w + (ADVANCE[c.charCodeAt(0) - 32] ?? 1000), 0) / 1000;

/**
 * The size to set `text` at so its longest word fits `width`: text breaks only at spaces, so a word wider than its box
 * (a long email) would run past the margin. Never below 6.5 pt.
 */
export function fit(text: string, width: number, size: number) {
  const widest = Math.max(0, ...text.split(" ").map(em));
  return widest * size <= width ? size : Math.max(6.5, Math.floor((width / widest) * 4) / 4);
}

/** How many lines `text` takes in `width` at `size`, breaking at spaces; SemiBold runs up to 6% wider than Regular. */
export function lineCount(text: string, width: number, size: number, bold = false) {
  const k = size * (bold ? 1.06 : 1);
  const space = em(" ") * k;
  let lines = 1;
  let x = 0;
  for (const w of text.split(" ").map((word) => em(word) * k)) {
    if (x > 0 && x + space + w > width) [lines, x] = [lines + 1, w];
    else x += (x > 0 ? space : 0) + w;
  }
  return lines;
}
