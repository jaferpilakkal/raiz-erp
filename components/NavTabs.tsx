"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LinkPending } from "@/components/LinkPending";

/** A null href draws the tab without a link: a step that is not open yet. */
export function NavTabs({ tabs }: { tabs: [href: string | null, label: string][] }) {
  const path = usePathname();
  return (
    <nav className="mb-4 flex flex-wrap gap-1 border-b text-sm">
      {tabs.map(([href, label]) =>
        href ? (
          <Link
            prefetch={false}
            key={label}
            href={href}
            aria-current={path === href ? "page" : undefined}
            className="-mb-px border-b-2 border-transparent px-3 py-2 aria-[current=page]:border-primary aria-[current=page]:font-medium"
          >
            {label}
            <LinkPending />
          </Link>
        ) : (
          <span key={label} aria-disabled="true" className="px-3 py-2 text-neutral-400">
            {label}
          </span>
        ),
      )}
    </nav>
  );
}
