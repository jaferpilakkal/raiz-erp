import type { Metadata, Viewport } from "next";
import { Inter, Poppins } from "next/font/google";
import "./globals.css";

// Raiz's print material uses Poppins (owner's choice, 19 Nov 2026; docs/design-system.md)
const poppins = Poppins({
  variable: "--font-poppins",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

// the staff portal's UI face (data-density="dense" switches --font-ui to it)
const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

export const metadata: Metadata = {
  title: "Raiz ERP",
  description: "Raiz Learning Centre: admissions and students",
};

// the browser bar takes a literal colour, not a CSS variable: brand-deep
export const viewport: Viewport = { themeColor: "#2e1a47" }; // design-colours: allow

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${poppins.variable} ${inter.variable} h-full`}>
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
