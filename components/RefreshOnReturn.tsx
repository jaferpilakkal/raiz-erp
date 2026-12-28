"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * Whether something on the page is, or may be, half filled in. A form that saves carries the version its reader saw:
 * asked again under them it would hold the newest one, and their save would go over a change they never saw. So any
 * such form with a field stops the refresh, not only one already typed in. A form that only finds things says
 * `method="get"`; a list's boxes stand outside their form, and count once ticked.
 */
const writing = () =>
  document.querySelector('dialog[open], [data-unlocked="true"]') !== null ||
  [...document.forms].some(
    (f) =>
      f.getAttribute("method") !== "get" &&
      [...f.elements].some(
        (el) =>
          el.matches("input:not([type=hidden]), select, textarea") &&
          !el.matches("[type=checkbox][form]:not(:checked)"),
      ),
  );

/** Coming back to Raiz from another app, tab or window, the open page asks for its data again. */
export function RefreshOnReturn() {
  const router = useRouter();
  useEffect(() => {
    let last = Date.now();
    const back = async () => {
      // one return is often told twice, as the page being seen and as the window being chosen
      if (document.visibilityState !== "visible" || Date.now() - last < 2000 || writing()) return;
      last = Date.now();
      // a phone that has just woken up may have no connection yet, and a refresh that fails puts an error page in the
      // place of this one: so a small file first
      const there = await fetch("/sw.js", { method: "HEAD", cache: "no-store" }).catch(() => null);
      if (there?.ok && !writing()) router.refresh();
    };
    document.addEventListener("visibilitychange", back);
    window.addEventListener("focus", back);
    return () => {
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("focus", back);
    };
  }, [router]);
  return null;
}
