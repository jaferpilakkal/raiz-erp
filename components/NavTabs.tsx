"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function NavTabs({ tabs }: { tabs: [href: string, label: string][] }) {
  const path = usePathname();
  return (
    <nav className="mb-4 flex gap-1 border-b text-sm">
      {tabs.map(([href, label]) => (
        <Link
          key={href}
          href={href}
          aria-current={path === href ? "page" : undefined}
          className="-mb-px border-b-2 border-transparent px-3 py-2 aria-[current=page]:border-black aria-[current=page]:font-medium"
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
