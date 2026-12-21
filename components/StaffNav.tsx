"use client";

import { ChevronLeft, ChevronsUpDown, Menu, X } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { LinkPending } from "@/components/LinkPending";
import { NAV_ICONS } from "@/components/nav-icons";
import { Ribbon } from "@/components/Ribbon";
import { useFold } from "@/components/use-fold";
import { ME_LINK, MENU_PAGE, MY_KEY, currentLink, portalOf, realPortals, type Portal } from "@/lib/portals";

const LINK =
  "group/link flex min-h-9 items-center gap-3 rounded-lg px-3 py-1 text-sm text-sidebar-foreground transition-colors hover:bg-sidebar-accent hover:text-white aria-[current=page]:bg-primary aria-[current=page]:font-semibold aria-[current=page]:text-white max-lg:min-h-11";

/**
 * The staff frame's sidebar (docs/design-system.md → App shell; ADR-052): deep purple, the logo with its green mark,
 * "All portals" for a login with more than one, the name of the portal one is in, only that portal's links, My page
 * under Me, the ribbon, and who is signed in. Below `lg` it folds into a top bar with a Menu button. The bell stands
 * beside the logo at every width. `portals` are the login's own, from `portalsOf`; `home` is where the login lands.
 */
export function StaffNav({
  portals,
  home,
  bell,
  name,
  role,
  signOut,
}: {
  portals: Portal[];
  home: string;
  bell: ReactNode;
  name: string;
  role: string;
  signOut: ReactNode;
}) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  // the portal shown last: Students and My page, which more than one menu lists, stay in the portal one came from.
  // shortcut: a reload forgets it and shows the first portal that lists the page; a cookie if that is ever minded.
  const [last, setLast] = useState<string>();
  const portal = portalOf(path, portals, last);
  if (portal && portal.key !== last) setLast(portal.key);
  const many = realPortals(portals).length > 1;
  const links = [...(portal?.links ?? []), ...(portals.some((p) => p.key === MY_KEY) ? [ME_LINK] : [])];
  const current = currentLink(path, links);
  const nav = useRef<HTMLElement>(null);
  // a menu longer than the window opens at the page one is on
  useEffect(() => {
    // a block body: newer browsers return a promise here, which React would take for a cleanup
    nav.current?.querySelector("[aria-current=page]")?.scrollIntoView({ block: "nearest" });
  }, [path]);

  return (
    <aside className="bg-sidebar text-sidebar-foreground [--ring:var(--sidebar-ring)] lg:sticky lg:top-0 lg:z-20 lg:flex lg:h-screen lg:flex-col lg:overflow-y-auto lg:gap-6 lg:px-3 lg:pt-5 lg:pb-3">
      <div className="relative flex items-center gap-3 px-4 max-lg:py-3 lg:px-2">
        <Link prefetch={false} href={home} className="mr-auto rounded-md">
          <Image src="/brand/logo-deep.png" alt="Raiz Learning Centre" width={126} height={42} priority />
          <LinkPending />
        </Link>
        {bell}
        <button
          type="button"
          aria-expanded={open}
          aria-controls="staff-menu"
          onClick={() => setOpen(!open)}
          className="inline-flex items-center gap-2 rounded-lg border border-sidebar-border px-3 py-2 text-sm font-semibold lg:hidden"
        >
          {open ? <X aria-hidden="true" className="size-4" /> : <Menu aria-hidden="true" className="size-4" />}
          Menu
        </button>
      </div>
      <div id="staff-menu" className={`${open ? "flex" : "hidden"} flex-col gap-4 max-lg:p-4 lg:flex lg:flex-1`}>
        <nav ref={nav} aria-label="Main" className="flex flex-col gap-1">
          {many && (
            <Link prefetch={false} href={MENU_PAGE} onClick={() => setOpen(false)} className={LINK}>
              <ChevronLeft aria-hidden="true" className="size-4 shrink-0" />
              All portals
              <LinkPending />
            </Link>
          )}
          {portal && portal.key !== MY_KEY && (
            <p className="mt-2 mb-1 px-3 text-base font-semibold text-white" data-testid="portal-name">
              {portal.name}
            </p>
          )}
          {links.map((l, i) => {
            const Icon = NAV_ICONS[l.icon];
            return (
              <Fragment key={l.href}>
                {l.group && l.group !== links[i - 1]?.group && (
                  <p className="mt-4 mb-1 px-3 text-xs text-sidebar-foreground first:mt-0">{l.group}</p>
                )}
                <Link
                  prefetch={false}
                  href={l.href}
                  onClick={() => setOpen(false)}
                  aria-current={l.href === current ? "page" : undefined}
                  className={LINK}
                >
                  <Icon
                    aria-hidden="true"
                    className="size-4 shrink-0 group-aria-[current=page]/link:text-sidebar-primary"
                  />
                  {l.label}
                  {!!l.count && (
                    <span
                      className="ml-auto rounded-full bg-sidebar-primary px-2 text-xs font-semibold text-sidebar-primary-foreground"
                      data-testid="nav-count"
                    >
                      {l.count}
                      <span className="sr-only"> waiting</span>
                    </span>
                  )}
                  <LinkPending />
                </Link>
              </Fragment>
            );
          })}
        </nav>
        <Ribbon thin className="mt-auto h-7 shrink-0 max-lg:hidden lg:-mx-3 lg:w-[calc(100%+1.5rem)]" />
        <AccountMenu name={name} role={role} signOut={signOut} />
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

/**
 * Who is signed in: name and role (they wrap, never cut off); the button opens a small menu holding Sign out. In the
 * sidebar the menu opens upwards; `bar` is the menu page's top bar, where it opens downwards and a phone shows the
 * initials alone.
 */
export function AccountMenu({
  name,
  role,
  signOut,
  bar = false,
}: {
  name: string;
  role: string;
  signOut: ReactNode;
  bar?: boolean;
}) {
  const { open, setOpen, box, trigger, onBlur } = useFold();
  return (
    <div
      ref={box}
      className={`relative text-sm ${bar ? "" : "max-lg:border-t max-lg:border-sidebar-border max-lg:pt-4"}`}
      onBlur={onBlur}
    >
      <button
        ref={trigger}
        type="button"
        data-testid="account-menu"
        aria-expanded={open}
        aria-controls="account-menu"
        aria-label={bar ? `${name}, ${role}` : undefined}
        onClick={() => setOpen(!open)}
        className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-sidebar-accent"
      >
        <span
          aria-hidden="true"
          className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-yellow text-xs font-semibold text-brand-deep"
        >
          {initials(name)}
        </span>
        <span className={`min-w-0 flex-1 ${bar ? "max-sm:hidden" : ""}`}>
          <span className="block [overflow-wrap:anywhere] font-semibold text-white">{name}</span>
          <span className="block text-xs">{role}</span>
        </span>
        <ChevronsUpDown aria-hidden="true" className={`size-4 shrink-0 ${bar ? "max-sm:hidden" : ""}`} />
      </button>
      <div
        id="account-menu"
        hidden={!open}
        className={`absolute z-20 rounded-lg border border-sidebar-border bg-sidebar p-4 shadow-[var(--shadow-menu)] ${bar ? "top-full right-0 mt-2 min-w-48" : "inset-x-0 bottom-full mb-2"}`} // design-scale: allow the account menu floats
      >
        {signOut}
      </div>
    </div>
  );
}
