import { expect, test } from "@playwright/test";
import { landed, openPortal } from "./helpers";

// Fictional local seed users (supabase/seed.sql). Run after `pnpm db:reset` with .env.local pointing at the local stack.
const PASSWORD = "Test-pass-12345";
const users = [
  { email: "admin@raiz.test", role: "super_admin" },
  { email: "officer@raiz.test", role: "admission_officer" },
  { email: "coordinator@raiz.test", role: "academic_coordinator" },
];

for (const u of users) {
  test(`${u.role} signs in to the shell and signs out`, async ({ page }) => {
    await page.goto("/login");
    await page.fill('input[name="email"]', u.email);
    await page.fill('input[name="password"]', PASSWORD);
    await page.click('button:has-text("Sign in")');
    // the portal menu for the super admin and the officer, Academics' dashboard for the coordinator (ADR-052)
    await expect(landed(page)).toHaveAttribute("data-role", u.role);
    await page.getByTestId("account-menu").click();
    await page.click('button:has-text("Sign out")');
    await expect(page).toHaveURL(/\/login/);
  });
}

// a parent who types the site's address alone lands on the staff's page (the owner, 28 Dec 2026)
test("each sign-in page says whose it is and leads to the other", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Staff sign in", level: 1 })).toBeVisible();
  await page.getByRole("link", { name: "Are you a parent? Sign in here" }).click();
  await expect(page).toHaveURL(/\/family\/sign-in$/);
  await expect(page.getByRole("heading", { name: "Parent sign in", level: 1 })).toBeVisible();
  await page.getByRole("link", { name: "Are you staff? Sign in here" }).click();
  await expect(page).toHaveURL(/\/login$/);
});

test("no other site may show the pages in a frame, and a file is only what its type says", async ({ request }) => {
  const headers = (await request.get("/login")).headers();
  expect(headers["x-frame-options"]).toBe("SAMEORIGIN");
  expect(headers["x-content-type-options"]).toBe("nosniff");
});

test("the account menu folds on Escape and when Tab leaves it", async ({ page }) => {
  await page.goto("/login");
  await page.fill('input[name="email"]', "officer@raiz.test");
  await page.fill('input[name="password"]', PASSWORD);
  await page.click('button:has-text("Sign in")');
  await expect(landed(page)).toBeVisible(); // the portal menu: its account menu is on the top bar
  const account = page.getByTestId("account-menu");
  const signOut = page.getByRole("button", { name: "Sign out" });

  await account.click();
  await expect(account).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Escape");
  await expect(account).toHaveAttribute("aria-expanded", "false");
  await expect(account).toBeFocused(); // focus returns to the button

  await page.keyboard.press("Enter");
  await expect(account).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Tab");
  await expect(signOut).toBeFocused(); // Sign out comes right after its button
  await page.keyboard.press("Tab");
  await expect(account).toHaveAttribute("aria-expanded", "false"); // focus left the menu
  await expect(signOut).toBeHidden();
});

test("a page left open over a release says so, and works again once it is loaded again", async ({ page }) => {
  await page.goto("/login");
  await page.fill('input[name="email"]', "officer@raiz.test");
  await page.fill('input[name="password"]', PASSWORD);
  await page.click('button:has-text("Sign in")');
  await expect(landed(page)).toBeVisible();
  // the button carries an id the server does not know, as a page of the build before does
  await page.route("**/*", async (route) => {
    const headers = route.request().headers();
    if (!headers["next-action"]) return route.fallback();
    await route.continue({ headers: { ...headers, "next-action": "0".repeat(42) } });
  });
  await page.getByTestId("account-menu").click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("heading", { name: "The system was updated" })).toBeVisible();
  await page.unrouteAll();
  await page.getByRole("button", { name: "Load the page again" }).click();
  await expect(landed(page)).toBeVisible(); // still signed in: the step was not done
});

