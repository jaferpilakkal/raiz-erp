import type { ReactNode } from "react";

/** A titled white card (docs/design-system.md → Cards). `min-w-0`, so a table inside can scroll in a grid column. */
export function Card({
  title,
  children,
  testId,
  className = "",
}: {
  title: ReactNode;
  children: ReactNode;
  testId?: string;
  className?: string;
}) {
  return (
    <section className={`min-w-0 rounded-xl border bg-card p-5 ${className}`} data-testid={testId}>
      <h2 className="mb-4 text-base font-semibold">{title}</h2>
      {children}
    </section>
  );
}

/** A table inside a card: the card's padding is its edge, and its header has no fill. */
export const cardTable =
  "w-full text-sm [&_td:first-child]:pl-0 [&_td:last-child]:pr-0 [&_th:first-child]:pl-0 [&_th:last-child]:pr-0 [&_th]:bg-transparent";
