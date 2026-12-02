import { useId, type ReactNode } from "react";

/**
 * A title (16 px, 600), an optional hint beside it, actions on the right, then the content (plan §6). Told apart from
 * its neighbours by space; `boxed` draws the box for one object, `sunken` the summary panel.
 */
export function Section({
  title,
  hint,
  actions,
  surface,
  children,
}: {
  title: string;
  hint?: ReactNode;
  actions?: ReactNode;
  surface?: "boxed" | "sunken";
  children: ReactNode;
}) {
  const id = useId();
  const box =
    surface === "boxed"
      ? "rounded-lg border border-border bg-card p-4"
      : surface === "sunken"
        ? "rounded-lg bg-muted p-4"
        : "";
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <h2 id={id} className="text-lg font-semibold">
            {title}
          </h2>
          {hint}
        </div>
        {actions && <div className="flex items-center gap-2">{actions}</div>}
      </div>
      <div className={box}>{children}</div>
    </section>
  );
}
