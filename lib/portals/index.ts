import { may, type Action, type AuthUser } from "@/lib/authz";

/**
 * The portals, their tiles and their menus (ADR-052; `docs/wireframes/raiz-portal-menu-wireframe.html` N0, N4). One
 * table, no I/O: it reads the permission table and nothing else. The staff frame, the menu page and the tests read it;
 * a new portal adds one entry, a new page one link.
 */

type Has = (action: Action) => boolean;
/** A number a link shows: what waits behind it. `lib/db/menu.ts` counts them. */
export type CountKey =
  "refunds" | "leaveRequests" | "unassigned" | "transportRequests" | "familyRequests" | "toMatch" | "notAnswered";
export type Counts = Partial<Record<CountKey, number>>;

/** Every icon a link or a tile names; the sidebar keeps one drawing for each (`components/StaffNav.tsx`). */
export type NavIcon =
  | "dashboard"
  | "my"
  | "submissions"
  | "allocation"
  | "divisions"
  | "re-registration"
  | "students"
  | "families"
  | "teachers"
  | "circulars"
  | "fee-accounts"
  | "payments"
  | "refund-requests"
  | "requests"
  | "live-map"
  | "accounts"
  | "accounts-add"
  | "accounts-entries"
  | "accounts-day-close"
  | "accounts-on-its-way"
  | "accounts-owed"
  | "accounts-money"
  | "accounts-month"
  | "accounts-reports"
  | "accounts-setup"
  | "hr"
  | "hr-staff"
  | "hr-leave"
  | "hr-salaries"
  | "hr-advances"
  | "hr-appraisals"
  | "hr-warnings"
  | "hr-setup"
  | "buses"
  | "routes"
  | "class"
  | "absences"
  | "report-cards"
  | "masters"
  | "fee-structure";

type LinkDef = {
  href: string;
  label: string;
  icon: NavIcon;
  /** the heading it sits under inside its portal */
  group?: string;
  when: (has: Has) => boolean;
  count?: CountKey;
};
type PortalDef = {
  key: string;
  name: string;
  /** the line under the name on the tile */
  line: string;
  icon: NavIcon;
  /** The tile is there for whoever may open one of the portal's own pages. A page that another portal lends
   *  (Students, the "From HR" lines) never makes a tile, so this is not "any link". */
  open: (has: Has) => boolean;
  links: readonly LinkDef[];
};

/**
 * The three dashboards the one shared Dashboard became (N5): each the first page of its portal, at an address no other
 * portal lists, opened by that portal's own right.
 */
export const DASHBOARDS = {
  admission: { href: "/dashboard/admission", portal: "Admission", right: "application.review" },
  academics: { href: "/dashboard/academics", portal: "Academics", right: "enrolment.allocate" },
  fees: { href: "/dashboard/fees", portal: "Fee collection", right: "fee.read" },
} as const satisfies Record<string, { href: string; portal: string; right: Action }>;
export type DashboardKey = keyof typeof DASHBOARDS;
const dashboard = (key: DashboardKey): LinkDef => ({
  href: DASHBOARDS[key].href,
  label: "Dashboard",
  icon: "dashboard",
  when: (has) => has(DASHBOARDS[key].right),
});

// "From HR": one page of HR's, listed for the one role that has no HR tile (N2, N8)
const noHrTile = (has: Has) => !has("hr.read");
const accounts = (href: string, label: string, icon: NavIcon): LinkDef => ({
  href,
  label,
  icon,
  when: (has) => has("accounts.use"),
});
const hr = (href: string, label: string, icon: NavIcon, when: LinkDef["when"] = (has) => has("hr.read")): LinkDef => ({
  href,
  label,
  icon,
  when,
});

