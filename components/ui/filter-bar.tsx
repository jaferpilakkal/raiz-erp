import type { ReactNode } from "react";

/**
 * Labelled controls that narrow a list. It says what is applied and, only then, offers "Clear" (a link to the
 * unfiltered list). A GET form: the filters live in the URL, so the server renders the result.
 */
export function FilterBar({
  label,
  applied = [],
  clearHref,
  align = "center",
  children,
}: {
  label: string;
  applied?: string[];
  clearHref?: string;
  /** "end" lines a button up with the controls of labelled fields. */
  align?: "center" | "end";
  children: ReactNode;
}) {
  return (
    <form role="search" aria-label={label} method="get" className="flex flex-col gap-2">
      <div className={`flex flex-wrap gap-2 ${align === "end" ? "items-end" : "items-center"}`}>{children}</div>
      {applied.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <span>Showing</span>
          <ul className="flex flex-wrap gap-2">
            {applied.map((a) => (
              <li key={a} className="rounded-sm border border-border px-2 text-foreground">
                {a}
              </li>
            ))}
          </ul>
          {clearHref && (
            // not a Link: the reload is what puts the dropdowns back to "All"
            <a href={clearHref} className="text-primary underline underline-offset-4 hover:no-underline">
              Clear
            </a>
          )}
        </div>
      )}
    </form>
  );
}
