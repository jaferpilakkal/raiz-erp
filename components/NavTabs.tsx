"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LinkPending } from "@/components/LinkPending";

/** One tab of a row of tabs (docs/design-system.md → Tabs); the current one carries `aria-current="page"`. */
export const TAB =
  "-mb-px inline-flex items-center gap-1.5 border-b-[3px] border-transparent px-3.5 py-2.5 font-medium whitespace-nowrap text-muted-foreground hover:text-foreground aria-[current=page]:border-primary aria-[current=page]:text-foreground";
export const TAB_ROW = "flex gap-1 overflow-x-auto border-b text-sm";
// a step not open yet is an inactive control, which WCAG 1.4.3 exempts from the contrast minimum
const INACTIVE = "px-3.5 py-2.5 font-medium whitespace-nowrap text-neutral-400"; // design-colours: allow

/** A null href draws the tab without a link: a step that is not open yet. */
export function NavTabs({ tabs }: { tabs: [href: string | null, label: string][] }) {
  const path = usePathname();
  return (
    <nav className={`mb-5 ${TAB_ROW}`}>
      {tabs.map(([href, label]) =>
        href ? (
          <Link
            prefetch={false}
            key={label}
            href={href}
            aria-current={path === href ? "page" : undefined}
            className={TAB}
          >
            {label}
            <LinkPending />
          </Link>
        ) : (
          <span key={label} aria-disabled="true" className={INACTIVE}>
            {label}
          </span>
        ),
      )}
    </nav>
  );
}