// each portal's menu per login: the exact links, their headings and where each goes (ADR-052; the drawing's N4)
type Menu = { portal: string; headings: string[]; links: [label: string, href: string][] };
const menus: { email: string; tiles: RegExp[]; portals: Menu[] }[] = [
  {
    email: "admin@raiz.test", // a super admin, not on the staff list: no My page
    tiles: [/^Admission/, /^Academics/, /^Fee collection/, /^Accounts/, /^HR/, /^Transportation/, /^Settings/],
    portals: [
      {
        portal: "Admission",
        headings: ["Admission"],
        links: [
          ["All portals", "/portals"],
          ["Dashboard", "/dashboard/admission"],
          ["Submissions", "/submissions"],
          ["Re-registration", "/re-registration"],
          ["Students", "/students"],
          ["Families", "/families"],
        ],
      },
      {
        portal: "Academics",
        headings: ["Academics", "Classes", "Teachers"],
        links: [
          ["All portals", "/portals"],
          ["Dashboard", "/dashboard/academics"],
          ["Allocation", "/allocate"],
          ["Divisions", "/divisions"],
          ["Re-registration", "/re-registration/grades"],
          ["Students", "/students"],
          ["Teachers", "/teachers"],
          ["Teachers' leave", "/teachers/leave"],
          ["Circulars", "/teachers/circulars"],
          ["Leave requests", "/leave-requests"], // stage 2: of a class with no teacher, or whose teacher is away
        ],
      },
      {
        portal: "Fee collection",
        headings: ["Fee collection"],
        links: [
          ["All portals", "/portals"],
          ["Dashboard", "/dashboard/fees"],
          ["Fee accounts", "/fee-collection"],
          ["Payments", "/fee-collection/payments"],
          ["Refund requests", "/fee-collection/refund-requests"], // for whoever may refund (the owner, 8 Dec 2026)
        ],
      },
      {
        portal: "Accounts",
        headings: ["Accounts"],
        links: [
          ["All portals", "/portals"],
          ["Dashboard", "/accounts"],
          ["Add", "/accounts/add"],
          ["Entries", "/accounts/entries"],
          ["Day close", "/accounts/day-close"],
          ["Money on its way", "/accounts/on-its-way"],
          ["Owed & advances", "/accounts/owed"],
          ["Money accounts", "/accounts/money"],
          ["Bank match & month close", "/accounts/month-close"],
          ["Reports", "/accounts/reports"],
          ["Setup & categories", "/accounts/setup"],
        ],
      },
      {
        portal: "HR",
        headings: ["HR"],
        links: [
          ["All portals", "/portals"],
          ["Dashboard", "/hr"],
          ["Staff", "/hr/staff"],
          ["Leave", "/hr/leave"],
          ["Salaries", "/hr/salaries"],
          ["Advances", "/hr/advances"],
          ["Appraisals", "/hr/appraisals"],
          ["Warnings", "/hr/warnings"],
          ["HR setup", "/hr/setup"],
        ],
      },
      {
        portal: "Transportation",
        headings: ["Transportation"],
        links: [
          ["All portals", "/portals"],
          ["Dashboard", "/transport"],
          ["Students", "/transport/students"],
          ["Buses", "/transport/buses"],
          ["Routes", "/transport/routes"],
          ["Requests", "/transport/requests"],
          ["Live map", "/transport/map"],
        ],
      },
      {
        portal: "Settings",
        headings: ["Settings"],
        links: [
          ["All portals", "/portals"],
          ["Masters", "/masters"],
          ["Fee structure", "/masters/fees"],
        ],
      },
    ],
  },
  {
    email: "officer.lc@raiz.test",
    tiles: [/^Admission/, /^Fee collection/, /^My page/],
    portals: [
      {
        portal: "Admission",
        headings: ["Admission", "Me"],
        links: [
          ["All portals", "/portals"],
          ["Dashboard", "/dashboard/admission"],
          ["Submissions", "/submissions"],
          ["Re-registration", "/re-registration"],
          ["Students", "/students"],
          ["Families", "/families"],
          ["My page", "/my"],
        ],
      },
      {
        portal: "Fee collection",
        headings: ["Fee collection", "Me"],
        links: [
          ["All portals", "/portals"],
          ["Dashboard", "/dashboard/fees"],
          ["Fee accounts", "/fee-collection"],
          ["Payments", "/fee-collection/payments"], // roles change (7 Dec 2026): the officer reads the payments log
          ["My page", "/my"],
        ],
      },
    ],
  },
];

// a link may carry how many wait (Transportation's Students counts those not assigned, which the other specs leave)
const named = (label: string) => new RegExp(`^${label}(\\s*\\d+ waiting)?$`);

