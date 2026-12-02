import type { ReactNode } from "react";

/** A titled white card (docs/design-system.md → Cards). `min-w-0`, so a table inside can scroll in a grid column. */
export function Card({
  title,
  children,
  testId,
  className = "",
  hint,
}: {
  title: ReactNode;
  children: ReactNode;
  testId?: string;
  className?: string;
  /** a `Hint` shown beside the title, outside the heading, so the heading's name stays the title */
  hint?: ReactNode;
}) {
  return (
    <section className={`min-w-0 rounded-xl border bg-card p-5 ${className}`} data-testid={testId}>
      {hint ? (
        <div className="mb-4 flex items-center gap-2">
          <h2 className="min-w-0 flex-1 text-base font-semibold">{title}</h2>
          {hint}
        </div>
      ) : (
        <h2 className="mb-4 text-base font-semibold">{title}</h2>
      )}
      {children}
    </section>
  );
}

/** A table inside a card: the card's padding is its edge, and its header has no fill. */
export const cardTable =
  "w-full text-sm [&_td:first-child]:pl-0 [&_td:last-child]:pr-0 [&_th:first-child]:pl-0 [&_th:last-child]:pr-0 [&_th]:bg-transparent";
