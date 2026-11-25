"use client";

import { Menu, X } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment, useState, type ReactNode } from "react";
import { LinkPending } from "@/components/LinkPending";

/** A sidebar link; links of one `group` sit together under its heading (a portal's pages, e.g. Fee collection). */
export type NavLink = { href: string; label: string; group?: string };

/**
 * The staff frame's sidebar (docs/design-system.md → App shell): deep purple, the white logo, the links the role may
 * use, and who is signed in. Below `lg` it folds into a top bar with a Menu button.
 */
export function StaffNav({
  links,
  name,
  role,
  signOut,
}: {
  links: NavLink[];
  name: string;
  role: string;
  signOut: ReactNode;
}) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  // the longest matching link is the current one, so /masters/fees marks Fees, not Masters
  const current = links
    .filter((l) => path === l.href || path.startsWith(`${l.href}/`))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;

  return (
    <aside className="bg-sidebar text-sidebar-foreground [--ring:var(--sidebar-ring)] lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col lg:gap-8 lg:px-4 lg:py-6">
      <div className="flex items-center justify-between gap-3 px-4 py-3 lg:px-2 lg:py-0">
        <Link prefetch={false} href="/dashboard" className="rounded-md">
          <Image src="/brand/logo-white.png" alt="Raiz Learning Centre" width={120} height={40} priority />
          <LinkPending />
        </Link>
        <button
          type="button"
          aria-expanded={open}
          aria-controls="staff-menu"
          onClick={() => setOpen(!open)}
          className="inline-flex items-center gap-2 rounded-lg border border-sidebar-border px-3 py-2 text-sm font-medium lg:hidden"
        >
          {open ? <X aria-hidden="true" className="size-4" /> : <Menu aria-hidden="true" className="size-4" />}
          Menu
        </button>
      </div>
      <div
        id="staff-menu"
        className={`${open ? "flex" : "hidden"} flex-col gap-6 px-4 pb-4 lg:flex lg:flex-1 lg:px-0 lg:pb-0`}
      >
        <nav aria-label="Main" className="flex flex-col gap-1">
          {links.map((l, i) => (
            <Fragment key={l.href}>
              {l.group && l.group !== links[i - 1]?.group && (
                <p className="mt-4 px-3 pb-1 text-xs first:mt-0 font-semibold tracking-wide text-sidebar-foreground uppercase">
                  {l.group}
                </p>
              )}
              <Link
                prefetch={false}
                href={l.href}
                onClick={() => setOpen(false)}
                aria-label={l.group ? `${l.group}: ${l.label}` : undefined} // two links may share a label
                aria-current={l.href === current ? "page" : undefined}
                className="rounded-lg px-3 py-2.5 text-sm font-medium text-sidebar-foreground hover:bg-sidebar-accent aria-[current=page]:bg-sidebar-accent aria-[current=page]:text-sidebar-accent-foreground aria-[current=page]:shadow-[inset_3px_0_0_var(--color-brand-yellow)]"
              >
                {l.label}
                <LinkPending />
              </Link>
            </Fragment>
          ))}
        </nav>
        <div className="mt-auto flex flex-col gap-3 border-t border-sidebar-border pt-4 text-sm">
          <div className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-yellow text-xs font-semibold text-brand-deep"
            >
              {initials(name)}
            </span>
            <span className="min-w-0">
              <span className="block truncate font-medium text-white">{name}</span>
              <span className="block truncate text-xs">{role}</span>
            </span>
          </div>
          {signOut}
        </div>
      </div>
    </aside>
  );
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
