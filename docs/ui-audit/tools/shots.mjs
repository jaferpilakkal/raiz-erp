// UI audit: screenshot every route at 1440x900 and measure what renders. Local stack and seed users only.
// Run through capture.sh (it supplies the ids and the seed password). Output: <out>/shots, <out>/full, <out>/html,
// <out>/metrics.json.
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { chromium } from "@playwright/test";

const BASE = process.env.BASE_URL || "http://localhost:3100";
const PHONE = process.argv.includes("--375"); // the same capture at 375 x 812 (plan §11: no page wider than 375 px)
const args = process.argv.slice(2).filter((a) => !a.startsWith("--") || a === "--money");
const OUT = args[0] || (PHONE ? "docs/ui-audit/evidence-375" : "docs/ui-audit/evidence");
const VIEWPORT = PHONE ? { width: 375, height: 812 } : { width: 1440, height: 900 };
const PASSWORD = process.env.SEED_PASSWORD;
const E = process.env;
const MONEY = args[0] === "--money"; // capture.sh's first call: make the money data, capture nothing
const AFTER = process.argv.includes("--after"); // its last calls: a child who asked for a refund has left
if (!MONEY) for (const d of ["shots", "full", "html"]) mkdirSync(path.join(OUT, d), { recursive: true });

/* global document, getComputedStyle, innerHeight, innerWidth, scrollY, NodeFilter, fetch */
const measure = () => {
  const cs = (el) => getComputedStyle(el);
  const vis = (el) => {
    const r = el.getBoundingClientRect();
    return r.width > 1 && r.height > 1 && cs(el).visibility !== "hidden";
  };
  const sizes = {};
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let n;
  while ((n = walker.nextNode())) {
    const t = n.textContent.trim();
    const el = n.parentElement;
    if (!t || !el || !vis(el) || el.closest("script,style,noscript")) continue;
    const s = cs(el);
    const key = `${parseFloat(s.fontSize)}px/${s.fontWeight}`;
    sizes[key] = (sizes[key] || 0) + t.length;
  }
  const trs = [...document.querySelectorAll("main tbody tr")].filter(vis);
  const rows = trs.map((r) => Math.round(r.getBoundingClientRect().height));
  const inView = trs.filter((r) => {
    const b = r.getBoundingClientRect();
    return b.top >= 0 && b.bottom <= innerHeight;
  }).length;
  const controls = [
    ...document.querySelectorAll(
      "main input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=file]), main select, main textarea, main button, main summary, main a[data-slot], main a[class*='min-h-']",
    ),
  ]
    .filter(vis)
    .map((el) => ({
      tag: el.tagName.toLowerCase() + (el.type && el.tagName !== "A" ? ":" + el.type : ""),
      h: Math.round(el.getBoundingClientRect().height),
      w: Math.round(el.getBoundingClientRect().width),
      radius: cs(el).borderTopLeftRadius,
      fs: cs(el).fontSize,
      top: Math.round(el.getBoundingClientRect().top + scrollY),
      text: (el.innerText || el.placeholder || el.getAttribute("aria-label") || el.name || "").trim().slice(0, 32),
      bg: cs(el).backgroundColor,
      value: el.tagName === "SELECT" ? el.options[el.selectedIndex]?.text : el.type === "radio" ? undefined : el.value,
    }));
  const checked = [...document.querySelectorAll("main input[type=radio]:checked")].map(
    (r) => `${r.name}=${r.value}`,
  );
  const radii = {};
  const surfaces = {};
  for (const el of document.querySelectorAll("main *")) {
    if (!vis(el)) continue;
    const s = cs(el);
    const r = s.borderTopLeftRadius;
    const bordered = s.borderTopWidth !== "0px" && s.borderTopStyle !== "none";
    const filled = s.backgroundColor !== "rgba(0, 0, 0, 0)";
    if (r !== "0px" && (bordered || filled)) radii[r] = (radii[r] || 0) + 1;
    const b = el.getBoundingClientRect();
    if (b.width > 200 && b.height > 60 && (bordered || filled) && r !== "0px") {
      const key = `${s.backgroundColor}|${bordered ? s.borderTopStyle + " " + s.borderTopColor : "none"}|r${r}|sh:${s.boxShadow === "none" ? "0" : "1"}`;
      surfaces[key] = (surfaces[key] || 0) + 1;
    }
  }
  const h1 = document.querySelector("h1");
  const main = document.querySelector("main");
  const inner = main?.firstElementChild;
  const scrollers = [...document.querySelectorAll(".overflow-x-auto")]
    .filter(vis)
    .map((el) => ({
      tag: el.tagName.toLowerCase(),
      label: el.getAttribute("aria-label"),
      scroll: el.scrollWidth,
      client: el.clientWidth,
    }))
    .filter((o) => o.scroll > o.client + 1);
  // elements wider than their box (content spilling out, not a scroller doing its job) and the page against the window
  const wide = [...document.querySelectorAll("body *")]
    .filter((el) => vis(el) && !el.closest(".overflow-x-auto") && cs(el).overflowX === "visible")
    .filter((el) => el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0)
    .slice(0, 20)
    .map((el) => ({
      tag: el.tagName.toLowerCase() + (el.className && typeof el.className === "string" ? "." + el.className.split(/\s+/)[0] : ""),
      scroll: el.scrollWidth,
      client: el.clientWidth,
      text: (el.innerText || "").trim().slice(0, 32),
    }));
  const pageW = document.documentElement.scrollWidth;
  const td = document.querySelector("main tbody td");
  const th = document.querySelector("main thead th");
  const label = document.querySelector("main label > span, main dt");
  const value = document.querySelector("main dd");
  const nav = [...document.querySelectorAll("nav[aria-label=Main] a, nav[aria-label=Main] p")].map(
    (e) => (e.tagName === "P" ? "# " : "") + e.innerText.trim() + (e.getAttribute("aria-current") ? " *" : ""),
  );
  const active = document.querySelector("nav[aria-label=Main] a[aria-current=page]");
  const mk = (t) => {
    const s = document.createElement("span");
    s.style.cssText =
      "font-variant-numeric:tabular-nums;font-size:100px;position:absolute;visibility:hidden;white-space:nowrap";
    s.textContent = t;
    document.body.append(s);
    const w = s.getBoundingClientRect().width;
    s.remove();
    return Math.round(w);
  };
  const who = document.querySelector("aside .truncate");
  const numCells = [...document.querySelectorAll("main tbody td")]
    .filter((c) => vis(c) && /^[−-]?[\d,]+(\.\d+)?$/.test(c.innerText.trim()))
    .map((c) => cs(c).textAlign);
  return {
    h1: h1 ? { text: h1.innerText.slice(0, 60), fs: cs(h1).fontSize, fw: cs(h1).fontWeight, lh: cs(h1).lineHeight } : null,
    h2s: [...document.querySelectorAll("main h2")]
      .filter(vis)
      .map((h) => `${h.innerText.trim().slice(0, 50)} [${cs(h).fontSize}/${cs(h).fontWeight}]`),
    body: {
      font: cs(document.body).fontFamily.slice(0, 50),
      fs: cs(document.body).fontSize,
      lh: cs(document.body).lineHeight,
      bg: cs(document.body).backgroundColor,
    },
    sizes,
    rows,
    inView,
    controls,
    checked,
    radii,
    surfaces,
    scrollers,
    wide,
    pageW,
    pageTooWide: pageW > innerWidth,
    td: td ? { fs: cs(td).fontSize, lh: cs(td).lineHeight, pad: cs(td).padding, fvn: cs(td).fontVariantNumeric } : null,
    th: th ? { fs: cs(th).fontSize, fw: cs(th).fontWeight, bg: cs(th).backgroundColor } : null,
    label: label ? { fs: cs(label).fontSize, fw: cs(label).fontWeight, color: cs(label).color } : null,
    value: value ? { fs: cs(value).fontSize, fw: cs(value).fontWeight, color: cs(value).color } : null,
    numericCellAlign: numCells.reduce((a, k) => ((a[k] = (a[k] || 0) + 1), a), {}),
    docH: document.documentElement.scrollHeight,
    contentBottom: inner ? Math.round(inner.getBoundingClientRect().bottom + scrollY) : null,
    mainW: main ? Math.round(main.getBoundingClientRect().width) : null,
    innerW: inner ? Math.round(inner.getBoundingClientRect().width) : null,
    nav,
    active: active
      ? { bg: cs(active).backgroundColor, color: cs(active).color, shadow: cs(active).boxShadow.slice(0, 60) }
      : null,
    who: who ? { text: who.innerText, clipped: who.scrollWidth > who.clientWidth } : null,
    tabular: { 1: mk("1111111111"), 8: mk("8888888888"), 0: mk("0000000000"), 7: mk("7777777777") },
    dots: (main?.innerText.match(/·/g) || []).length,
    words: (main?.innerText.trim().split(/\s+/) || []).length,
    text: main?.innerText.slice(0, 6000),
  };
};

