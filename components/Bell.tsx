"use client";

import { Bell as BellIcon } from "lucide-react";
import { openBellItemAction } from "@/lib/actions/bell";
import { useFold } from "@/components/use-fold";

/**
 * The bell of the staff frame (remaining-portals §1.6): how many items are new, and the list, the newest first. An item
 * opens the page it is about; that reads it and everything older. `below`: on the menu page's top bar the list opens
 * under the bar's right end; in the sidebar it opens beside it.
 */
export function Bell({
  items,
  below = false,
}: {
  items: { key: string; text: string; when: string; fresh: boolean }[];
  below?: boolean;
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
        className="relative grid size-10 place-items-center rounded-lg hover:bg-sidebar-accent"
      >
        <BellIcon aria-hidden="true" className="size-5" />
        {fresh > 0 && (
          <span
            aria-hidden="true"
            className="absolute top-0 right-0 rounded-full bg-sidebar-primary px-2 text-xs font-semibold text-sidebar-primary-foreground"
          >
            {fresh}
          </span>
        )}
      </button>
      <div
        id="bell-items"
        hidden={!open}
        className={`absolute inset-x-4 top-full z-20 max-h-[70vh] overflow-y-auto rounded-lg border bg-card text-card-foreground shadow-[var(--shadow-menu)] ${below ? "sm:left-auto sm:w-96" : "lg:fixed lg:inset-x-auto lg:top-4 lg:left-56 lg:w-96"}`} // design-scale: allow the bell's list floats
      >
        {items.length ? (
          <ul className="divide-y">
            {items.map((i) => (
              <li key={i.key}>
                <form action={openBellItemAction.bind(null, i.key)} onSubmit={() => setOpen(false)}>
                  <button className="block w-full px-4 py-3 text-left text-sm hover:bg-accent">
                    <span className={i.fresh ? "font-semibold" : undefined}>
                      {i.fresh && <span className="sr-only">New: </span>}
                      {i.text}
                    </span>
                    <span className="block text-xs text-muted-foreground">{i.when}</span>
                  </button>
                </form>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-4 py-3 text-sm">Nothing waits for you.</p>
        )}
      </div>
    </div>
  );
}
