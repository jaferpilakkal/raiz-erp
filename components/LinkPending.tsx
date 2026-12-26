"use client";

import { useLinkStatus } from "next/link";
import { createPortal } from "react-dom";

/**
 * Put inside a <Link>: while that link's page loads, a thin bar runs along the top of the window, fading in after 100 ms
 * so a fast page does not flash it. Staff pages are rendered per request and have no loading.tsx (a streamed page would
 * answer 200 where screens must answer a plain 404), so without this a click shows nothing until the page arrives.
 * Colours follow the focus ring: yellow over the deep-purple frame (the sidebar, a phone's top bar), purple elsewhere.
 * A portal, because the link may sit in something that hides on the click (the phone menu closes as you tap).
 */
export function LinkPending() {
  return <PendingBar pending={useLinkStatus().pending} />;
}

/** The same bar for a wait that no link started (a search box's list). */
export function PendingBar({ pending }: { pending: boolean }) {
  if (!pending) return null;
  return createPortal(
    <span
      aria-hidden="true"
      data-testid="link-pending"
      className="pointer-events-none fixed inset-x-0 top-(--inset-top) z-50 h-1 animate-link-pending bg-brand-yellow transition-opacity delay-100 starting:opacity-0 lg:bg-[linear-gradient(to_right,var(--color-brand-yellow)_15.5rem,var(--color-primary)_15.5rem)]"
    />,
    document.body,
  );
}
