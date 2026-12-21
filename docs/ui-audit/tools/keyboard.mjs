// UI audit 13.4: a keyboard-only walk of every screen at 1440 x 900 against the LOCAL stack (seed users, the e2e
// suite's leftover data). Read-only towards data: dialogs are opened and closed, nothing is saved.
//   node docs/ui-audit/tools/keyboard.mjs [out.json]      (the seed password is read from tests/e2e/helpers.ts)
// Per route: Tab through the page (up to MAX stops), record each stop (tag, name, focus indicator, in viewport),
// then list the visible interactive elements Tab never reached. Then each dialog: focus moves in, Tab stays in,
// Escape closes, focus returns to the opener.
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";

const BASE = process.env.BASE_URL || "http://localhost:3100";
const MAX = 300;
const PASSWORD =
  process.env.SEED_PASSWORD || readFileSync("tests/e2e/helpers.ts", "utf8").match(/PASSWORD = "([^"]*)"/)[1];
const sql = (q) =>
  execSync(`docker exec -i supabase_db_raiz-erp psql -U postgres -At -c "${q.replace(/"/g, '\\"')}"`)
    .toString()
    .split("\n")[0]
    .trim();

/* global document, getComputedStyle, innerHeight, innerWidth */
const STOP = () => {
  const el = document.activeElement;
  if (!el || el === document.body || el === document.documentElement) return null;
  document.querySelectorAll("[data-kb-last]").forEach((e) => e.removeAttribute("data-kb-last"));
  const first = !el.hasAttribute("data-kb");
  const id = el.getAttribute("data-kb") || String(document.querySelectorAll("[data-kb]").length + 1);
  el.setAttribute("data-kb", id);
  const cs = getComputedStyle(el);
  const snap = (e) => {
    const s = getComputedStyle(e);
    return {
      o: s.outlineStyle + " " + s.outlineWidth + " " + s.outlineColor,
      ov: s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0,
      sh: s.boxShadow,
      bg: s.backgroundColor,
      bc: s.borderTopColor,
    };
  };
  const chain = [el, el.parentElement, el.parentElement?.parentElement, el.parentElement?.parentElement?.parentElement];
  const r = el.getBoundingClientRect();
  const name =
    el.getAttribute("aria-label") ||
    (el.labels && el.labels[0]?.innerText) ||
    el.innerText ||
    el.getAttribute("title") ||
    el.placeholder ||
    el.value ||
    el.name ||
    el.getAttribute("href") ||
    "";
  const role = el.getAttribute("role");
  el.setAttribute("data-kb-seen", "1");
  return {
    first,
    id,
    tag: el.tagName.toLowerCase() + (el.type && el.tagName === "INPUT" ? ":" + el.type : "") + (role ? `[${role}]` : ""),
    name: String(name).trim().replace(/\s+/g, " ").slice(0, 50),
    focused: chain.map((e) => (e ? snap(e) : null)),
    inViewport: r.width > 0 && r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight + 1 && r.right <= innerWidth + 1,
    hiddenSize: r.width < 2 || r.height < 2,
    visibility: cs.visibility,
  };
};
// after the walk: the same elements with focus gone
const UNFOCUSED = () => {
  document.activeElement?.blur();
  const out = {};
  for (const el of document.querySelectorAll("[data-kb]")) {
    const chain = [el, el.parentElement, el.parentElement?.parentElement, el.parentElement?.parentElement?.parentElement];
    out[el.getAttribute("data-kb")] = chain.map((e) => {
      if (!e) return null;
      const s = getComputedStyle(e);
      return { o: s.outlineStyle + " " + s.outlineWidth + " " + s.outlineColor, sh: s.boxShadow, bg: s.backgroundColor, bc: s.borderTopColor };
    });
  }
  return out;
};
const UNREACHED = () => {
  const vis = (el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 1 && r.height > 1 && s.visibility !== "hidden" && s.display !== "none";
  };
  const sel =
    "a[href], button, input:not([type=hidden]), select, textarea, summary, [tabindex], [role=switch], [role=tab], [contenteditable=true]";
  const reachedRadioGroups = new Set(
    [...document.querySelectorAll("input[type=radio][data-kb]")].map((r) => r.form?.id + "|" + r.name),
  );
  return [...document.querySelectorAll(sel)]
    .filter((el) => {
      if (el.hasAttribute("data-kb")) return false;
      if (el.disabled || el.getAttribute("aria-disabled") === "true") return false;
      if (el.getAttribute("tabindex") !== null && Number(el.getAttribute("tabindex")) < 0) return false;
      if (el.closest("[inert], [hidden]")) return false;
      if (el.type === "radio" && reachedRadioGroups.has(el.form?.id + "|" + el.name)) return false; // arrow keys
      if (!vis(el)) return false;
      return true;
    })
    .map((el) => ({
      tag: el.tagName.toLowerCase() + (el.type ? ":" + el.type : ""),
      name: (el.getAttribute("aria-label") || el.innerText || el.value || el.getAttribute("href") || "").trim().replace(/\s+/g, " ").slice(0, 50),
      tabindex: el.getAttribute("tabindex"),
    }));
};

