import type { Metadata, Viewport } from "next";
import { Poppins } from "next/font/google";
import "./globals.css";

// Raiz's print material uses Poppins (owner's choice, 19 Nov 2026; docs/design-system.md)
const poppins = Poppins({
  variable: "--font-poppins",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = {
  title: "Raiz ERP",
  description: "Raiz Learning Centre: admissions and students",
};

// the browser bar takes a literal colour, not a CSS variable: brand-deep
export const viewport: Viewport = { themeColor: "#2e1a47" }; // design-colours: allow

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${poppins.variable} h-full`}>
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
