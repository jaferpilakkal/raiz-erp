"use client";

import { useEffect, useRef, useState, type HTMLAttributes } from "react";

/**
 * A box that scrolls a wide child sideways, at any width: what does not fit scrolls here, never the page. One that
 * fits keeps the overflow its classes give it. It scrolls on one axis only (`clip` on the other), so a table's header
 * still sticks to the page; in a browser without `named-feature(single-axis-scroll-container)` it leaves with the table.
 * While it actually scrolls it takes a Tab stop, so a keyboard can scroll it (axe-core's scrollable-region-focusable);
 * a box that fits takes none, so it adds no stray stop. No region role: the table inside is already named, and a second
 * landmark of that name would repeat its section's (landmark-unique).
 * While there is more to the right its edge fades (`data-more`, app/globals.css), so nobody takes the cut for the end.
 */
export function ScrollBox(props: HTMLAttributes<HTMLDivElement>) {
  const ref = useRef<HTMLDivElement>(null);
  const [scrolls, setScrolls] = useState(false);
  const [more, setMore] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const check = () => {
      const can = el.scrollWidth > el.clientWidth;
      // set here, not through state: of two boxes, one in the other, the inner checks first and the outer then fits
      el.style.overflow = can ? "auto clip" : "";
      setScrolls(can);
      setMore(can && el.scrollLeft + el.clientWidth < el.scrollWidth - 1);
    };
    const ro = new ResizeObserver(check);
    // the box and its tables: a table can widen (a web font arriving) while the box keeps its size
    for (const t of [el, ...el.querySelectorAll("table")]) ro.observe(t);
    el.addEventListener("scroll", check, { passive: true });
    check();
    return () => {
      ro.disconnect();
      el.removeEventListener("scroll", check);
    };
  }, []);
  return <div ref={ref} {...props} tabIndex={scrolls ? 0 : undefined} data-more={more || undefined} />;
}
