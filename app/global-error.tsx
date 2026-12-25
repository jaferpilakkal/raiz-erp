"use client";

import { ErrorPage, type ErrorProps } from "@/components/ErrorPage";
import "./globals.css";

// The root layout itself failed, so this brings its own document.
export default function GlobalError(props: ErrorProps) {
  return (
    <html lang="en">
      <body>
        <title>Raiz ERP</title>
        <ErrorPage {...props} />
      </body>
    </html>
  );
}