async function walk(page) {
  await page.evaluate(() => {
    document.activeElement?.blur();
    window.scrollTo(0, 0);
  });
  await page.mouse.click(1, 1).catch(() => {}); // the page, not a control: Tab starts from the top
  await page.evaluate(() => document.activeElement?.blur());
  const stops = [];
  let looped = false;
  for (let i = 0; i < MAX; i++) {
    await page.keyboard.press("Tab");
    const s = await page.evaluate(STOP);
    if (!s) {
      looped = true; // focus left the page (body): the end of one pass
      break;
    }
    if (!s.first) {
      if (stops.length && stops[stops.length - 1].id === s.id) continue; // a date field's day / month / year parts
      looped = true;
      break;
    }
    stops.push(s);
  }
  const unf = await page.evaluate(UNFOCUSED);
  const unreached = await page.evaluate(UNREACHED);
  for (const s of stops) {
    const u = unf[s.id] || [];
    // visible indicator: an outline now (not there before), a new box-shadow, or a ring on the element's wrapper
    let how = null;
    s.focused.forEach((f, depth) => {
      if (how || !f) return;
      const b = u[depth] || {};
      if (f.ov && f.o !== b.o) how = (depth ? `ancestor${depth} ` : "") + "outline";
      else if (f.sh !== "none" && f.sh !== b.sh) how = (depth ? `ancestor${depth} ` : "") + "ring";
    });
    const f0 = s.focused[0],
      b0 = u[0] || {};
    s.indicator = how || (f0.bg !== b0.bg || f0.bc !== b0.bc ? "colour-only" : "none");
    delete s.focused;
  }
  return { stops, looped, hitMax: !looped, unreached };
}

const browser = await chromium.launch();
async function session(email) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  if (email) {
    await page.goto(BASE + "/login");
    await page.fill('input[name="email"]', email);
    await page.fill('input[name="password"]', PASSWORD);
    await page.click('button:has-text("Sign in")');
    await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 30000 });
  }
  return { ctx, page };
}

// ids from the local database, the way capture.sh finds them
const ID = {
  approved: sql("select a.id from application a join enrolment e on e.application_id = a.id where a.status = 'approved' and e.status = 'approved' and exists (select 1 from document d where d.enrolment_id = e.id and d.kind = 'admission_letter') order by a.submitted_at desc limit 1"),
  submitted: sql("select id from application where status = 'submitted' order by submitted_at desc limit 1"),
  enrolled: sql("select e.id from enrolment e where e.status = 'enrolled' and e.division_id is not null and e.application_id is not null order by e.allocated_at desc nulls last limit 1"),
  div: sql("select d.id || ' ' || d.institution_id || ' ' || d.grade_id from division d order by (select count(*) from enrolment e where e.division_id = d.id) desc limit 1").split(" "),
  pay: sql("select p.enrolment_id || ' ' || p.id || ' ' || d.id from payment p join document d on d.payment_id = p.id and d.kind = 'receipt' where p.cancelled_at is null order by p.created_at desc limit 1").split(" "),
};
const fee = ID.pay[0] || ID.enrolled;
const divUrl = ID.div[0] ? `/divisions?institution=${ID.div[1]}&grade=${ID.div[2]}&division=${ID.div[0]}` : "/divisions";

