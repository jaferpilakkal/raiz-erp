"use client";

import { useEffect, useSyncExternalStore } from "react";

const subscribe = (changed: () => void) => {
  window.addEventListener("online", changed);
  window.addEventListener("offline", changed);
  return () => {
    window.removeEventListener("online", changed);
    window.removeEventListener("offline", changed);
  };
};

/** Whether the device says it has a connection. The server has no way to know, so it says yes. */
export function useOnline() {
  return useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );
}

/**
 * On every page: a band across the bottom while the connection is gone, before anyone presses Save or Pay. It also
 * registers /sw.js, which shows the no-internet page when a page cannot be opened at all.
 */
export function Connection() {
  const online = useOnline();
  useEffect(() => {
    if (process.env.NODE_ENV === "production") navigator.serviceWorker?.register("/sw.js").catch(() => undefined);
  }, []);
  return (
    // a live region, not role="status": it stands on every page, and a page's own status must stay the only one
    <div aria-live="polite" className="print:hidden">
      {!online && (
        <p className="fixed inset-x-0 bottom-(--tabs) z-50 bg-brand-deep px-4 py-3 text-center text-sm text-white">
          No internet connection. Nothing can be sent or saved until it is back.
        </p>
      )}
    </div>
  );
}
