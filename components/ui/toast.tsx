"use client";

import { X } from "lucide-react";
import { useEffect, useRef, useSyncExternalStore } from "react";

type Item = { id: number; message: string };

/** How long a toast stays when nobody is on it. */
export const TOAST_MS = 5000;

let items: Item[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/** Shows one line for 5 seconds (longer while hovered or focused). Needs `<Toaster />` mounted once, in the layout. */
export function toast(message: string) {
  items = [...items, { id: nextId++, message }];
  emit();
}

const dismiss = (id: number) => {
  items = items.filter((i) => i.id !== id);
  emit();
};
const subscribe = (l: () => void) => (listeners.add(l), () => void listeners.delete(l));
const none: Item[] = [];

function ToastItem({ item }: { item: Item }) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const start = () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => dismiss(item.id), TOAST_MS);
  };
  const hold = () => clearTimeout(timer.current);
  useEffect(() => {
    start();
    return hold;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- starts once per toast
  }, []);
  return (
    <div
      role="status"
      onMouseEnter={hold}
      onMouseLeave={start}
      onFocus={hold}
      onBlur={start}
      className="pointer-events-auto flex items-center gap-3 rounded-lg border bg-popover py-2 pr-2 pl-4 text-sm font-medium text-popover-foreground shadow-[var(--shadow-menu)]"
    >
      <span>{item.message}</span>
      <button
        type="button"
        aria-label="Dismiss"
        onClick={() => dismiss(item.id)}
        className="grid size-6 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
      >
        <X aria-hidden="true" className="size-4" />
      </button>
    </div>
  );
}

/** The one place toasts appear: bottom right, above the page. */
export function Toaster() {
  const list = useSyncExternalStore(
    subscribe,
    () => items,
    () => none,
  );
  return (
    // the live region is always there (no role, so it is not a second "status" on the page): a toast added to it is announced
    <div
      aria-live="polite"
      className="pointer-events-none fixed right-4 bottom-4 z-50 flex max-w-[calc(100vw-2rem)] flex-col items-end gap-2"
    >
      {list.map((i) => (
        <ToastItem key={i.id} item={i} />
      ))}
    </div>
  );
}