for (const m of menus) {
  test(`${m.email} has exactly its tiles, and each portal's menu lists exactly its links`, async ({ page }) => {
    await page.goto("/login");
    await page.fill('input[name="email"]', m.email);
    await page.fill('input[name="password"]', PASSWORD);
    await page.click('button:has-text("Sign in")');
    await expect(page).toHaveURL(/\/portals$/);
    await expect(page.getByTestId("portal-tile")).toHaveText(m.tiles);
    for (const { portal, headings, links } of m.portals) {
      await openPortal(page, portal);
      await expect(page, portal).toHaveURL(new RegExp(`${links[1]![1]}$`)); // a tile opens the portal's first page
      const nav = page.getByRole("navigation", { name: "Main" });
      await expect(nav.getByRole("link"), portal).toHaveText(links.map(([label]) => named(label)));
      for (const [label, href] of links)
        await expect(nav.getByRole("link", { name: named(label) }), `${portal}: ${label}`).toHaveAttribute(
          "href",
          href,
        );
      await expect(nav.locator("p"), portal).toHaveText(headings);
      await expect(nav.locator("[aria-current=page]"), portal).toHaveText(links[1]![0]);
      await nav.getByRole("link", { name: "All portals" }).click();
      await expect(page).toHaveURL(/\/portals$/);
    }
  });
}

test("an officer of one school does not see Both institutions on Families", async ({ page }) => {
  await page.goto("/login");
  await page.fill('input[name="email"]', "officer.lc@raiz.test");
  await page.fill('input[name="password"]', PASSWORD);
  await page.click('button:has-text("Sign in")');
  await expect(landed(page)).toBeVisible();
  await page.goto("/families?tab=all");
  await expect(page.getByRole("heading", { level: 1, name: /Families/ })).toBeVisible();
  await expect(page.getByText("Both institutions", { exact: true })).toHaveCount(0);
});

test("the coordinator has one portal: no menu page, Academics straight away, and no All portals", async ({ page }) => {
  await page.goto("/login");
  await page.fill('input[name="email"]', "coordinator@raiz.test");
  await page.fill('input[name="password"]', PASSWORD);
  await page.click('button:has-text("Sign in")');
  await expect(page).toHaveURL(/\/dashboard\/academics$/);
  const nav = page.getByRole("navigation", { name: "Main" });
  const links: [string, string][] = [
    ["Dashboard", "/dashboard/academics"],
    ["Allocation", "/allocate"],
    ["Divisions", "/divisions"],
    ["Re-registration", "/re-registration/grades"],
    ["Students", "/students"],
    ["Teachers", "/teachers"],
    ["Teachers' leave", "/teachers/leave"],
    ["Circulars", "/teachers/circulars"],
    ["Leave requests", "/leave-requests"], // stage 2: of a class with no teacher, or whose teacher is away
    ["Appraisals", "/hr/appraisals"], // the teachers' they fill in (M18): under From HR, since they have no HR tile
    ["My page", "/my"],
  ];
  await expect(nav.getByRole("link")).toHaveText(links.map(([label]) => label));
  for (const [label, href] of links)
    await expect(nav.getByRole("link", { name: label, exact: true })).toHaveAttribute("href", href);
  await expect(nav.locator("p")).toHaveText(["Academics", "Classes", "Teachers", "From HR", "Me"]);
  // the menu page, the old Dashboard address and the logo all lead back into the portal
  for (const path of ["/portals", "/dashboard"]) {
    await page.goto(path);
    await expect(page, path).toHaveURL(/\/dashboard\/academics$/);
  }
  await expect(page.getByRole("link", { name: "Raiz Learning Centre" }).first()).toHaveAttribute(
    "href",
    "/dashboard/academics",
  );
  // My page, under Me, keeps Academics' menu around it
  await nav.getByRole("link", { name: "My page" }).click();
  await expect(page).toHaveURL(/\/my$/);
  await expect(page.getByTestId("portal-name")).toHaveText("Academics");
  await expect(nav.getByRole("link", { name: "My page" })).toHaveAttribute("aria-current", "page");
});

