import type { ReactNode } from "react";

/** The five templates' widths (plan §7): a list uses the full width, a record, the dashboard and settings 1200 px, a form 960 px. */
export const PAGE_WIDTH = {
  list: "",
  record: "max-w-[1200px]",
  dashboard: "max-w-[1200px]",
  form: "max-w-[960px]",
  settings: "max-w-[1200px]",
} as const;

/** The wrapper of a staff page: its template's width, left-aligned: every template starts at the same left edge (only the right edge differs). Extra classes (a grid, a gap) go in `className`. */
export function Page({
  template,
  className = "",
  children,
  ...rest
}: {
  template: keyof typeof PAGE_WIDTH;
  className?: string;
  children: ReactNode;
  "data-testid"?: string;
  "data-role"?: string;
  /** The redesign, page by page (app/globals.css). */
  "data-look"?: "v2";
}) {
  return (
    <div {...rest} className={`w-full ${PAGE_WIDTH[template]} ${className}`.trim()}>
      {children}
    </div>
  );
}
