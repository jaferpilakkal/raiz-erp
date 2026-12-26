"use client";

import { Bell as BellIcon } from "lucide-react";
import { useFold } from "@/components/use-fold";

/**
 * The bell (remaining-portals §1.6), the staff's and a family's: how many items are new, and the list, the newest first.
 * An item opens the page it is about (`openItem`); that reads it and everything older. `below`: on a top bar the list
 * opens under the bar's right end; in the sidebar it opens beside it. `title`: the list is headed and each item says
 * Open, as P9 draws the parent's.
 */
export function Bell({
  items,
  openItem,
  below = false,
  title,
  empty = "Nothing waits for you.",
}: {
  items: { key: string; text: string; when: string; fresh: boolean }[];
  openItem: (key: string) => Promise<void>;
  below?: boolean;
  title?: string;
  empty?: string;
}) {
  const { open, setOpen, box, trigger, onBlur } = useFold();
  const fresh = items.filter((i) => i.fresh).length;
  return (
    <div ref={box} onBlur={onBlur}>
      <button
        ref={trigger}
        type="button"
        data-testid="bell"
        aria-expanded={open}
        aria-controls="bell-items"
        aria-label={fresh ? `Notifications, ${fresh} new` : "Notifications"}
        onClick={() => setOpen(!open)}
        className="relative grid size-11 place-items-center lg:size-10 rounded-lg hover:bg-sidebar-accent"
      >
        <BellIcon aria-hidden="true" className="size-5" />
        {fresh > 0 && (
          <span
            aria-hidden="true"
            className="absolute top-0 right-0 rounded-full bg-sidebar-primary px-2 text-xs max-lg:top-1 max-lg:right-auto max-lg:left-6 max-lg:px-1 max-lg:leading-4 font-semibold text-sidebar-primary-foreground"
          >
            {fresh}
          </span>
        )}
      </button>
      <div
        id="bell-items"
        hidden={!open}
        className={`absolute inset-x-4 top-full z-20 max-h-[70dvh] overflow-y-auto overscroll-contain rounded-lg border bg-card text-card-foreground shadow-[var(--shadow-menu)] ${below ? "sm:left-auto sm:w-96" : "lg:fixed lg:inset-x-auto lg:top-4 lg:left-56 lg:w-96"}`} // design-scale: allow the bell's list floats
      >
        {title && <h2 className="border-b px-4 py-3 text-sm font-semibold">{title}</h2>}
        {items.length ? (
          <ul className="divide-y">
            {items.map((i) => (
              <li key={i.key}>
                <form action={openItem.bind(null, i.key)} onSubmit={() => setOpen(false)}>
                  <button className="flex w-full items-center justify-between gap-4 px-4 py-3 text-left text-sm hover:bg-accent">
                    <span className="min-w-0">
                      <span className={i.fresh ? "font-semibold" : undefined}>
                        {i.fresh && <span className="sr-only">New: </span>}
                        {i.text}
                      </span>
                      <span className="block text-xs text-muted-foreground">{i.when}</span>
                    </span>
                    {title && <span className="font-semibold text-brand-deep">Open</span>}
                  </button>
                </form>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-4 py-3 text-sm">{empty}</p>
        )}
      </div>
    </div>
  );
}