test("Students stays in the portal one came from; from outside it opens in the first that lists it", async ({
  page,
}) => {
  await page.goto("/login");
  await page.fill('input[name="email"]', "admin@raiz.test");
  await page.fill('input[name="password"]', PASSWORD);
  await page.click('button:has-text("Sign in")');
  await expect(landed(page)).toBeVisible(); // signed in: a page opened before that would bounce to the sign-in page
  await openPortal(page, "Academics");
  const nav = page.getByRole("navigation", { name: "Main" });
  await nav.getByRole("link", { name: "Students" }).click();
  await expect(page).toHaveURL(/\/students/);
  await expect(page.getByTestId("portal-name")).toHaveText("Academics");
  await expect(nav.getByRole("link", { name: "Divisions" })).toBeVisible();
  await page.goto("/students"); // a saved link, a reload
  await expect(page.getByTestId("portal-name")).toHaveText("Admission");
  await expect(nav.getByRole("link", { name: "Submissions" })).toBeVisible();
});

for (const path of ["/login", "/family/sign-in"])
  test(`${path}: a wrong password shows an error, keeps the email and empties the password`, async ({ page }) => {
    await page.goto(path);
    await page.fill('input[name="email"]', "officer@raiz.test");
    await page.fill('input[name="password"]', "wrong-password-1");
    await page.click('button:has-text("Sign in")');
    await expect(page.getByRole("alert")).toBeVisible();
    await expect(page.locator('input[name="password"]')).toHaveValue("");
    await expect(page.locator('input[name="email"]')).toHaveValue("officer@raiz.test");
  });

test.describe("on a phone", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("the staff menu opens, closes after a link, and holds Sign out", async ({ page }) => {
    await page.goto("/login");
    await page.fill('input[name="email"]', "officer@raiz.test");
    await page.fill('input[name="password"]', PASSWORD);
    await page.click('button:has-text("Sign in")');
    await expect(landed(page)).toBeVisible();
    // the tiles stand two to a row (N6), and nothing scrolls sideways
    const [first, second, third] = await Promise.all(
      [0, 1, 2].map((i) => page.getByTestId("portal-tile").nth(i).boundingBox()),
    );
    expect(first!.y).toBe(second!.y);
    expect(second!.x).toBeGreaterThan(first!.x);
    expect(third!.y).toBeGreaterThan(first!.y);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await openPortal(page, "Admission");

    // folded: the links and Sign out wait behind Menu
    const menu = page.getByRole("button", { name: "Menu" });
    const main = page.getByRole("navigation", { name: "Main" });
    await expect(menu).toHaveAttribute("aria-expanded", "false");
    await expect(main).toBeHidden();

    await menu.click();
    await expect(menu).toHaveAttribute("aria-expanded", "true");
    await expect(main.getByRole("link").first()).toHaveText("All portals"); // the menu's first line (N6)
    await main.getByRole("link", { name: "Submissions" }).click();
    await expect(page).toHaveURL(/\/submissions/);
    await expect(menu).toHaveAttribute("aria-expanded", "false"); // a followed link folds the menu
    await expect(main).toBeHidden();

    await menu.click();
    await expect(main.getByRole("link", { name: "Submissions" })).toHaveAttribute("aria-current", "page");
    await page.getByTestId("account-menu").click();
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/login/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });

  test("a slow page shows the loading bar, which stays after the menu folds and goes when the page arrives", async ({
    page,
  }) => {
    await page.goto("/login");
    await page.fill('input[name="email"]', "officer@raiz.test");
    await page.fill('input[name="password"]', PASSWORD);
    await page.click('button:has-text("Sign in")');
    await expect(landed(page)).toBeVisible();
    await openPortal(page, "Admission");

    // hold the Submissions page's answer until the test lets it through
    let release = () => {};
    const held = new Promise<void>((r) => (release = r));
    await page.route(/\/submissions\?_rsc=/, async (route) => {
      await held;
      await route.continue();
    });
    const bar = page.getByTestId("link-pending");
    await page.getByRole("button", { name: "Menu" }).click();
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Submissions" }).click();
    await expect(page.getByRole("navigation", { name: "Main" })).toBeHidden(); // the menu folds at once
    await expect(bar).toBeVisible(); // the bar is not inside the folded menu
    await expect(bar).toHaveCSS("opacity", "1"); // faded in
    await expect(page).not.toHaveURL(/\/submissions/);

    release();
    await expect(page.getByRole("heading", { name: "Submissions", level: 1 })).toBeVisible();
    await expect(bar).toHaveCount(0);
  });
});
