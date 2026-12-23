"use client";

import { Bus, CalendarDays, House, Megaphone, Wallet } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

/** The parent's menu (P2): only pages that exist. `under` are the pages that belong to an entry. */
const ITEMS = [
  { href: "/family", under: ["/family/children/"], label: "Home", icon: House },
  { href: "/family/fees", under: ["/family/fees/", "/family/pay"], label: "Fees", icon: Wallet },
  { href: "/family/leave", under: ["/family/leave/"], label: "Leave", icon: CalendarDays },
  { href: "/family/transport", under: ["/family/transport/"], label: "Transport", icon: Bus },
  { href: "/family/circulars", under: ["/family/circulars/"], label: "Circulars", icon: Megaphone },
];

export function FamilyNav() {
  const path = usePathname();
  return (
    <nav aria-label="Menu" className="border-b border-border">
      <ul className="mx-auto flex max-w-[900px] px-2 sm:px-4">
        {ITEMS.map(({ href, under, label, icon: Icon }) => {
          const current = path === href ? "page" : under.some((u) => path.startsWith(u)) ? true : undefined;
          return (
            <li key={href} className="flex-1 sm:flex-none">
              <Link
                href={href}
                aria-current={current}
                className="flex min-h-14 min-w-11 flex-col items-center justify-center gap-1 border-b-3 border-transparent px-1 sm:px-3 text-xs text-muted-foreground aria-[current]:border-primary aria-[current]:font-semibold aria-[current]:text-brand-deep sm:flex-row sm:gap-2 sm:text-sm"
              >
                <Icon aria-hidden="true" className="size-5" />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