/** In tile order, the same for everyone (N1). */
const PORTALS: readonly PortalDef[] = [
  {
    key: "admission",
    name: "Admission",
    line: "Forms, approval, letters",
    icon: "submissions",
    open: (has) => has("application.review"),
    links: [
      dashboard("admission"),
      { href: "/submissions", label: "Submissions", icon: "submissions", when: (has) => has("application.review") },
      {
        href: "/re-registration",
        label: "Re-registration",
        icon: "re-registration",
        when: (has) => has("rereg.manage"),
        count: "notAnswered",
      },
      { href: "/students", label: "Students", icon: "students", when: (has) => has("student.unlock.details") },
      {
        href: "/families",
        label: "Families",
        icon: "families",
        when: (has) => has("family.manage"),
        count: "familyRequests",
      },
    ],
  },
  {
    key: "academics",
    name: "Academics",
    line: "Classes, students, teachers",
    icon: "students",
    open: (has) => has("enrolment.allocate") || has("division.manage"),
    links: [
      dashboard("academics"),
      {
        href: "/allocate",
        label: "Allocation",
        icon: "allocation",
        group: "Classes",
        when: (has) => has("enrolment.allocate"),
      },
      {
        href: "/divisions",
        label: "Divisions",
        icon: "divisions",
        group: "Classes",
        when: (has) => has("division.manage"),
      },
      {
        href: "/re-registration/grades",
        label: "Re-registration",
        icon: "re-registration",
        group: "Classes",
        when: (has) => has("rereg.stays"),
      },
      {
        href: "/students",
        label: "Students",
        icon: "students",
        group: "Classes",
        when: (has) => has("student.unlock.details"),
      },
      {
        href: "/teachers",
        label: "Teachers",
        icon: "teachers",
        group: "Teachers",
        when: (has) => has("teachers.manage"),
      },
      {
        href: "/teachers/leave",
        label: "Teachers' leave",
        icon: "hr-leave",
        group: "Teachers",
        when: (has) => has("teachers.manage"),
      },
      {
        href: "/teachers/circulars",
        label: "Circulars",
        icon: "circulars",
        group: "Teachers",
        when: (has) => has("circular.post"),
      },
      {
        href: "/leave-requests",
        label: "Leave requests",
        icon: "hr-leave",
        group: "Teachers",
        when: (has) => has("class.cover"),
        count: "leaveRequests",
      },
      {
        href: "/hr/appraisals",
        label: "Appraisals",
        icon: "hr-appraisals",
        group: "From HR",
        when: (has) => has("appraisal.fill") && noHrTile(has),
      },
    ],
  },
  {
    key: "fees",
    name: "Fee collection",
    line: "Fee accounts, payments, receipts",
    icon: "fee-accounts",
    open: (has) => has("fee.read"),
    links: [
      dashboard("fees"),
      { href: "/fee-collection", label: "Fee accounts", icon: "fee-accounts", when: (has) => has("fee.read") },
      {
        href: "/fee-collection/payments",
        label: "Payments",
        icon: "payments",
        when: (has) => has("payment.log"),
        count: "toMatch",
      },
      {
        href: "/fee-collection/refund-requests",
        label: "Refund requests",
        icon: "refund-requests",
        when: (has) => has("fee.refund"),
        count: "refunds",
      },
    ],
  },
  {
    key: "accounts",
    name: "Accounts",
    line: "The books of each institution",
    icon: "accounts-entries",
    open: (has) => has("accounts.use"),
    links: [
      accounts("/accounts", "Dashboard", "accounts"),
      accounts("/accounts/add", "Add", "accounts-add"),
      accounts("/accounts/entries", "Entries", "accounts-entries"),
      accounts("/accounts/day-close", "Day close", "accounts-day-close"),
      accounts("/accounts/on-its-way", "Money on its way", "accounts-on-its-way"),
      accounts("/accounts/owed", "Owed & advances", "accounts-owed"),
      accounts("/accounts/money", "Money accounts", "accounts-money"),
      accounts("/accounts/month-close", "Bank match & month close", "accounts-month"),
      accounts("/accounts/reports", "Reports", "accounts-reports"),
      accounts("/accounts/setup", "Setup & categories", "accounts-setup"),
      {
        href: "/hr/salaries",
        label: "Salaries",
        icon: "hr-salaries",
        group: "From HR",
        when: (has) => has("hr.sheet") && noHrTile(has),
      },
    ],
  },
  {
    key: "hr",
    name: "HR",
    line: "Staff, leave, salaries",
    icon: "hr",
    open: (has) => has("hr.read"),
    links: [
      hr("/hr", "Dashboard", "hr"),
      hr("/hr/staff", "Staff", "hr-staff"),
      hr("/hr/leave", "Leave", "hr-leave"),
      hr("/hr/salaries", "Salaries", "hr-salaries", (has) => has("hr.sheet")),
      hr("/hr/advances", "Advances", "hr-advances"),
      hr("/hr/appraisals", "Appraisals", "hr-appraisals"),
      hr("/hr/warnings", "Warnings", "hr-warnings"),
      hr("/hr/setup", "HR setup", "hr-setup"),
    ],
  },
  {
    key: "transport",
    name: "Transportation",
    line: "Buses, routes, requests",
    icon: "buses",
    open: (has) => has("transport.manage"),
    links: [
      { href: "/transport", label: "Dashboard", icon: "dashboard", when: (has) => has("transport.manage") },
      {
        href: "/transport/students",
        label: "Students",
        icon: "students",
        when: (has) => has("transport.manage"),
        count: "unassigned",
      },
      { href: "/transport/buses", label: "Buses", icon: "buses", when: (has) => has("transport.manage") },
      { href: "/transport/routes", label: "Routes", icon: "routes", when: (has) => has("transport.manage") },
      {
        href: "/transport/requests",
        label: "Requests",
        icon: "requests",
        when: (has) => has("transport.manage"),
        count: "transportRequests",
      },
      { href: "/transport/map", label: "Live map", icon: "live-map", when: (has) => has("transport.manage") },
    ],
  },
  {
    key: "settings",
    name: "Settings",
    line: "Masters and the fee structure",
    icon: "masters",
    open: (has) => has("masters.manage") || has("institution.settings"),
    links: [
      {
        href: "/masters",
        label: "Masters",
        icon: "masters",
        when: (has) => has("masters.manage") || has("institution.settings"),
      },
      {
        href: "/masters/fees",
        label: "Fee structure",
        icon: "fee-structure",
        when: (has) => has("institution.settings"),
      },
    ],
  },
];

