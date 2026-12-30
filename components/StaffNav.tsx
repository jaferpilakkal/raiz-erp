"use client";

import { ChevronLeft, ChevronsUpDown, Menu, type LucideIcon } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { InstallApp } from "@/components/InstallApp";
import { LinkPending } from "@/components/LinkPending";
import { NAV_ICONS } from "@/components/nav-icons";
import { Ribbon } from "@/components/Ribbon";
import { useFold } from "@/components/use-fold";
import { initials } from "@/lib/format";
import { ME_LINK, MENU_PAGE, MY_KEY, currentLink, portalOf, realPortals, type Portal } from "@/lib/portals";

const LINK =
  "group/link flex min-h-9 items-center gap-3 rounded-lg px-3 py-1 text-sm text-sidebar-foreground transition-colors hover:bg-sidebar-accent hover:text-white aria-[current=page]:bg-primary aria-[current=page]:font-semibold aria-[current=page]:text-white";
// below `lg` the links are tiles of a light sheet: the icon in a soft square over its name
const TILE =
  "max-lg:relative max-lg:flex-col max-lg:justify-start max-lg:gap-2 max-lg:p-2 max-lg:text-center max-lg:leading-5 max-lg:text-foreground max-lg:hover:bg-transparent max-lg:hover:text-foreground max-lg:active:opacity-70 max-lg:aria-[current=page]:bg-transparent max-lg:aria-[current=page]:text-primary";
const TILE_ICON =
  "contents max-lg:grid max-lg:size-14 max-lg:place-items-center max-lg:rounded-lg max-lg:bg-secondary max-lg:text-primary max-lg:group-aria-[current=page]/link:bg-primary max-lg:group-aria-[current=page]/link:text-white";