const pageHtml = () => {
  const doc = document.documentElement.cloneNode(true);
  doc.querySelectorAll("script, link[rel=preload], link[rel=modulepreload]").forEach((e) => e.remove());
  doc.querySelectorAll("link[rel=stylesheet]").forEach((l) => l.setAttribute("href", "app.css"));
  return "<!doctype html>" + doc.outerHTML;
};
const pageCss = async () =>
  (
    await Promise.all(
      [...document.querySelectorAll("link[rel=stylesheet]")].map((l) => fetch(l.href).then((r) => r.text())),
    )
  ).join("\n");

const browser = await chromium.launch();
const results = {};
const ids = {};
let cssSaved = false;

async function session(email, signIn = "/login") {
  const ctx = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on("dialog", (d) => d.accept());
  if (email) {
    await page.goto(BASE + signIn);
    await page.fill('input[name="email"]', email);
    await page.fill('input[name="password"]', PASSWORD);
    await page.click('button:has-text("Sign in")');
    await page.waitForURL((u) => !u.pathname.startsWith(signIn), { timeout: 30000 });
  }
  return { ctx, page };
}

// The e2e money specs delete their payments when they finish, so the fee screens would be captured empty. A few
// payments are made here through the app's own screens, on that suite's leftover "Moneyback" students (transport
// from Baniyas, 330 a month), the way tests/e2e/money-back.spec.ts does: a receipt cancelled, an overpaid term
// refunded, one carried, one left overpaid, and a part payment in cash.
if (MONEY) {
  const [cancelled, refunded, carried, overpaid, part] = (E.MONEY_IDS || "").split(",");
  const { page } = await session("admin@raiz.test");
  page.setDefaultTimeout(30000);
  const figure = async (loc) => Number((await loc.textContent()).replace(/\D/g, ""));
  // without an amount: what the term still owes (nothing when it is paid, so a second run does not pay twice)
  const pay = async (id, term, amount, mode = "POS") => {
    await page.goto(`${BASE}/fee-collection/${id}`);
    const card = page.getByTestId(`term-${term}`);
    amount ??= (await figure(card.locator("p").nth(1))) - (await figure(card.locator("dd").first()));
    if (amount <= 0) return;
    await page.goto(`${BASE}/fee-collection/${id}/collect`);
    await page.getByLabel("Amount (AED)").fill(String(amount));
    await page.getByRole("group", { name: "Payment method" }).getByText(mode, { exact: true }).click(); // no method is chosen at first (13c.2)
    if (mode !== "Cash") await page.getByLabel("Reference").fill(`AUDIT-${term}`);
    await page.getByRole("button", { name: /^Save payment/ }).click();
    // an amount above what is pending asks first (requirements P2.5)
    const ahead = page.getByRole("alertdialog").getByRole("button", { name: "Save payment" });
    await Promise.race([page.waitForURL(/\?receipt=/), ahead.waitFor().then(() => ahead.click())]);
    await page.waitForURL(/\?receipt=/);
  };
  // Terms 1 and 2 paid, then a Term 2 month of transport unticked (the last one still ticked: the e2e suite leaves
  // December unticked on some of these students): Term 2 is overpaid by 330
  const overpay = async (id) => {
    await pay(id, 1);
    await pay(id, 2);
    await page.goto(`${BASE}/fee-collection/${id}`);
    await page.getByRole("switch", { name: "Unlock Fee lines and months" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Unlock", exact: true }).click(); // the app asks first (stage 3)
    await page.getByRole("checkbox", { name: /^Transportation fee (Sep|Oct|Nov|Dec)$/, checked: true }).last().uncheck();
    await page.getByLabel(/^Reason/).fill("family away in December");
    await page.getByTestId("fee-lines").getByRole("button", { name: "Save" }).click();
    await page.getByTestId("overpaid-2").waitFor();
  };
  const step = async (name, id, fn) => {
    if (!id) return console.log("skip money", name, "(no student left for it)");
    try {
      await fn(id);
      console.log("ok   money", name, id);
    } catch (e) {
      console.log("FAIL money", name, String(e).slice(0, 300));
    }
  };
  await step("cancelled receipt", cancelled, async (id) => {
    await pay(id, 1);
    await page.goto(`${BASE}/fee-collection/${id}`);
    await page.getByTestId("payment").getByRole("link").first().click(); // its receipt, which holds Cancel receipt
    await page.getByTestId("cancel-receipt").click();
    await page.getByLabel("Reason").fill("keyed against the wrong student");
    await page.getByRole("button", { name: "Cancel receipt" }).click();
    await page.getByTestId("cancelled-note").waitFor();
  });
  await step("refund", refunded, async (id) => {
    await overpay(id);
    await page.getByTestId("refund-2").click();
    await page.getByRole("radio", { name: /transfer/i }).check();
    await page.getByLabel("Reference").fill("AUDIT-RF");
    await page.getByLabel("Reason").fill("family left in December");
    await page.getByRole("button", { name: "Record refund" }).click();
    await page.getByTestId("refund-row").waitFor();
  });
  await step("carry", carried, async (id) => {
    await overpay(id);
    await page.getByTestId("carry-2").click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Carry", exact: true }).click();
    await page.getByTestId("carry-row").first().waitFor();
  });
  await step("overpaid", overpaid, overpay);
  await step("part payment", part, (id) => pay(id, 1, 1000, "Cash"));
  await browser.close();
  process.exit(0);
}

async function cap(page, name, url, prep) {
  try {
    if (url) await page.goto(BASE + url, { waitUntil: "networkidle", timeout: 45000 });
    if (prep) await prep(page);
    await page.waitForTimeout(350);
    await page.evaluate(() => document.fonts.ready);
    const m = await page.evaluate(measure);
    m.url = page.url().replace(BASE, "");
    await page.screenshot({ path: path.join(OUT, "shots", name + ".png") });
    await page.screenshot({ path: path.join(OUT, "full", name + ".jpg"), fullPage: true, type: "jpeg", quality: 60 });
    writeFileSync(path.join(OUT, "html", name + ".html"), await page.evaluate(pageHtml));
    if (!cssSaved) {
      writeFileSync(path.join(OUT, "html", "app.css"), await page.evaluate(pageCss));
      cssSaved = true;
    }
    results[name] = m;
    console.log("ok  ", name, m.url);
  } catch (e) {
    results[name] = { error: String(e).slice(0, 300), url };
    console.log("FAIL", name, String(e).slice(0, 160));
  }
}

const firstHref = (page, re) =>
  page.evaluate((src) => {
    const r = new RegExp(src);
    const a = [...document.querySelectorAll("main a[href]")].find((x) => r.test(x.getAttribute("href")));
    return a ? a.getAttribute("href") : null;
  }, re.source);
const unlockBy = (label) => async (page) => {
  const sw = label ? page.locator(`button[role="switch"][aria-label="${label}"]`) : page.locator('button[role="switch"]');
  await sw.first().click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Unlock", exact: true }).click(); // the app asks first (stage 3)
  await page.waitForSelector('section[data-unlocked="true"] form', { timeout: 15000 });
  await page.locator('section[data-unlocked="true"]').first().scrollIntoViewIfNeeded();
};

// ---- a child who left with a refund waiting: what screen 12 and the approver see, and the day of return
if (AFTER) {
  const child = (status) => `/students?status=${status}&open=${E.OVERPAID}`;
  if (E.OVERPAID && !PHONE) {
    const { ctx, page } = await session("officer.both@raiz.test");
    await page.goto(`${BASE}/fee-collection/${E.OVERPAID}`);
    await page.getByTestId("request-refund-2").click();
    await page.getByRole("dialog").getByLabel("Reason").fill("family left in December");
    await page.getByRole("dialog").getByRole("button", { name: "Request refund" }).click();
    await page.getByTestId("request-state-2").waitFor();
    await page.goto(BASE + child("approved"));
    await page.getByTestId("change-status").getByLabel("Reason").fill("Family moved abroad");
    await page.getByRole("button", { name: "Update status" }).click();
    await page.getByLabel("Day of return").waitFor();
    await ctx.close();
  }
  const { page } = await session("admin@raiz.test");
  if (E.OVERPAID) await cap(page, "33-students-withdrawn", child("withdrawn"));
  if (E.OVERPAID) await cap(page, "64-refund-requests-waiting", "/fee-collection/refund-requests");
  // Y1 and Y2 (stage 5), in the next school year capture.sh has added by now
  const rlc = "22222222-2222-4222-8222-222222222222";
  const y2 = await session("coordinator@raiz.test");
  await cap(y2.page, "26-re-registration", "/re-registration/grades");
  if (E.MOVES_UP) await cap(y2.page, "27-re-registration-stays", `/re-registration/grades?stays=${E.MOVES_UP}`);
  // Y7 and Y8: next year's classes and buses
  const nextYear = `/divisions?institution=${rlc}&grade=all&year=2028-2029`;
  await cap(y2.page, "26a-divisions-next-year", nextYear);
  if (E.MOVE_FROM)
    await cap(y2.page, "26b-move-class", `${nextYear}&move=1&from=${E.MOVE_FROM}&to=${E.MOVE_TO}`);
  await cap(y2.page, "26c-allocate-next-year", "/allocate?year=2028-2029");
  const y8 = await session("transport.lc@raiz.test");
  const riders = `/transport/students?institution=${rlc}`;
  await cap(y8.page, "74a-transport-next-year", `${riders}&year=2028-2029`);
  await cap(y8.page, "74b-transport-next-year-kept", `${riders}&year=2028-2029&tab=kept`);
  await cap(y8.page, "74c-transport-this-year", riders);
  const y1 = await session("admin.lc@raiz.test");
  await cap(y1.page, "45c-masters-years-admin", `/masters?id=${rlc}`);
  await cap(y1.page, "45d-masters-rereg-window", `/masters?id=${rlc}&rereg=1`);
  // Y9 and Y10: what the night does, a child who waits after it, and one who has left
  await cap(y1.page, "30c-year-end", "/students/year-end");
  if (E.WAITS) {
    await cap(y1.page, "30d-year-end-decide", `/students/year-end?institution=${rlc}&decide=${E.WAITS}`, (page) =>
      page.getByRole("radio", { name: "Not coming back" }).check(),
    );
    await cap(y1.page, "30e-re-register-waiting", `/re-registration/${E.WAITS}`);
  }
  if (E.LEFT) await cap(y1.page, "33a-students-left", `/students?status=withdrawn&open=${E.LEFT}`);
  // Y11: what earlier years still owe, for the office and for the parent
  await cap(page, "50a-fee-accounts-earlier-years", "/fee-collection");
  await cap(y1.page, "50b-fee-accounts-earlier-year", "/fee-collection"); // one institution
  await cap(page, "10-dashboard-fees-earlier-years", "/dashboard/fees");
  // Y3 and Y4: the parent's question and the page of one child, then the answer sent by the last pass
  if (E.FAMILY_EMAIL) {
    const y3 = await session(E.FAMILY_EMAIL, "/family/sign-in");
    await cap(y3.page, "86-family-fees-last-year", "/family/fees");
    const child = `/family/re-register/${E.MOVES_UP}`;
    await cap(y3.page, "80-family-next-year", "/family");
    await cap(y3.page, "81-family-not-coming", `/family?dialog=leaving&child=${E.MOVES_UP}`);
    await cap(y3.page, "82-family-re-register", child);
    await cap(y3.page, "83-family-re-register-home", child, async (page) => {
      await page.getByRole("button", { name: "Change Home" }).click();
      await page.getByLabel("Transport: yes").check(); // with the pick-up point, the map and next year's price
      await page.getByRole("button", { name: "Place the pin at the centre of the map" }).click();
      await page.getByRole("dialog").evaluate((d) => d.scrollTo(0, d.scrollHeight));
      await page.waitForTimeout(1500); // the map's squares
    });
    await cap(y3.page, "85-family-re-register-id", child, (page) =>
      page.getByRole("button", { name: "Change Emirates ID and photo" }).click(),
    );
    await cap(y1.page, "28-re-registration-office", `/re-registration/${E.MOVES_UP}`);
    // Y5 and Y6: who has answered, the window, and the answers that wait for approval
    await cap(y1.page, "29a-rereg-not-answered", "/re-registration");
    await cap(y1.page, "29b-rereg-answer-window", `/re-registration?answer=${E.MOVES_UP}`);
    await cap(y1.page, "29c-rereg-re-registered", "/re-registration?tab=re_registered");
    await cap(y1.page, "29d-rereg-not-coming", "/re-registration?tab=not_coming_back");
    await cap(y1.page, "29e-submissions-year", "/submissions?year=2028-2029");
    await cap(y1.page, "29f-submissions-year-chosen", "/submissions?year=2028-2029&type=re_registration", (page) =>
      page.getByRole("checkbox", { name: "Select every form that can be approved" }).check(),
    );
    if (PHONE) {
      await y3.page.goto(BASE + child);
      await y3.page.getByRole("button", { name: /^Re-register / }).click();
      await y3.page.waitForURL((u) => u.pathname === "/family", { timeout: 30000 });
      await cap(y3.page, "84-family-next-year-sent", "/family");
    }
  }
  await browser.close();
  process.exit(0);
}

// ---- public pages
{
  const { ctx, page } = await session(null);
  await cap(page, "01-login", "/login");
  await cap(page, "02-forgot-password", "/forgot-password");
  await cap(page, "03-apply", "/apply");
  await cap(page, "05-apply-filled", "/apply", async (p) => {
    await p.locator('select[name="institutionId"]').selectOption({ index: 1 });
    await p.getByLabel("Name of the student").fill("Aisha Rahman");
    await p.getByLabel("Name of the father").fill("Imran Rahman");
    await p.getByLabel("Villa details").scrollIntoViewIfNeeded();
  });
  await cap(page, "05b-apply-kept", "/apply"); // the same phone again: its answers come back (lib/applications/draft.ts)
  await cap(page, "05c-apply-review", "/apply", async (p) => {
    await p.locator('select[name="gradeId"]').selectOption({ index: 1 });
    await p.getByLabel("New admission").check();
    await p.getByLabel("Date of birth").fill("2022-03-14");
    await p.getByLabel("Gender").selectOption("girl");
    await p.getByLabel("Nationality & state").fill("Indian, Kerala");
    await p.getByLabel("Email ID").first().fill("parent@example.com");
    await p.getByLabel("Mobile number").fill("50 000 0000");
    await p.locator('select[name="areaId"]').selectOption({ index: 1 });
    await p.getByLabel("Villa details").fill("Villa 1, Street 2");
    await p.getByRole("button", { name: "Review", exact: true }).click();
  });
  await cap(page, "04-apply-done", "/apply/done?ref=JX5U-F8V2");
  await ctx.close();
}

// ---- super admin: every staff route
{
  const { ctx, page } = await session("admin@raiz.test");
  // the portal menu (ADR-052), then each portal's dashboard: the first page behind its tile
  await cap(page, "09-portals", "/portals");
  await cap(page, "10-dashboard", "/dashboard/admission");
  await cap(page, "10-dashboard-academics", "/dashboard/academics");
  await cap(page, "10-dashboard-fees", "/dashboard/fees");
  await cap(page, "10-settings-first", "/masters");
  await cap(page, "11-submissions", "/submissions");
  await page.goto(BASE + "/submissions?status=submitted", { waitUntil: "networkidle" });
  ids.submitted = (await firstHref(page, /^\/applications\/[0-9a-f-]+$/))?.split("/")[2];
  ids.approved = E.APP_APPROVED;
  await cap(page, "11c-submissions-empty", "/submissions?q=nobody+by+this+name");
  await cap(page, "12-submissions-new", "/submissions/new");
  if (ids.submitted) {
    await cap(page, "13-application-details-open", `/applications/${ids.submitted}`);
    await cap(page, "14-application-fees-open", `/applications/${ids.submitted}/fees`);
    await cap(page, "15-application-activity", `/applications/${ids.submitted}/activity`);
    await cap(page, "16-application-request-info", `/applications/${ids.submitted}`, async (p) => {
      await p.getByRole("button", { name: "Request info", exact: true }).click();
    });
  }
  if (ids.approved) {
    await cap(page, "17-application-details-approved", `/applications/${ids.approved}`);
    await cap(page, "18-application-fees-approved", `/applications/${ids.approved}/fees`);
    await cap(page, "19-application-letter", `/applications/${ids.approved}/letter`);
  }
  await cap(page, "20-allocate", "/allocate");
  if (E.ENROLLED) await cap(page, "21-allocate-dialog", `/allocate?allocated=${E.ENROLLED}`);
  const div = E.DIVISION ? `/divisions?institution=${E.DIV_INST}&grade=${E.DIV_GRADE}&division=${E.DIVISION}` : "/divisions";
  await cap(page, "22-divisions", div);
  if (E.DIVISION) {
    await cap(page, "23-division-unlocked", div, unlockBy());
    await cap(page, "24-cards", `/divisions/${E.DIVISION}/cards`);
    await cap(page, "25-print-class-list", `/print/divisions/${E.DIVISION}`);
  }
  await cap(page, "30-students", "/students");
  if (E.ENROLLED) {
    await cap(page, "31-students-open", `/students?open=${E.ENROLLED}`);
    await cap(page, "32-students-record-unlocked", `/students?open=${E.ENROLLED}`, unlockBy("Unlock Student"));
  }
  await cap(page, "40-masters-institutions", "/masters");
  await cap(page, "41-masters-institution-unlocked", "/masters", unlockBy());
  await cap(page, "42-masters-receipts-unlocked", "/masters", async (p) => {
    await p.locator('button[role="switch"]').nth(1).click();
    await p.getByRole("alertdialog").getByRole("button", { name: "Unlock", exact: true }).click();
    await p.waitForSelector('section[data-unlocked="true"] form', { timeout: 15000 });
    await p.locator('section[data-unlocked="true"]').first().scrollIntoViewIfNeeded();
  });
  const box = (title) => async (p) => {
    await p.getByRole("switch", { name: new RegExp(`^Unlock ${title}`) }).click();
    await p.getByRole("alertdialog").getByRole("button", { name: "Unlock", exact: true }).click();
    await p.waitForSelector('section[data-unlocked="true"] form', { timeout: 15000 });
    await p.locator('section[data-unlocked="true"]').first().scrollIntoViewIfNeeded();
  };
  await cap(page, "43-masters-programs-unlocked", "/masters", box("Programs & grades"));
  await cap(page, "44-masters-areas-unlocked", "/masters", box("Transport areas"));
  await cap(page, "45b-masters-years-unlocked", "/masters", box("Academic years"));
  await cap(page, "46-masters-staff-access", "/masters/staff");
  await cap(page, "47-masters-staff-members", "/masters/staff-members");
  const fees = `/masters/fees${E.DIV_INST ? `?inst=${E.DIV_INST}` : ""}`;
  await cap(page, "48-masters-fees", fees);
  await cap(page, "49-masters-fees-unlocked", fees, unlockBy());
  await cap(page, "50-fee-students", "/fee-collection");
  await cap(page, "51-fee-students-find", "/fee-collection", async (p) => {
    await p.fill("#find", "a");
    await p.waitForSelector('[data-testid="suggestions"]');
  });
  const f2 = E.PAID_ENROLMENT || E.ENROLLED;
  if (f2) {
    await cap(page, "52-student-fees", `/fee-collection/${f2}`);
    await cap(page, "53-student-fees-lines-unlocked", `/fee-collection/${f2}`, unlockBy("Unlock Fee lines and months"));
    await cap(page, "56-term-statement", `/fee-collection/${f2}/statement?term=1`);
    await cap(page, "57-print-statement", `/print/statement/${f2}?term=1`);
    if (E.RECEIPT_DOC) await cap(page, "58-receipt-dialog", `/fee-collection/${f2}?receipt=${E.RECEIPT_DOC}`);
    if (E.PAYMENT) await cap(page, "59-cancel-receipt-dialog", `/fee-collection/${f2}?cancel=${E.PAYMENT}`);
  }
  await page.goto(BASE + "/fee-collection?payment=overpaid", { waitUntil: "networkidle" });
  let over = await firstHref(page, /^\/fee-collection\/[0-9a-f-]+$/);
  // the list shows a term as overpaid only once it is due: before the year starts, capture.sh's candidate stands in
  if (!over && E.OVERPAID) {
    await page.goto(`${BASE}/fee-collection/${E.OVERPAID}`, { waitUntil: "networkidle" });
    if (await page.locator('[data-testid^="overpaid-"]').count()) over = `/fee-collection/${E.OVERPAID}`;
  }
  if (over) {
    await cap(page, "60-student-fees-overpaid", over);
    const refund = await firstHref(page, /\?refund=\d$/);
    if (refund) await cap(page, "61-refund-dialog", refund);
  }
  await page.goto(BASE + "/fee-collection?payment=pending", { waitUntil: "networkidle" });
  const owing = (await firstHref(page, /^\/fee-collection\/[0-9a-f-]+$/)) || (f2 && `/fee-collection/${f2}`);
  if (owing) {
    await cap(page, "54-collect-fee", `${owing}/collect`);
    await cap(page, "55-collect-fee-typed", `${owing}/collect`, async (p) => {
      await p.fill("#amount", "1000");
    });
  }
  await cap(page, "62-payments-log", "/fee-collection/payments");
  await cap(page, "63-refund-requests", "/fee-collection/refund-requests");
  await ctx.close();
}

// ---- the other roles: what each one sees
const ROLES = [
  // the two with more than one portal start on the menu page; the coordinator has Academics alone
  [
    "70-officer",
    "officer.both@raiz.test",
    ["/portals", "/dashboard/admission", "/dashboard/fees", "/submissions", "/students", "/fee-collection", "/my"],
  ],
  ["71-coordinator", "coordinator@raiz.test", ["/dashboard/academics", "/allocate", "/divisions", "/students", "/my"]],
  [
    "73-transport",
    "transport.lc@raiz.test",
    [
      "/transport",
      "/transport/map",
      "/transport/students",
      "/transport/requests",
      "/transport/buses",
      "/transport/routes",
      "/transport/routes?dialog=new",
    ],
  ],
  [
    "72-accountant",
    E.ACCOUNTANT_EMAIL,
    ["/portals", "/dashboard/fees", "/fee-collection", "/fee-collection/payments", "/accounts", "/hr/salaries"],
  ],
];
for (const [tag, email, urls] of ROLES) {
  if (!email) continue;
  try {
    const { ctx, page } = await session(email);
    for (const url of urls) await cap(page, `${tag}${url.replace(/[/?=&]/g, "-")}`, url); // a name the upload accepts
    if (tag === "73-transport") {
      // a bus's own page (R6, with its tracking phone), the first the e2e suite left
      await page.goto(BASE + "/transport/buses", { waitUntil: "networkidle" });
      const bus = await firstHref(page, /^\/transport\/buses\/[0-9a-f-]+$/);
      if (bus) await cap(page, "73-transport-bus", bus);
    }
    await ctx.close();
  } catch (e) {
    console.log("FAIL role", tag, String(e).slice(0, 200));
  }
}

await browser.close();
writeFileSync(path.join(OUT, "metrics.json"), JSON.stringify({ ids, results }, null, 1));
console.log("done", Object.keys(results).length);