/** My class (N4): its links follow from the login's own classes, so it is not in the table above; it comes after Settings (N8). */
const CLASS = { key: "class", name: "My class", line: "Your class and its students", icon: "class" } as const;

/** My page: a tile for everyone on the staff list, and the line under "Me" in every portal's menu (N0). */
const MY = {
  key: "my",
  name: "My page",
  line: "Your leave, salary slips, appraisals",
  icon: "my",
  href: "/my",
} as const;

/** `count` is what waits behind the link (pending refund requests); nothing is drawn for 0. */
export type NavLink = { href: string; label: string; icon: NavIcon; group?: string; count?: number };
/** A portal as one login sees it: `href` is where its tile leads, `count` the sum of its links' numbers (N1). */
export type Portal = {
  key: string;
  name: string;
  line: string;
  icon: NavIcon;
  href: string;
  links: NavLink[];
  count: number;
};

export const MENU_PAGE = "/portals";
/** Under "Me" at the foot of every portal's menu. */
export const ME_LINK: NavLink = { href: MY.href, label: MY.name, icon: MY.icon, group: "Me" };
export const MY_KEY = MY.key;

/**
 * The portals a login may use, in tile order, each with only its own links; My class for whoever has one today
 * (`myClasses`), then My page for whoever is on the staff list (a super admin without a staff record is not). Who may
 * open a page is still decided by that page.
 */
