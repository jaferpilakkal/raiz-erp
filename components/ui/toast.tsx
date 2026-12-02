"use client";

import { X } from "lucide-react";
import { useSyncExternalStore } from "react";

type Item = { id: number; message: string };

/** How long a toast stays when nobody is on it. */
export const TOAST_MS = 5000;

let items: Item[] = [];
let nextId = 1;
const timers = new Map<number, ReturnType<typeof setTimeout>>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/** Removes a toast now (its Dismiss button, or its time running out). */
export function dismissToast(id: number) {
  clearTimeout(timers.get(id));
  timers.delete(id);
  items = items.filter((i) => i.id !== id);
  emit();
}

/** Starts (or restarts) a toast's 5 seconds: when it appears, and when the pointer or focus leaves it. */
export function resumeToast(id: number) {
  clearTimeout(timers.get(id));
  if (!items.some((i) => i.id === id)) return; // already gone (a blur after Dismiss)
  timers.set(
    id,
    setTimeout(() => dismissToast(id), TOAST_MS),
  );
}

/** Stops the clock while the pointer or focus is on a toast. */
export function holdToast(id: number) {
  clearTimeout(timers.get(id));
  timers.delete(id);
}

/** Shows one line for 5 seconds (longer while hovered or focused). Needs `<Toaster />` mounted once, in the layout. */
export function toast(message: string) {
  const id = nextId++;
  items = [...items, { id, message }];
  resumeToast(id);
  emit();
  return id;
}

/** The toasts on screen now. */
export const toastItems = () => items;

const subscribe = (l: () => void) => (listeners.add(l), () => void listeners.delete(l));
const none: Item[] = [];

function ToastItem({ item }: { item: Item }) {
  return (
    <div
      role="status"
      onMouseEnter={() => holdToast(item.id)}
      onMouseLeave={() => resumeToast(item.id)}
      onFocus={() => holdToast(item.id)}
      onBlur={() => resumeToast(item.id)}
      className="pointer-events-auto flex items-center gap-3 rounded-lg border bg-popover py-2 pr-2 pl-4 text-sm font-medium text-popover-foreground shadow-[var(--shadow-menu)]"
    >
      <span>{item.message}</span>
      <button
        type="button"
        aria-label="Dismiss"
        onClick={() => dismissToast(item.id)}
        className="grid size-6 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
      >
        <X aria-hidden="true" className="size-4" />
      </button>
    </div>
  );
}

/** The one place toasts appear: bottom right, above the page. */
export function Toaster() {
  const list = useSyncExternalStore(subscribe, toastItems, () => none);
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
