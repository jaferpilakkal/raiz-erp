import type { Metadata, Viewport } from "next";
import { Inter, Poppins } from "next/font/google";
import localFont from "next/font/local";
import { Connection } from "@/components/Connection";
import { startupImages } from "@/lib/opening";
import "./globals.css";

// Raiz's brand typeface, in the two weights its print uses (ADR-044; docs/design-system.md)
const poppins = Poppins({
  variable: "--font-poppins",
  subsets: ["latin"],
  weight: ["400", "600"],
});

// the redesign's typeface, on trial on the pages that carry data-look="v2" (app/globals.css); fetched only where it is used
const inter = Inter({ variable: "--font-inter", subsets: ["latin"], preload: false });

// Poppins' ten digits at one width, so columns of money line up: `tabular-nums` puts it before Poppins
// (app/globals.css). It holds nothing but the digits. Made from lib/documents/pdf/fonts (its README says how)
const figures = localFont({
  variable: "--font-figures",
  src: [
    { path: "./fonts/PoppinsFigures-Regular.woff2", weight: "400" },
    { path: "./fonts/PoppinsFigures-SemiBold.woff2", weight: "600" },
  ],
  declarations: [{ prop: "unicode-range", value: "U+30-39" }],
  adjustFontFallback: false, // a fallback face here would take the letters from Poppins
});

export const metadata: Metadata = {
  title: "Raiz ERP",
  description: "Raiz: admissions and students",
  // installed on an iPhone: the page runs up under the clock (app/globals.css keeps that strip deep purple), and the
  // logo stands on the screen while the app opens
  appleWebApp: { capable: true, title: "Raiz", statusBarStyle: "black-translucent", startupImage: startupImages },
};

// the browser bar takes a literal colour, not a CSS variable: brand-deep
export const viewport: Viewport = { themeColor: "#361f53", viewportFit: "cover" }; // design-colours: allow

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${poppins.variable} ${figures.variable} ${inter.variable} h-full`}>
      <body className="flex min-h-full flex-col">
        {children}
        <Connection />
      </body>
    </html>
  );
}