const routes = {
  public: ["/login", "/forgot-password", "/apply"],
  "admin@raiz.test": [
    "/portals", "/dashboard/admission", "/dashboard/academics", "/dashboard/fees", "/submissions", "/submissions/new",
    ...(ID.submitted ? [`/applications/${ID.submitted}`, `/applications/${ID.submitted}/fees`, `/applications/${ID.submitted}/activity`] : []),
    ...(ID.approved ? [`/applications/${ID.approved}`, `/applications/${ID.approved}/fees`, `/applications/${ID.approved}/letter`] : []),
    "/allocate", divUrl, ...(ID.div[0] ? [`/divisions/${ID.div[0]}/cards`, `/print/divisions/${ID.div[0]}`] : []),
    "/students", ...(ID.enrolled ? [`/students?open=${ID.enrolled}`] : []),
    "/masters", "/masters/staff", "/masters/staff-members", "/masters/fees",
    "/fee-collection", "/fee-collection/payments",
    ...(fee ? [`/fee-collection/${fee}`, `/fee-collection/${fee}/collect`, `/fee-collection/${fee}/statement?term=1`, `/print/statement/${fee}?term=1`] : []),
  ],
  "coordinator@raiz.test": ["/dashboard/academics", "/allocate", divUrl, "/students"],
  "accountant@raiz.test": ["/fee-collection", "/fee-collection/payments", ...(fee ? [`/fee-collection/${fee}`] : [])],
  "officer.lc@raiz.test": ["/portals", "/dashboard/admission", "/submissions", "/students"],
};

const report = { routes: [], dialogs: [] };
for (const [who, list] of Object.entries(routes)) {
  const { ctx, page } = await session(who === "public" ? null : who);
  for (const url of list) {
    const rec = { role: who === "public" ? "-" : who.split("@")[0], url: url.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, "<id>") };
    try {
      await page.goto(BASE + url, { waitUntil: "networkidle", timeout: 45000 });
      const w = await walk(page);
      Object.assign(rec, {
        reached: w.stops.length,
        noFocus: w.stops.filter((s) => s.indicator === "none").length,
        colourOnly: w.stops.filter((s) => s.indicator === "colour-only").length,
        offscreen: w.stops.filter((s) => !s.inViewport && !s.hiddenSize).length,
        unreachable: w.unreached.length,
        hitMax: w.hitMax,
        problems: {
          noFocus: w.stops.filter((s) => s.indicator === "none").map((s) => `${s.tag} "${s.name}"`),
          colourOnly: w.stops.filter((s) => s.indicator === "colour-only").map((s) => `${s.tag} "${s.name}"`),
          offscreen: w.stops.filter((s) => !s.inViewport && !s.hiddenSize).map((s) => `${s.tag} "${s.name}"`),
          unreachable: w.unreached.map((u) => `${u.tag} "${u.name}"`),
        },
        stops: w.stops.map((s) => `${s.tag}|${s.name}|${s.indicator}|${s.inViewport ? "in" : "out"}`),
      });
    } catch (e) {
      rec.error = String(e).slice(0, 200);
    }
    report.routes.push(rec);
  }
  await ctx.close();
}

