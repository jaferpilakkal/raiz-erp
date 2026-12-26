"use client";

import { Bus, CalendarDays, House, Megaphone, Wallet } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

/**
 * The parent's menu (P2): only pages that exist. `under` are the pages that belong to an entry. Below `lg` it stands at
 * the foot of the screen, under the thumb.
 */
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
    <nav
      aria-label="Menu"
      data-tabs=""
      className="border-border max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-30 max-lg:border-t max-lg:bg-card max-lg:pb-(--inset-bottom) lg:border-b"
    >
      <ul className="mx-auto flex max-w-[900px] px-1 lg:px-4">
        {ITEMS.map(({ href, under, label, icon: Icon }) => {
          const current = path === href ? "page" : under.some((u) => path.startsWith(u)) ? true : undefined;
          return (
            <li key={href} className="min-w-0 flex-auto lg:flex-none">
              <Link
                href={href}
                aria-current={current}
                className="group/tab flex min-h-14 min-w-11 flex-col items-center justify-center gap-1 rounded-md px-1 text-xs leading-none text-muted-foreground aria-[current]:font-semibold aria-[current]:text-primary max-lg:active:bg-accent lg:flex-row lg:gap-2 lg:rounded-none lg:border-b-3 lg:border-transparent lg:px-3 lg:text-sm lg:aria-[current]:border-primary lg:aria-[current]:text-brand-deep"
              >
                <span className="max-lg:rounded-full max-lg:px-4 max-lg:py-1 max-lg:group-aria-[current]/tab:bg-accent">
                  <Icon aria-hidden="true" className="size-6 lg:size-5" />
                </span>
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
