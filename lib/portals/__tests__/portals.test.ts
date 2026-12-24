import { readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { may, type Action, type AuthUser, type Grant, type Role } from "@/lib/authz";
import { MENU_PAGE, currentLink, landing, portalOf, portalsOf, realPortals, type Portal } from "../index";

// The contract is the approved drawing (docs/wireframes/raiz-portal-menu-wireframe.html v1.0): N0 and N2 for the
// tiles, N4 for the menus, for what is built by the end of stage 1 (docs/plans/portal-menu.md) what stage 2 adds and what stage 3 has built.

type Login = AuthUser & { employmentId: string | null };
const A = "inst-a";
const B = "inst-b";
const at = (role: Role, institutionId = A): Grant => ({ institutionId, role });
const login = (grants: Grant[], over: Partial<Login> = {}): Login => ({
  id: "u1",
  isActive: true,
  superAdmin: false,
  grants,
  institutionIds: [...new Set(grants.map((g) => g.institutionId))],
  employmentId: "emp-1",
  ...over,
});
const superAdmin = (employmentId: string | null = null) => login([], { superAdmin: true, employmentId });

const tiles = (u: Login) => portalsOf(u).map((p) => p.name);
/** A portal's menu as it reads: "Dashboard", then "Classes: Allocation" for a link under a heading. */
const menu = (u: Login, name: string) =>
  portalsOf(u)
    .find((p) => p.name === name)
    ?.links.map((l) => (l.group ? `${l.group}: ${l.label}` : l.label));

const SIX = ["Admission", "Academics", "Fee collection", "Accounts", "HR", "Transportation", "Settings"];
const ACCOUNTS = [
  "Dashboard",
  "Add",
  "Entries",
  "Day close",
  "Money on its way",
  "Owed & advances",
  "Money accounts",
  "Bank match & month close",
  "Reports",
  "Setup & categories",
];
const HR = ["Dashboard", "Staff", "Leave", "Salaries", "Advances", "Appraisals", "Warnings", "HR setup"];
const CLASSES = [
  "Dashboard",
  "Classes: Allocation",
  "Classes: Divisions",
  "Classes: Re-registration",
  "Classes: Students",
];
// stage 2 (T1, the menu's N4)
const ACADEMICS = [
  ...CLASSES,
  "Teachers: Teachers",
  "Teachers: Teachers' leave",
  "Teachers: Circulars",
  "Teachers: Leave requests",
];

describe("the tiles of each login, and where it lands (N0, N2)", () => {
  const cases: [string, Login, string[], string][] = [
    ["a super admin off the staff list", superAdmin(), SIX, MENU_PAGE],
    ["a super admin on the staff list", superAdmin("emp-9"), [...SIX, "My page"], MENU_PAGE],
    ["an institution admin", login([at("institution_admin")]), [...SIX, "My page"], MENU_PAGE],
    ["an admission officer", login([at("admission_officer")]), ["Admission", "Fee collection", "My page"], MENU_PAGE],
    ["an academic coordinator", login([at("academic_coordinator")]), ["Academics", "My page"], "/dashboard/academics"],
    ["an accountant", login([at("accountant")]), ["Fee collection", "Accounts", "My page"], MENU_PAGE],
    ["HR", login([at("hr")]), ["HR", "My page"], "/hr"],
    ["the transport coordinator", login([at("transport_coordinator")]), ["Transportation", "My page"], "/transport"], // prettier-ignore
    ["a teacher", login([at("teacher")]), ["My page"], "/my"],
    ["staff with no role", login([]), ["My page"], "/my"],
    // someone with two roles: the tiles of both together (N2)
    [
      "an accountant who is also HR",
      login([at("accountant"), at("hr")]),
      ["Fee collection", "Accounts", "HR", "My page"],
      MENU_PAGE,
    ],
    [
      "a teacher who is the academic coordinator",
      login([at("teacher"), at("academic_coordinator")]),
      ["Academics", "My page"],
      "/dashboard/academics",
    ],
    [
      "an officer at one institution and an accountant at the other: one menu",
      login([at("admission_officer", A), at("accountant", B)]),
      ["Admission", "Fee collection", "Accounts", "My page"],
      MENU_PAGE,
    ],
  ];
  it.each(cases)("%s", (_who, user, expected, lands) => {
    expect(tiles(user)).toEqual(expected);
    expect(landing(portalsOf(user))).toBe(lands);
  });

  it("My page is a tile but not a portal: with one portal beside it nobody sees the menu page", () => {
    const portals = portalsOf(login([at("hr")]));
    expect(realPortals(portals).map((p) => p.name)).toEqual(["HR"]);
  });
});

describe("each portal's menu, and who sees which link (N4)", () => {
  const admins: [string, Login][] = [
    ["a super admin", superAdmin()],
    ["an institution admin", login([at("institution_admin")])],
  ];
  it.each(admins)('%s has every portal\'s own links and no "From HR" line', (_who, user) => {
    expect(menu(user, "Admission")).toEqual(["Dashboard", "Submissions", "Re-registration", "Students", "Families"]);
    expect(menu(user, "Academics")).toEqual(ACADEMICS);
    expect(menu(user, "Fee collection")).toEqual(["Dashboard", "Fee accounts", "Payments", "Refund requests"]);
    expect(menu(user, "Accounts")).toEqual(ACCOUNTS);
    expect(menu(user, "HR")).toEqual(HR);
    expect(menu(user, "Transportation")).toEqual(["Dashboard", "Students", "Buses", "Routes", "Requests", "Live map"]);
    expect(menu(user, "Settings")).toEqual(["Masters", "Fee structure"]);
  });

  it("an admission officer: Admission, and Fee collection without Refund requests", () => {
    const user = login([at("admission_officer")]);
    expect(menu(user, "Admission")).toEqual(["Dashboard", "Submissions", "Re-registration", "Students", "Families"]);
    expect(menu(user, "Fee collection")).toEqual(["Dashboard", "Fee accounts", "Payments"]);
  });

  it("the coordinator: Academics, with teachers' appraisals under From HR", () => {
    expect(menu(login([at("academic_coordinator")]), "Academics")).toEqual([...ACADEMICS, "From HR: Appraisals"]);
  });

  it("the accountant: Fee collection with Refund requests, Accounts with the salary sheet under From HR", () => {
    const user = login([at("accountant")]);
    expect(menu(user, "Fee collection")).toEqual(["Dashboard", "Fee accounts", "Payments", "Refund requests"]);
    expect(menu(user, "Accounts")).toEqual([...ACCOUNTS, "From HR: Salaries"]);
  });

  it("the transport coordinator: Transportation, with the pages built so far", () => {
    expect(menu(login([at("transport_coordinator")]), "Transportation")).toEqual([
      "Dashboard",
      "Students",
      "Buses",
      "Routes",
      "Requests",
      "Live map",
    ]);
  });

  it("HR: its eight links", () => {
    expect(menu(login([at("hr")]), "HR")).toEqual(HR);
  });

  it("whoever has the HR tile opens HR's pages there: no From HR line beside it", () => {
    const user = login([at("accountant"), at("hr")]);
    expect(menu(user, "Accounts")).toEqual(ACCOUNTS);
    expect(menu(user, "HR")).toEqual(HR);
  });

  it("the names that change (N4): no old group or dashboard name is left", () => {
    const words = portalsOf(superAdmin("emp-9")).flatMap((p) => [
      p.name,
      ...p.links.flatMap((l) => [l.label, l.group]),
    ]);
    for (const old of ["Finance", "Admissions", "Accounts dashboard", "HR dashboard"]) expect(words).not.toContain(old);
  });
});

describe("nothing is lost and nothing is added", () => {
  // the one sidebar of before the portal menu, link for link (app/(staff)/layout.tsx until 21 Dec 2026)
  const BEFORE: [string, (has: (a: Action) => boolean) => boolean][] = [
    ["/submissions", (has) => has("application.review")],
    // added since: who has answered (stage 5)
    ["/re-registration", (has) => has("rereg.manage")],
    ["/allocate", (has) => has("enrolment.allocate")],
    ["/divisions", (has) => has("division.manage")],
    // added since: who stays in the same grade (stage 5)
    ["/re-registration/grades", (has) => has("rereg.stays")],
    ["/students", (has) => has("student.unlock.details")],
    // added since: Families (stage 4)
    ["/families", (has) => has("family.manage")],
    // added since: the Teachers portal (stage 2)
    ["/teachers", (has) => has("teachers.manage")],
    ["/teachers/leave", (has) => has("teachers.manage")],
    ["/teachers/circulars", (has) => has("circular.post")],
    ["/leave-requests", (has) => has("class.cover")],
    ["/fee-collection", (has) => has("fee.read")],
    ["/fee-collection/payments", (has) => has("payment.log")],
    ["/fee-collection/refund-requests", (has) => has("fee.refund")],
    ...[
      "",
      "/add",
      "/entries",
      "/day-close",
      "/on-its-way",
      "/owed",
      "/money",
      "/month-close",
      "/reports",
      "/setup",
    ].map((p): [string, (has: (a: Action) => boolean) => boolean] => [`/accounts${p}`, (has) => has("accounts.use")]),
    ["/hr", (has) => has("hr.read")],
    ["/hr/staff", (has) => has("hr.read")],
    ["/hr/leave", (has) => has("hr.read")],
    ["/hr/salaries", (has) => has("hr.sheet")],
    ["/hr/advances", (has) => has("hr.read")],
    ["/hr/appraisals", (has) => has("hr.read") || has("appraisal.fill")],
    ["/hr/warnings", (has) => has("hr.read")],
    ["/hr/setup", (has) => has("hr.read")],
    // added since: the Transportation portal (stage 3)
    ["/transport", (has) => has("transport.manage")],
    ["/transport/students", (has) => has("transport.manage")],
    ["/transport/buses", (has) => has("transport.manage")],
    ["/transport/routes", (has) => has("transport.manage")],
    ["/transport/requests", (has) => has("transport.manage")],
    ["/transport/map", (has) => has("transport.manage")],
    ["/masters", (has) => has("masters.manage") || has("institution.settings")],
    ["/masters/fees", (has) => has("institution.settings")],
  ];
  const DASHBOARDS = ["/dashboard/admission", "/dashboard/academics", "/dashboard/fees"];
  const logins: [string, Login][] = [
    ["super admin", superAdmin()],
    ["institution admin", login([at("institution_admin")])],
    ["admission officer", login([at("admission_officer")])],
    ["academic coordinator", login([at("academic_coordinator")])],
    ["accountant", login([at("accountant")])],
    ["HR", login([at("hr")])],
    ["teacher", login([at("teacher")])],
    ["transport coordinator", login([at("transport_coordinator")])],
    ["accountant and HR", login([at("accountant"), at("hr")])],
    ["officer and coordinator", login([at("admission_officer"), at("academic_coordinator")])],
  ];
  it.each(logins)("%s reaches exactly the pages the one sidebar gave", (_who, user) => {
    const has = (a: Action) => may(user, a);
    const before = BEFORE.filter(([, when]) => when(has)).map(([href]) => href);
    const now = new Set(portalsOf(user).flatMap((p) => p.links.map((l) => l.href)));
    expect([...now].filter((href) => !DASHBOARDS.includes(href)).sort()).toEqual(before.sort());
    // the shared Dashboard was there for whoever reviews, allocates or reads fees; each now has its portal's own
    const hadDashboard = has("application.review") || has("enrolment.allocate") || has("fee.read");
    expect(DASHBOARDS.some((href) => now.has(href))).toBe(hadDashboard);
  });
});

describe("a tile opens in its own portal", () => {
  it("the first link of every portal is an address no other portal lists", () => {
    const portals = realPortals(portalsOf(superAdmin()));
    for (const p of portals) {
      const others = portals.filter((o) => o !== p).flatMap((o) => o.links.map((l) => l.href));
      expect(others, p.name).not.toContain(p.href);
      // the menu page is outside the frame: a tile opens a sidebar that has shown nothing yet
      expect(portalOf(p.href, portals)?.key, p.name).toBe(p.key);
    }
  });
});

describe("the numbers (N1): a tile shows the sum of its links' numbers", () => {
  it("pending refund requests show on the link and on Fee collection's tile, for whoever may refund", () => {
    const fees = portalsOf(login([at("accountant")]), { refunds: 2 }).find((p) => p.key === "fees")!;
    expect(fees.count).toBe(2);
    expect(fees.links.find((l) => l.label === "Refund requests")?.count).toBe(2);
    expect(fees.links.filter((l) => l.count)).toHaveLength(1); // Payments has a number of its own, at 0 here
  });

  it("payments to match show on Payments", () => {
    const fees = portalsOf(login([at("admission_officer")]), { toMatch: 2 }).find((p) => p.key === "fees")!;
    expect(fees.links.find((l) => l.label === "Payments")?.count).toBe(2);
    expect(fees.count).toBe(2);
  });

  it("waiting leave requests show on Academics for whoever covers, and on My class for its teacher", () => {
    const counts = { leaveRequests: 3 };
    const coordinator = portalsOf(login([at("academic_coordinator")]), counts).find((p) => p.key === "academics")!;
    expect(coordinator.count).toBe(3);
    expect(coordinator.links.find((l) => l.label === "Leave requests")?.count).toBe(3);
    const teacher = portalsOf(login([at("teacher")]), counts, [{ id: "c1", label: "Grade 2 A" }])[0]!;
    expect(teacher).toMatchObject({ key: "class", count: 3 });
    expect(teacher.links.find((l) => l.label === "Leave requests")?.count).toBe(3);
  });

  it("nothing else is counted: every other tile is 0, and the officer's Fee collection too", () => {
    const all = portalsOf(superAdmin(), { refunds: 3 });
    expect(all.filter((p) => p.count > 0).map((p) => p.name)).toEqual(["Fee collection"]);
    const officer = portalsOf(login([at("admission_officer")]), { refunds: 3 });
    expect(officer.every((p) => p.count === 0)).toBe(true);
  });
});

describe("My class (N4, N8): its links are the login's own classes", () => {
  const teacher = login([at("teacher")]);
  const one = [{ id: "c1", label: "Grade 2 A" }];
  const two = [...one, { id: "c2", label: "Grade 5 A" }];
  const names = (portals: Portal[]) => portals.map((p) => p.name);
  const menu1 = (portals: Portal[]) => portals[0]!.links.map((l) => [l.label, l.href]);

  it("a teacher with one class lands on it; with two the first", () => {
    const portals = portalsOf(teacher, {}, one);
    expect(names(portals)).toEqual(["My class", "My page"]);
    expect(portals[0]).toMatchObject({ key: "class", line: "Your class and its students", href: "/class/c1" });
    expect(landing(portals)).toBe("/class/c1");
    expect(menu1(portals)).toEqual([
      ["Grade 2 A", "/class/c1"],
      ["Leave requests", "/leave-requests"],
      ["Absences", "/class/c1/absences"],
      ["Report cards", "/class/c1/report-cards"],
    ]);
    const both = portalsOf(teacher, {}, two);
    expect(menu1(both)).toEqual([
      ["Grade 2 A", "/class/c1"],
      ["Grade 5 A", "/class/c2"],
      ["Leave requests", "/leave-requests"],
      ["Absences, Grade 2 A", "/class/c1/absences"],
      ["Absences, Grade 5 A", "/class/c2/absences"],
      ["Report cards, Grade 2 A", "/class/c1/report-cards"],
      ["Report cards, Grade 5 A", "/class/c2/report-cards"],
    ]);
    expect(landing(both)).toBe("/class/c1");
  });

  it("a teacher without a class has no such portal and lands on My page", () => {
    const portals = portalsOf(teacher, {}, []);
    expect(names(portals)).toEqual(["My page"]);
    expect(landing(portals)).toBe("/my");
  });

  it("it stands after Settings and before My page", () => {
    expect(names(portalsOf(superAdmin("emp-9"), {}, one))).toEqual([...SIX, "My class", "My page"]);
  });

  it("a teacher who is also coordinator sees the menu page, and their class opens in My class", () => {
    const portals = portalsOf(login([at("teacher"), at("academic_coordinator")]), {}, one);
    expect(names(portals)).toEqual(["Academics", "My class", "My page"]);
    expect(landing(portals)).toBe(MENU_PAGE);
    expect(portalOf("/class/c1/students/e1", portals, "academics")?.key).toBe("class");
    expect(currentLink("/class/c1/students/e1", portals[1]!.links)).toBe("/class/c1");
  });

  it("absences and leave requests are placed in the portal that lists them", () => {
    const teacher = portalsOf(login([at("teacher")]), {}, two);
    expect(portalOf("/class/c2/absences", teacher)?.key).toBe("class");
    expect(currentLink("/class/c2/absences", teacher[0]!.links)).toBe("/class/c2/absences");
    expect(portalOf("/leave-requests", teacher)?.key).toBe("class");
    expect(currentLink("/class/c2/report-cards", teacher[0]!.links)).toBe("/class/c2/report-cards");

    const coordinator = portalsOf(login([at("academic_coordinator")]));
    expect(portalOf("/class/c9/absences", coordinator)?.key).toBe("academics");
    expect(currentLink("/class/c9/absences", coordinator[0]!.links)).toBe("/divisions");
    expect(currentLink("/leave-requests", coordinator[0]!.links)).toBe("/leave-requests");

    const both = portalsOf(login([at("teacher"), at("academic_coordinator")]), {}, one);
    expect(portalOf("/leave-requests", both, "class")?.key).toBe("class");
    expect(portalOf("/leave-requests", both, "academics")?.key).toBe("academics");
    expect(portalOf("/leave-requests", both)?.key).toBe("academics");
    expect(portalOf("/class/c1/absences", both, "academics")?.key).toBe("class");
    expect(portalOf("/class/c9/absences", both, "class")?.key).toBe("academics");
  });

  it("a class the coordinator covers is shown in Academics, under Divisions", () => {
    for (const classes of [[], one]) {
      const portals = portalsOf(login([at("teacher"), at("academic_coordinator")]), {}, classes);
      for (const path of ["/class/c9", "/class/c9/students/e1"]) {
        expect(portalOf(path, portals, "class")?.key).toBe("academics");
        expect(currentLink(path, portals[0]!.links)).toBe("/divisions");
      }
    }
  });
});

describe("which portal a page is shown in", () => {
  const admin = portalsOf(superAdmin("emp-9"));
  const key = (path: string, portals: Portal[], last?: string) => portalOf(path, portals, last)?.key;

  it("a page of one portal is in it, a form's pages under Submissions, the longest link wins", () => {
    expect(key("/accounts/money/book", admin)).toBe("accounts");
    expect(key("/applications/abc/fees", admin)).toBe("admission");
    expect(key("/re-registration", admin, "academics")).toBe("admission");
    expect(key("/re-registration/abc", admin, "academics")).toBe("admission");
    expect(key("/re-registration/grades", admin, "admission")).toBe("academics");
    expect(key("/fee-collection/x/collect", admin)).toBe("fees");
    expect(key("/masters/fees", admin)).toBe("settings");
    expect(currentLink("/masters/fees", admin.find((p) => p.key === "settings")!.links)).toBe("/masters/fees");
    expect(currentLink("/applications/abc", admin.find((p) => p.key === "admission")!.links)).toBe("/submissions");
  });

  it("Students, which two portals list, stays in the portal shown last; from outside it is the first", () => {
    expect(key("/students", admin, "academics")).toBe("academics");
    expect(key("/students", admin, "admission")).toBe("admission");
    expect(key("/students", admin)).toBe("admission");
    expect(key("/students", admin, "hr")).toBe("admission");
  });

  it("My page stays in the portal shown last, and from outside stands alone", () => {
    expect(key("/my", admin, "fees")).toBe("fees");
    expect(key("/my", admin)).toBe("my");
    expect(key("/my", portalsOf(login([at("teacher")])))).toBe("my");
  });

  it("the two From HR pages are in the portal that lists them", () => {
    expect(key("/hr/salaries", portalsOf(login([at("accountant")])))).toBe("accounts");
    expect(key("/hr/appraisals/x", portalsOf(login([at("academic_coordinator")])))).toBe("academics");
    expect(key("/hr/salaries", admin)).toBe("hr");
  });
});

describe("every staff page belongs to a portal (N3)", () => {
  const root = join(process.cwd(), "app", "(staff)");
  const pages = (readdirSync(root, { recursive: true }) as string[])
    .map((f) => f.replaceAll("\\", "/"))
    .filter((f) => f === "page.tsx" || f.endsWith("/page.tsx"))
    .map(
      (f) =>
        "/" +
        f
          .split("/")
          .slice(0, -1)
          .filter((s) => !s.startsWith("("))
          .map((s) => (s.startsWith("[") ? "x" : s))
          .join("/"),
    )
    // the old address of the shared Dashboard only sends on to the menu page
    .filter((path) => path !== "/dashboard");
  const admin = portalsOf(superAdmin("emp-9"));

  it("finds the staff pages", () => {
    expect(pages.length).toBeGreaterThan(40);
    expect(pages).toContain("/hr/staff/x/last-salary");
    expect(pages).toContain("/masters/staff-members");
  });

  it.each(pages)("%s", (path) => {
    const portal = portalOf(path, admin);
    if (path === "/my") return expect(portal?.key).toBe("my");
    // a page added later without a link of its portal above it fails here
    expect(portal && currentLink(path, portal.links), `${path} is under no portal's link`).toBeTruthy();
  });
});
