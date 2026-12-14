"use client";

import {
  Banknote,
  BookText,
  CalendarCheck,
  CalendarOff,
  CalendarRange,
  ChartColumn,
  ChevronsUpDown,
  CirclePlus,
  Gauge,
  GraduationCap,
  HandCoins,
  Hourglass,
  Inbox,
  Landmark,
  LayoutDashboard,
  ListChecks,
  ListPlus,
  type LucideIcon,
  Menu,
  Receipt,
  Rows3,
  Scale,
  Settings,
  SlidersHorizontal,
  Table2,
  Undo2,
  Users,
  Wallet,
  X,
  ClipboardCheck,
  TriangleAlert,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { LinkPending } from "@/components/LinkPending";
import { Ribbon } from "@/components/Ribbon";

// one icon per link (docs/design-system.md → Icons); the layout is a server component, so it names the icon
const ICONS = {
  dashboard: LayoutDashboard,
  submissions: Inbox,
  allocation: ListChecks,
  divisions: Rows3,
  students: GraduationCap,
  "fee-accounts": Wallet,
  payments: Receipt,
  "refund-requests": Undo2,
  accounts: Gauge,
  "accounts-add": CirclePlus,
  "accounts-entries": BookText,
  "accounts-day-close": CalendarCheck,
  "accounts-on-its-way": Hourglass,
  "accounts-owed": Scale,
  "accounts-money": Landmark,
  "accounts-month": CalendarRange,
  "accounts-reports": ChartColumn,
  "accounts-setup": SlidersHorizontal,
  "hr-staff": Users,
  "hr-leave": CalendarOff,
  "hr-salaries": Banknote,
  "hr-advances": HandCoins,
  "hr-appraisals": ClipboardCheck,
  "hr-warnings": TriangleAlert,
  "hr-setup": ListPlus,
  masters: Settings,
  "fee-structure": Table2,
} satisfies Record<string, LucideIcon>;

export type NavIcon = keyof typeof ICONS;

/** A sidebar link; links of one `group` sit together under its heading (Admissions, Academics, Finance, Accounts, HR, Settings). */
/** `count` is what waits behind the link (pending refund requests); nothing is drawn for 0. */
export type NavLink = { href: string; label: string; icon: NavIcon; group?: string; count?: number };

/**
 * The staff frame's sidebar (docs/design-system.md → App shell): deep purple, the logo with its green mark, the
 * links the role may use, the ribbon, and who is signed in. Below `lg` it folds into a top bar with a Menu button.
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
  // a form is opened from Submissions, so its pages are part of it
  const path = usePathname().replace(/^\/applications(?=\/)/, "/submissions");
  const [open, setOpen] = useState(false);
  const nav = useRef<HTMLElement>(null);
  // a menu longer than the window opens at the page one is on
  useEffect(() => {
    // a block body: newer browsers return a promise here, which React would take for a cleanup
    nav.current?.querySelector("[aria-current=page]")?.scrollIntoView({ block: "nearest" });
  }, [path]);
  // the longest matching link is the current one, so /masters/fees marks Fees, not Masters
  const current = links
    .filter((l) => path === l.href || path.startsWith(`${l.href}/`))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;

  return (
    <aside className="bg-sidebar text-sidebar-foreground [--ring:var(--sidebar-ring)] lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col lg:overflow-y-auto lg:gap-6 lg:px-3 lg:pt-5 lg:pb-3">
      <div className="flex items-center justify-between gap-3 px-4 max-lg:py-3 lg:px-2">
        <Link prefetch={false} href="/dashboard" className="rounded-md">
          <Image src="/brand/logo-deep.png" alt="Raiz Learning Centre" width={126} height={42} priority />
          <LinkPending />
        </Link>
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
          {links.map((l, i) => {
            const Icon = ICONS[l.icon];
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
                  className="group/link flex min-h-9 items-center gap-3 rounded-lg px-3 py-1 text-sm text-sidebar-foreground transition-colors hover:bg-sidebar-accent hover:text-white aria-[current=page]:bg-primary aria-[current=page]:font-semibold aria-[current=page]:text-white max-lg:min-h-11"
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

/** Who is signed in: name and role (they wrap, never cut off); the button opens a small menu holding Sign out. */
function AccountMenu({ name, role, signOut }: { name: string; role: string; signOut: ReactNode }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      trigger.current?.focus();
    };
    const onDown = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
    };
  }, [open]);

  return (
    <div
      ref={box}
      className="relative text-sm max-lg:border-t max-lg:border-sidebar-border max-lg:pt-4"
      onBlur={(e) => {
        if (!box.current?.contains(e.relatedTarget as Node | null)) setOpen(false); // Tab out of the menu folds it
      }}
    >
      <button
        ref={trigger}
        type="button"
        data-testid="account-menu"
        aria-expanded={open}
        aria-controls="account-menu"
        onClick={() => setOpen(!open)}
        className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-sidebar-accent"
      >
        <span
          aria-hidden="true"
          className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-yellow text-xs font-semibold text-brand-deep"
        >
          {initials(name)}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block [overflow-wrap:anywhere] font-semibold text-white">{name}</span>
          <span className="block text-xs">{role}</span>
        </span>
        <ChevronsUpDown aria-hidden="true" className="size-4 shrink-0" />
      </button>
      <div
        id="account-menu"
        hidden={!open}
        className="absolute inset-x-0 bottom-full mb-2 rounded-lg border border-sidebar-border bg-sidebar p-4 shadow-[var(--shadow-menu)]" // design-scale: allow the account menu floats
      >
        {signOut}
      </div>
    </div>
  );
}
