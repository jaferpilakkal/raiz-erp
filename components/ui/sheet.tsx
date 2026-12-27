import { X } from "lucide-react";
import type { ReactNode } from "react";

/**
 * What a phone keeps behind a button, in a sheet from the foot of the screen (ADR-062, ADR-064), and every other width
 * shows where it stands. It is the native `popover`, which from `md` is not a box at all: the button is any one with
 * `popoverTarget={id}`.
 */
export function Sheet({
  id,
  title,
  close,
  className = "",
  children,
}: {
  id: string;
  title: string;
  /** What its cross is called ("Close filters"). */
  close: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      id={id}
      popover="auto"
      role="group"
      aria-label={title}
      data-sheet=""
      className={`contents text-inherit sheet:not-open:hidden sheet:open:flex sheet:open:flex-col sheet:open:gap-4 ${className}`}
    >
      <div className="relative hidden items-center justify-between pt-3 sheet:flex">
        <span aria-hidden="true" className="absolute top-0 left-1/2 h-1 w-10 -translate-x-1/2 rounded-full bg-border" />
        <p className="text-xl font-semibold text-brand-deep">{title}</p>
        <button
          type="button"
          popoverTarget={id}
          popoverTargetAction="hide"
          aria-label={close}
          className="-mr-2 grid size-11 place-items-center rounded-full text-muted-foreground"
        >
          <X aria-hidden="true" className="size-5" />
        </button>
      </div>
      {children}
    </div>
  );
}
