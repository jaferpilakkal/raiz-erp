"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useTransition, type ReactNode } from "react";
import { PendingBar } from "@/components/LinkPending";

/**
 * Makes the named controls inside it apply as they change, around a `FilterBar` (which is itself the form). A dropdown
 * or date reloads the page with the form's values as the query, the way `PickerForm` does (the owner, 9 Dec 2026). The
 * search box (`q`) lists what matches as it is typed, without a reload, so the box keeps its focus (the owner, 12 Dec
 * 2026). A new institution drops the grade, division or class picked under the old one; on the fee list a month drops
 * the term and a term the month (ADR-041: one or the other); a status drops the search, which looks in every status; a
 * year drops the tab and the status, which are not the same ones with and without it.
 */
const DROPS: Record<string, string[]> = {
  institution: ["grade", "division", "class"],
  month: ["term"],
  term: ["month"],
  status: ["q"],
  year: ["type", "status"],
};
export function ReloadOnChange({ children }: { children: ReactNode }) {
  const router = useRouter();
  const params = useSearchParams();
  const [pending, start] = useTransition();
  const box = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const search = (input: HTMLInputElement) => {
    clearTimeout(timer.current);
    timer.current = undefined;
    // the other filters are in the URL already, each from the moment it was chosen
    const q = new URLSearchParams(location.search);
    const typed = input.value.trim();
    if (typed) q.set(input.name, typed);
    else q.delete(input.name);
    start(() => router.replace(`${location.pathname}?${q}`, { scroll: false }));
  };

  useEffect(() => () => clearTimeout(timer.current), []);
  // a link (Clear, a tab) took the search out of the URL: empty the box too, unless it is being typed in
  useEffect(() => {
    const input = box.current?.querySelector<HTMLInputElement>("input[name=q]");
    if (input && input !== document.activeElement) input.value = params.get("q") ?? "";
  }, [params]);

  return (
    <div
      ref={box}
      onChange={(e) => {
        const t = e.target as HTMLElement;
        const form = t.closest("form");
        if (!form || !t.getAttribute("name")) return;
        clearTimeout(timer.current);
        if (t instanceof HTMLInputElement && (t.type === "text" || t.type === "search")) {
          timer.current = setTimeout(search, 300, t);
          return;
        }
        const q = new URLSearchParams();
        for (const [k, v] of new FormData(form)) if (typeof v === "string") q.set(k, v);
        // the status box shows "All statuses" during a search: another control carries the one that was chosen
        const status = form.querySelector<HTMLSelectElement>("select[data-chosen]");
        if (status && status !== t) q.set(status.name, status.dataset.chosen!);
        const drops = DROPS[t.getAttribute("name")!] ?? [];
        for (const k of drops) q.delete(k);
        // in a phone's sheet of filters the page changes behind it, so the sheet stays open for the next choice
        if (t.closest("[data-sheet]")?.matches(":popover-open")) {
          for (const k of drops) {
            const other = form.elements.namedItem(k);
            if (other instanceof HTMLSelectElement) other.value = "";
          }
          start(() => router.replace(`${location.pathname}?${q}`, { scroll: false }));
          return;
        }
        location.search = q.toString();
      }}
      // leaving the box applies what was typed at once, so a click on a link right after typing is not overtaken
      onBlur={(e) => timer.current && search(e.target as HTMLElement as HTMLInputElement)}
      // everything has applied already: Enter has nothing to send
      onSubmit={(e) => e.preventDefault()}
    >
      {children}
      <PendingBar pending={pending} />
    </div>
  );
}
