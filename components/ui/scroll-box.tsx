"use client";

import { useEffect, useRef, useState, type HTMLAttributes } from "react";

/**
 * A box that scrolls a wide child sideways. While it actually scrolls it takes a Tab stop, so a keyboard can scroll
 * it (axe-core's scrollable-region-focusable); a box that fits takes none, so it adds no stray stop. No region role:
 * the table inside is already named, and a second landmark of that name would repeat its section's (landmark-unique).
 */
export function ScrollBox(props: HTMLAttributes<HTMLDivElement>) {
  const ref = useRef<HTMLDivElement>(null);
  const [scrolls, setScrolls] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // overflow-visible (Table's box on desktop) overflows without scrolling: no stop there
    const check = () => setScrolls(getComputedStyle(el).overflowX !== "visible" && el.scrollWidth > el.clientWidth);
    const ro = new ResizeObserver(check);
    // the box and its tables: a table can widen (a web font arriving) while the box keeps its size
    for (const t of [el, ...el.querySelectorAll("table")]) ro.observe(t);
    check();
    return () => ro.disconnect();
  }, []);
  return <div ref={ref} {...props} tabIndex={scrolls ? 0 : undefined} />;
}
