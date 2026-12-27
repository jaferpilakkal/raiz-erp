import { useId, type ReactNode } from "react";

/** The title of a part of a staff page: the brand book's label with a line running on to the edge (ADR-044). */
export const SECTION_TITLE =
  "text-base leading-6 font-semibold text-primary max-md:text-lg max-md:leading-6 max-md:text-brand-deep";
export const SectionLine = () => <span aria-hidden="true" className="h-px min-w-4 flex-1 bg-border max-md:hidden" />;

/**
 * A part of a page: its title with a line, an optional hint beside the title, actions at the line's end, then the
 * content. Told apart from its neighbours by the line and by space, never by a box; `sunken` is the summary panel.
 * On a phone there is no line: what the part holds stands together on one white surface under its title (ADR-064), but
 * for a `bare` one, whose content is surfaces already (figures, cards, records).
 */
export function Section({
  title,
  hint,
  actions,
  surface,
  bare,
  testId,
  className = "",
  children,
}: {
  title: string;
  hint?: ReactNode;
  actions?: ReactNode;
  surface?: "sunken";
  bare?: boolean;
  testId?: string;
  className?: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      data-testid={testId}
      className={`flex min-w-0 flex-col gap-3 max-md:gap-2 ${className}`.trim()}
    >
      <div className="flex min-h-8 items-center gap-3 max-md:flex-wrap max-md:gap-y-1 max-md:px-1">
        <h2 id={id} className={SECTION_TITLE}>
          {title}
        </h2>
        {hint}
        <SectionLine />
        {actions && <div className="flex items-center gap-2 max-md:ml-auto">{actions}</div>}
      </div>
      <div
        data-surface={bare ? undefined : ""}
        className={surface === "sunken" ? "rounded-lg bg-muted p-4" : "min-w-0"}
      >
        {children}
      </div>
    </section>
  );
}
