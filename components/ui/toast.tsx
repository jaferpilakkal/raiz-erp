"use client";

import { X } from "lucide-react";
import Link from "next/link";
import { useSyncExternalStore } from "react";

/** An optional link a toast offers (to where the thing it reports now lives). */
export type ToastLink = { href: string; label: string };
type Item = { id: number; message: string; link?: ToastLink };

/** How long a toast stays when nobody is on it. */
export const TOAST_MS = 5000;

let items: Item[] = [];
let nextId = 1;
const timers = new Map<number, ReturnType<typeof setTimeout>>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/** What keeps a toast on screen: the pointer over it, keyboard focus inside it, or both. */
export type Hold = "hover" | "focus";
const holds = new Map<number, Set<Hold>>();

function startClock(id: number) {
  clearTimeout(timers.get(id));
  timers.set(
    id,
    setTimeout(() => dismissToast(id), TOAST_MS),
  );
}

/** Removes a toast now (its Dismiss button, or its time running out). */
export function dismissToast(id: number) {
  clearTimeout(timers.get(id));
  timers.delete(id);
  holds.delete(id);
  items = items.filter((i) => i.id !== id);
  emit();
}

/** Stops the clock while the pointer or focus is on a toast. */
export function holdToast(id: number, by: Hold) {
  if (!items.some((i) => i.id === id)) return;
  clearTimeout(timers.get(id));
  timers.delete(id);
  holds.set(id, (holds.get(id) ?? new Set<Hold>()).add(by));
}

/** Lets go of one hold; the toast gets its 5 seconds again only once neither pointer nor focus is on it. */
export function resumeToast(id: number, by: Hold) {
  const held = holds.get(id);
  held?.delete(by);
  if (held?.size) return;
  holds.delete(id);
  if (!items.some((i) => i.id === id)) return; // already gone (a blur after Dismiss)
  startClock(id);
}

/** Shows one line for 5 seconds (longer while hovered or focused). Needs `<Toaster />` mounted once, in the layout. */
export function toast(message: string, link?: ToastLink) {
  const id = nextId++;
  items = [...items, { id, message, ...(link && { link }) }];
  startClock(id);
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
      onMouseEnter={() => holdToast(item.id, "hover")}
      onMouseLeave={() => resumeToast(item.id, "hover")}
      onFocus={() => holdToast(item.id, "focus")}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) resumeToast(item.id, "focus"); // focus left the toast
      }}
      className="pointer-events-auto flex items-center gap-3 rounded-lg border bg-popover py-2 pr-2 pl-4 text-sm text-popover-foreground shadow-[var(--shadow-menu)]"
    >
      <span>{item.message}</span>
      {item.link && (
        <Link
          prefetch={false}
          href={item.link.href}
          className="font-semibold text-primary underline underline-offset-2"
        >
          {item.link.label}
        </Link>
      )}
      <button
        type="button"
        aria-label="Dismiss"
        onClick={() => dismissToast(item.id)}
        className="grid size-6 place-items-center rounded-md text-muted-foreground max-md:size-11 hover:bg-muted hover:text-foreground"
      >
        <X aria-hidden="true" className="size-4" />
      </button>
    </div>
  );
}

/** The one place toasts appear: bottom right, above the page and a phone's bar. */
export function Toaster() {
  const list = useSyncExternalStore(subscribe, toastItems, () => none);
  return (
    // the live region is always there (no role, so it is not a second "status" on the page): a toast added to it is announced
    <div
      aria-live="polite"
      className="pointer-events-none fixed right-4 bottom-[calc(var(--tabs)+1rem)] z-50 flex max-w-[calc(100vw-2rem)] flex-col items-end gap-2"
    >
      {list.map((i) => (
        <ToastItem key={i.id} item={i} />
      ))}
    </div>
  );
}