// ---- dialogs
// a modal <dialog> hands Tab to the browser's own controls after its last element: that shows as <body>, not a leak
const ACTIVE_IN = (sel) => !document.activeElement || document.activeElement === document.body || !!document.activeElement.closest(sel);
async function dialogCheck(page, name, { open, sel, close = "Escape", opener }) {
  const r = { name };
  try {
    await open();
    await page.waitForSelector(sel, { timeout: 8000 });
    await page.waitForTimeout(300);
    r.focusMovedIn = await page.evaluate(ACTIVE_IN, sel);
    r.focusedOnOpen = await page.evaluate(() => {
      const a = document.activeElement;
      return a ? `${a.tagName.toLowerCase()} "${(a.getAttribute("aria-label") || a.innerText || a.name || "").trim().slice(0, 30)}"` : "none";
    });
    let inside = true;
    const n = await page.evaluate((s) => document.querySelector(s).querySelectorAll("a[href],button,input,select,textarea,[tabindex]").length, sel);
    for (let i = 0; i < n + 4; i++) {
      await page.keyboard.press("Tab");
      if (!(await page.evaluate(ACTIVE_IN, sel))) inside = false;
    }
    r.tabStaysInside = inside;
    if (close === "Escape") await page.keyboard.press("Escape");
    else await page.getByRole("button", { name: close, exact: true }).first().focus().then(() => page.keyboard.press("Enter"));
    await page.waitForTimeout(600);
    r.closed = (await page.locator(sel).count()) === 0 || !(await page.locator(sel).first().isVisible());
    if (opener) {
      r.focusReturnedToOpener = await page.evaluate(() => document.activeElement?.hasAttribute("data-kb-opener") ?? false);
      r.focusAfterClose = await page.evaluate(() => {
        const a = document.activeElement;
        return a ? `${a.tagName.toLowerCase()} "${(a.getAttribute("aria-label") || a.innerText || "").trim().slice(0, 30)}"` : "none";
      });
    } else {
      r.focusAfterClose = await page.evaluate(() => {
        const a = document.activeElement;
        return a ? `${a.tagName.toLowerCase()} "${(a.getAttribute("aria-label") || a.innerText || "").trim().slice(0, 30)}"` : "none";
      });
    }
  } catch (e) {
    r.error = String(e).slice(0, 200);
  }
  report.dialogs.push(r);
}
const tagOpener = (page, locator) =>
  locator.evaluate((el) => {
    document.querySelectorAll("[data-kb-opener]").forEach((e) => e.removeAttribute("data-kb-opener"));
    el.setAttribute("data-kb-opener", "1");
    el.focus();
  });