/**
 * The staff frame's sidebar (docs/design-system.md → App shell; ADR-052): deep purple, the logo with its green mark,
 * "All portals" for a login with more than one, the name of the portal one is in, only that portal's links, My page
 * under Me, the ribbon, and who is signed in. The bell stands beside the logo at every width. `portals` are the login's
 * own, from `portalsOf`; `home` is where the login lands.
 * Below `lg` it is an app's frame (ADR-062): a bar that stays at the top with the logo, the bell and who is signed in,
 * and one at the foot with the portal's first three links and Menu, which opens the whole list over the page, as tiles
 * on a sheet (ADR-064).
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
  const { open, setOpen, box, trigger, onBlur } = useFold();
  // the portal shown last: Students and My page, which more than one menu lists, stay in the portal one came from.
  // shortcut: a reload forgets it and shows the first portal that lists the page; a cookie if that is ever minded.
  const [last, setLast] = useState<string>();
  const portal = portalOf(path, portals, last);
  if (portal && portal.key !== last) setLast(portal.key);
  const many = realPortals(portals).length > 1;
  const links = [...(portal?.links ?? []), ...(portals.some((p) => p.key === MY_KEY) ? [ME_LINK] : [])];
  const current = currentLink(path, links);
  const tabs = links.slice(0, 3);
  const behind = links.slice(3);
  const waiting = behind.reduce((sum, l) => sum + (l.count ?? 0), 0);
  const nav = useRef<HTMLElement>(null);
  // a menu longer than the window opens at the page one is on
  useEffect(() => {
    // a block body: newer browsers return a promise here, which React would take for a cleanup
    nav.current?.querySelector("[aria-current=page]")?.scrollIntoView({ block: "nearest" });
  }, [path]);

  return (
    <>
      <aside
        ref={box}
        onBlur={onBlur}
        data-topbar=""
        className="bg-sidebar text-sidebar-foreground [--ring:var(--sidebar-ring)] max-lg:sticky max-lg:top-(--inset-top) max-lg:z-30 max-lg:flex max-lg:h-14 max-lg:items-center max-lg:gap-1 max-lg:px-4 lg:sticky lg:top-(--inset-top) lg:z-20 lg:flex lg:h-[calc(100vh-var(--inset-top))] lg:flex-col lg:overflow-y-auto lg:gap-6 lg:px-3 lg:pt-5 lg:pb-3 print:hidden"
      >
        <div className="flex items-center gap-3 max-lg:flex-1 lg:px-2">
          <Link prefetch={false} href={home} data-logo="" className="mr-auto rounded-md">
            <Image
              src="/brand/logo-deep.png"
              alt="Raiz Learning Centre"
              width={126}
              height={42}
              priority
              className="max-lg:h-9 max-lg:w-auto"
            />
            <LinkPending />
          </Link>
          {bell}
        </div>
        <div
          id="staff-menu"
          className={`${open ? "flex" : "hidden"} flex-col gap-4 max-lg:fixed max-lg:inset-x-0 max-lg:bottom-(--tabs) max-lg:max-h-[calc(100dvh-var(--bar)-var(--tabs)-2rem)] max-lg:animate-in max-lg:overflow-y-auto max-lg:overscroll-contain max-lg:rounded-t-lg max-lg:bg-card max-lg:p-4 max-lg:slide-in-from-bottom-8 max-lg:[--ring:var(--primary)] lg:flex lg:flex-1`}
        >
          <nav
            ref={nav}
            aria-label="Main"
            className="flex flex-col gap-1 max-lg:mx-auto max-lg:grid max-lg:w-full max-lg:max-w-xl max-lg:grid-cols-3 max-lg:gap-x-2 max-lg:gap-y-3 sm:max-lg:grid-cols-4"
          >
            {many && (
              <Link
                prefetch={false}
                href={MENU_PAGE}
                onClick={() => setOpen(false)}
                className={`${LINK} max-lg:order-first max-lg:col-span-full max-lg:min-h-11 max-lg:justify-self-start max-lg:px-2 max-lg:font-semibold max-lg:text-primary max-lg:hover:bg-transparent max-lg:hover:text-primary`}
              >
                <ChevronLeft aria-hidden="true" className="size-4 shrink-0" />
                All portals
                <LinkPending />
              </Link>
            )}
            {portal && portal.key !== MY_KEY && (
              <p
                className="mt-2 mb-1 px-3 text-base font-semibold text-white max-lg:col-span-full max-lg:my-0 max-lg:px-2 max-lg:text-xl max-lg:text-brand-deep"
                data-testid="portal-name"
              >
                {portal.name}
              </p>
            )}
            {links.map((l, i) => {
              const Icon = NAV_ICONS[l.icon];
              return (
                <Fragment key={l.href}>
                  {l.group && l.group !== links[i - 1]?.group && (
                    <p className="mt-4 mb-1 px-3 text-xs text-sidebar-foreground first:mt-0 max-lg:col-span-full max-lg:mt-2 max-lg:mb-0 max-lg:px-2 max-lg:font-semibold max-lg:text-muted-foreground">
                      {l.group}
                    </p>
                  )}
                  <Link
                    prefetch={false}
                    href={l.href}
                    onClick={() => setOpen(false)}
                    aria-current={l.href === current ? "page" : undefined}
                    className={`${LINK} ${TILE}`}
                  >
                    <span className={TILE_ICON}>
                      <Icon
                        aria-hidden="true"
                        className="size-4 shrink-0 max-lg:size-6 lg:group-aria-[current=page]/link:text-sidebar-primary"
                      />
                    </span>
                    {l.label}
                    {!!l.count && (
                      <span
                        className="ml-auto rounded-full bg-sidebar-primary px-2 text-xs font-semibold text-sidebar-primary-foreground max-lg:absolute max-lg:top-0 max-lg:left-1/2 max-lg:ml-4"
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
          <Ribbon thin className="mt-auto h-7 shrink-0 max-lg:hidden lg:-mx-3 lg:-mb-2 lg:w-[calc(100%+1.5rem)]" />
        </div>
        <AccountMenu name={name} role={role} signOut={signOut} />
        <nav
          aria-label="Shortcuts"
          data-tabs=""
          className="fixed inset-x-0 bottom-0 flex border-t bg-card px-1 pb-(--inset-bottom) [--ring:var(--primary)] lg:hidden"
        >
          {tabs.map((l) => (
            <Link
              key={l.href}
              prefetch={false}
              href={l.href}
              onClick={() => setOpen(false)}
              aria-current={l.href === current ? "page" : undefined}
              className={TAB}
            >
              <TabIcon icon={NAV_ICONS[l.icon]} count={l.count} />
              <span className="max-w-full truncate leading-4">{l.label}</span>
              <LinkPending />
            </Link>
          ))}
          <button
            ref={trigger}
            type="button"
            aria-expanded={open}
            aria-controls="staff-menu"
            aria-current={behind.some((l) => l.href === current) || undefined}
            onClick={() => setOpen(!open)}
            className={TAB}
          >
            <TabIcon icon={Menu} count={waiting} />
            <span className="leading-4">Menu</span>
          </button>
        </nav>
      </aside>
      {open && (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-20 animate-in bg-foreground/40 fade-in-0 lg:hidden"
          onClick={() => setOpen(false)}
        />
      )}
    </>
  );
}

const TAB =
  "group/tab flex min-h-14 min-w-0 flex-auto flex-col items-center justify-center gap-0.5 rounded-md px-1 text-center text-xs text-muted-foreground active:bg-accent aria-[current]:font-semibold aria-[current]:text-primary aria-expanded:text-primary"; // design-scale: allow the icon and its name are one shape

function TabIcon({ icon: Icon, count }: { icon: LucideIcon; count?: number }) {
  return (
    <span className="relative rounded-full px-4 py-1 group-aria-[current]/tab:bg-accent">
      <Icon aria-hidden="true" className="size-6" />
      {!!count && (
        <span className="absolute -top-1 left-8 rounded-full bg-sidebar-primary px-1 text-xs leading-4 font-semibold text-sidebar-primary-foreground tabular-nums">
          {count}
          <span className="sr-only"> waiting</span>
        </span>
      )}
    </span>
  );
}

/**
 * Who is signed in: name and role (they wrap, never cut off); the button opens a small menu holding Sign out. In the
 * sidebar the menu opens upwards. On a bar (the menu page's, and below `lg` every page's) it opens downwards and a
 * phone shows the initials alone, with the name and role in the menu.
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
    <div ref={box} className="relative text-sm" onBlur={onBlur}>
      <button
        ref={trigger}
        type="button"
        data-testid="account-menu"
        aria-expanded={open}
        aria-controls="account-menu"
        onClick={() => setOpen(!open)}
        className={`flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-sidebar-accent ${bar ? "" : "max-lg:-mr-2"}`}
      >
        <span
          aria-hidden="true"
          className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-yellow text-xs font-semibold text-brand-deep"
        >
          {initials(name)}
        </span>
        <span className={`min-w-0 flex-1 ${bar ? "max-sm:sr-only" : "max-lg:sr-only"}`}>
          <span className="block [overflow-wrap:anywhere] font-semibold text-white">{name}</span>
          <span className="block text-xs">{role}</span>
        </span>
        <ChevronsUpDown aria-hidden="true" className={`size-4 shrink-0 ${bar ? "max-sm:hidden" : "max-lg:hidden"}`} />
      </button>
      <div
        id="account-menu"
        hidden={!open}
        className={`absolute z-20 rounded-lg border border-sidebar-border bg-sidebar p-4 shadow-[var(--shadow-menu)] ${bar ? "top-full right-0 mt-2 min-w-56" : "max-lg:top-full max-lg:right-0 max-lg:mt-2 max-lg:min-w-56 lg:inset-x-0 lg:bottom-full lg:mb-2"}`} // design-scale: allow the account menu floats
      >
        <p className={`mb-3 border-b border-sidebar-border pb-3 ${bar ? "sm:hidden" : "lg:hidden"}`}>
          <span className="block font-semibold text-white">{name}</span>
          <span className="text-xs">{role}</span>
        </p>
        <InstallApp className="mb-3" />
        {signOut}
      </div>
    </div>
  );
}
