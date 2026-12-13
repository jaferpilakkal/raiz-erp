import { Children, type ReactNode } from "react";

/** Short facts of one kind on one line (institution, grade, year). It draws the separators; callers never type one. */
export function MetaList({ children }: { children: ReactNode }) {
  const items = Children.toArray(children);
  if (items.length === 0) return null;
  return (
    <ul className="flex flex-wrap items-center gap-x-2 text-xs text-subtle-foreground">
      {items.map((item, i) => (
        <li key={i} className="flex items-center gap-2">
          <span>{item}</span>
          {i < items.length - 1 && <span aria-hidden="true">&middot;</span>}
        </li>
      ))}
    </ul>
  );
}