export function portalsOf(
  user: AuthUser & { employmentId: string | null },
  counts: Counts = {},
  classes: readonly { id: string; label: string }[] = [],
): Portal[] {
  const has: Has = (action) => may(user, action);
  const portals: Portal[] = PORTALS.filter((p) => p.open(has)).map((p) => {
    const links = p.links
      .filter((l) => l.when(has))
      .map(({ href, label, icon, group, count }): NavLink => ({
        href,
        label,
        icon,
        ...(group ? { group } : {}),
        ...(count ? { count: counts[count] ?? 0 } : {}),
      }));
    return {
      key: p.key,
      name: p.name,
      line: p.line,
      icon: p.icon,
      href: links[0]!.href,
      links,
      count: links.reduce((sum, l) => sum + (l.count ?? 0), 0),
    };
  });
  if (classes.length) {
    const waiting = counts.leaveRequests ?? 0;
    // a page each class has: its link says which class only when there are several
    const ofEach = (icon: "absences" | "report-cards", label: string) =>
      classes.map((c): NavLink => ({
        href: `/class/${c.id}/${icon}`,
        label: classes.length > 1 ? `${label}, ${c.label}` : label,
        icon,
      }));
    const links: NavLink[] = [
      ...classes.map((c): NavLink => ({ href: `/class/${c.id}`, label: c.label, icon: CLASS.icon })),
      { href: "/leave-requests", label: "Leave requests", icon: "hr-leave", count: waiting },
      ...ofEach("absences", "Absences"),
      ...ofEach("report-cards", "Report cards"),
    ];
    portals.push({ ...CLASS, href: links[0]!.href, links, count: waiting });
  }
  const onStaffList = !user.superAdmin || user.employmentId !== null;
  return onStaffList ? [...portals, { ...MY, links: [], count: 0 }] : portals;
}

/** My page is a tile, not a portal: it does not count towards "more than one portal" (N2). */
export const realPortals = (portals: readonly Portal[]) => portals.filter((p) => p.key !== MY.key);

/** Where a login lands (N8, question 4): the menu page with more than one portal, its one portal, else My page. */
export function landing(portals: readonly Portal[]): string {
  const real = realPortals(portals);
  return real.length > 1 ? MENU_PAGE : (real[0]?.href ?? MY.href);
}

const under = (path: string, href: string) => path === href || path.startsWith(`${href}/`);
// a form is opened from Submissions, so its pages are part of it
const placed = (path: string) => path.replace(/^\/applications(?=\/)/, "/submissions");

// a class opened by whoever covers it, not by its teacher, is looked at from Divisions
const covered = (at: string, links: readonly NavLink[]) =>
  under(at, "/class") && !links.some((l) => under(at, l.href)) ? "/divisions" : at;

/** The link of `links` that a page belongs to: the longest one its address starts with, so /masters/fees is Fee structure. */
export function currentLink(path: string, links: readonly NavLink[]): string | undefined {
  const at = covered(placed(path), links);
  return links.filter((l) => under(at, l.href)).sort((a, b) => b.href.length - a.href.length)[0]?.href;
}

/**
 * The portal a page is shown in. One that lists the page: of several (Students is in Admission and in Academics) the
 * one shown last, else the first in tile order. My page, which every menu lists under Me, stays in the portal shown
 * last, and opened from outside it stands alone. `last` is a portal's key.
 */
export function portalOf(path: string, portals: readonly Portal[], last?: string): Portal | undefined {
  const real = realPortals(portals);
  const at = covered(
    placed(path),
    real.flatMap((p) => p.links),
  );
  const before = portals.find((p) => p.key === last);
  const hits = real
    .map((p) => ({ p, length: Math.max(0, ...p.links.filter((l) => under(at, l.href)).map((l) => l.href.length)) }))
    .filter((h) => h.length > 0);
  if (!hits.length) return before ?? portals.find((p) => p.key === MY.key) ?? real[0];
  const longest = Math.max(...hits.map((h) => h.length));
  const best = hits.filter((h) => h.length === longest).map((h) => h.p);
  return best.find((p) => p.key === last) ?? best[0];
}
