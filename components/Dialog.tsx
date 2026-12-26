"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { dialogSurface } from "@/components/ui/confirm-dialog";

/**
 * A modal the page shows from its URL (docs/design-system.md → Dialogs): it opens when rendered, and Close or Esc goes
 * to `closeHref`, the URL without it. The native <dialog> keeps focus inside and the page behind inert.
 */
export function Dialog({
  title,
  closeHref,
  children,
  closeButton = true,
  footer,
}: {
  title: string;
  closeHref: string;
  children: ReactNode;
  /** false when the content holds its own way out (one way out per dialog); Esc still closes */
  closeButton?: boolean;
  /** An action at the other end of Close's line (a receipt's Cancel receipt). */
  footer?: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const titleId = useId();
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal(); // the guard: React's dev mode runs effects twice
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={() => router.replace(closeHref, { scroll: false })}
      className={`m-auto max-h-[calc(100dvh-var(--inset-top)-2rem)] overflow-y-auto max-md:animate-in max-md:slide-in-from-bottom-8 md:w-[min(28rem,calc(100%-2rem))] ${dialogSurface} backdrop:bg-foreground/40`}
    >
      <h2 id={titleId} className="mb-3 text-lg font-semibold">
        {title}
      </h2>
      {children}
      {closeButton && (
        <div className="mt-6 flex items-center gap-2 border-t pt-4 max-md:*:flex-1">
          {footer}
          <Button variant="secondary" className="ml-auto" onClick={() => ref.current?.close()}>
            Close
          </Button>
        </div>
      )}
    </dialog>
  );
}
