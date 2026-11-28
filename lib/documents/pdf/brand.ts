// The Raiz brand for PDFs (docs/design-system.md → Documents): Poppins and the brand colours. react-pdf reads none of
// the web styles, so the font is registered from the TTFs here (SIL OFL, see fonts/OFL.txt) and the mark is the
// favicon's root symbol. next.config.ts traces both into the functions that render PDFs.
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

let mark: Buffer | undefined;
/** The green root mark, as PNG bytes. Read on first render, not on import: staff pages import this module (via
 * `lib/documents/read.ts`) without ever rendering a PDF. */
export const markPng = () => (mark ??= readFileSync(join(process.cwd(), "app/icon.png")));

export const BRAND = {
  purple: "#6e4099",
  deep: "#2e1a47",
  green: "#47a87e",
  yellow: "#fcd535",
  ink: "#1f1a27",
  muted: "#5f586b",
  line: "#c9c0d6",
  red: "#b91c1c", // the CANCELLED stamp only
} as const;

export const POPPINS = { fontFamily: "Poppins", fontWeight: 400 } as const;
export const POPPINS_BOLD = { fontFamily: "Poppins", fontWeight: 600 } as const;