{
  const { ctx, page } = await session("admin@raiz.test");
  // 1 the lock switch's confirm dialog (application, masters, student record, fee lines); open with Enter, close with Esc
  const locks = [
    ["Lock switch (application, new)", ID.submitted && `/applications/${ID.submitted}`],
    ["Lock switch (masters)", "/masters"],
    ["Lock switch (student record)", ID.enrolled && `/students?open=${ID.enrolled}`],
    ["Lock switch (fee lines F2)", fee && `/fee-collection/${fee}`],
  ];
  for (const [name, url] of locks) {
    if (!url) continue;
    await page.goto(BASE + url, { waitUntil: "networkidle" });
    const sw = page.locator('button[role="switch"]').first();
    if (!(await sw.count())) { report.dialogs.push({ name, error: "no switch on page" }); continue; }
    await tagOpener(page, sw);
    await dialogCheck(page, name, {
      sel: '[role="alertdialog"]',
      opener: true,
      open: () => page.keyboard.press("Enter"),
    });
    // the Cancel button path too (once)
    if (name.includes("masters")) {
      await tagOpener(page, sw);
      await dialogCheck(page, name + " via Cancel", { sel: '[role="alertdialog"]', opener: true, close: "Cancel", open: () => page.keyboard.press("Space") });
    }
  }
  // 2 the account menu (not modal: Tab leaves it by design); Escape returns to the button
  await page.goto(BASE + "/dashboard/admission", { waitUntil: "networkidle" });
  {
    const r = { name: "Account menu" };
    const t = page.getByTestId("account-menu");
    await tagOpener(page, t);
    await page.keyboard.press("Enter");
    r.opened = await t.getAttribute("aria-expanded");
    await page.keyboard.press("Tab");
    r.tabGoesToSignOut = await page.evaluate(() => /sign out/i.test(document.activeElement?.innerText || ""));
    await page.keyboard.press("Escape");
    await page.waitForTimeout(200);
    r.closedOnEsc = (await t.getAttribute("aria-expanded")) === "false";
    r.focusReturnedToOpener = await page.evaluate(() => document.activeElement?.hasAttribute("data-kb-opener"));
    // when Tab walks out of an open menu does it close? (it stays open: a note, not a failure)
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    r.openAfterTabbingOut = (await t.getAttribute("aria-expanded")) === "true";
    report.dialogs.push(r);
  }
  // 3 a Disclosure: Request info
  if (ID.submitted) {
    await page.goto(BASE + `/applications/${ID.submitted}`, { waitUntil: "networkidle" });
    const r = { name: "Disclosure (Request info)" };
    const b = page.locator('button[aria-expanded]', { hasText: /^Request info$/ });
    if (await b.count()) {
      await tagOpener(page, b);
      await page.keyboard.press("Enter");
      r.expanded = await b.getAttribute("aria-expanded");
      await page.keyboard.press("Tab");
      r.tabEntersPanel = await page.evaluate(() => {
        const b = document.querySelector("[data-kb-opener]");
        const p = document.getElementById(b.getAttribute("aria-controls"));
        return !!p && p.contains(document.activeElement);
      });
      await b.focus();
      await page.keyboard.press("Escape");
      r.closedOnEsc = (await b.getAttribute("aria-expanded")) === "false";
      await page.keyboard.press("Enter");
      r.closedOnSecondEnter = (await b.getAttribute("aria-expanded")) === "false";
      r.focusStaysOnButton = await page.evaluate(() => document.activeElement?.hasAttribute("data-kb-opener"));
    } else r.error = "no Request info button";
    report.dialogs.push(r);
  }
  // 4 URL dialogs: focus in, Tab trapped, Esc closes (no opener: the page is reloaded onto it)
  if (ID.pay[1]) {
    await dialogCheck(page, "Receipt dialog (?receipt=)", {
      sel: "dialog[open]",
      open: () => page.goto(BASE + `/fee-collection/${ID.pay[0]}?receipt=${ID.pay[2]}`, { waitUntil: "networkidle" }),
    });
    await dialogCheck(page, "Receipt dialog via Close", {
      sel: "dialog[open]",
      close: "Close",
      open: () => page.goto(BASE + `/fee-collection/${ID.pay[0]}?receipt=${ID.pay[2]}`, { waitUntil: "networkidle" }),
    });
    await page.goto(BASE + `/fee-collection/${ID.pay[0]}`, { waitUntil: "networkidle" });
    const co = page.getByTestId("cancel-receipt").first();
    if (await co.count()) {
      await tagOpener(page, co);
      await dialogCheck(page, "Cancel receipt dialog from its link", { sel: "dialog[open]", opener: true, open: () => page.keyboard.press("Enter") });
    }
    await dialogCheck(page, "Cancel receipt dialog (?cancel=)", {
      sel: "dialog[open]",
      open: () => page.goto(BASE + `/fee-collection/${ID.pay[0]}?cancel=${ID.pay[1]}`, { waitUntil: "networkidle" }),
    });
  }
  if (ID.enrolled) {
    await dialogCheck(page, "Allocated dialog (?allocated=)", {
      sel: "dialog[open]",
      open: () => page.goto(BASE + `/allocate?allocated=${ID.enrolled}`, { waitUntil: "networkidle" }),
    });
  }
  // the page behind a modal is inert: Tab from the dialog never reaches the sidebar (checked above as tabStaysInside)
  await ctx.close();
}
await browser.close();

writeFileSync(process.argv[2] || "/tmp/keyboard-report.json", JSON.stringify(report, null, 1));
const pad = (s, n) => String(s).padEnd(n).slice(0, n);
console.log(pad("role", 12), pad("route", 52), "reached noFocus colourOnly offscr unreach");
for (const r of report.routes)
  console.log(pad(r.role, 12), pad(r.url, 52), r.error ? "ERROR " + r.error : [r.reached, r.noFocus, r.colourOnly, r.offscreen, r.unreachable].join("\t") + (r.hitMax ? "  (hit max)" : ""));
console.log("\nDialogs");
for (const d of report.dialogs) console.log(JSON.stringify(d));
