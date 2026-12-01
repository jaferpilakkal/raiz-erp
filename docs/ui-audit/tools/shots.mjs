// UI audit: screenshot every route at 1440x900 and measure what renders. Local stack and seed users only.
// Run through capture.sh (it supplies the ids and the seed password). Output: <out>/shots, <out>/full, <out>/html,
// <out>/metrics.json.
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { chromium } from "@playwright/test";

const BASE = process.env.BASE_URL || "http://localhost:3100";
const OUT = process.argv[2] || "docs/ui-audit/evidence";
const PASSWORD = process.env.SEED_PASSWORD;
const E = process.env;
for (const d of ["shots", "full", "html"]) mkdirSync(path.join(OUT, d), { recursive: true });

/* global document, getComputedStyle, innerHeight, scrollY, NodeFilter, fetch */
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

async function session(email) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on("dialog", (d) => d.accept());
  if (email) {
    await page.goto(BASE + "/login");
    await page.fill('input[name="email"]', email);
    await page.fill('input[name="password"]', PASSWORD);
    await page.click('button:has-text("Sign in")');
    await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 30000 });
  }
  return { ctx, page };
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
  await page.waitForSelector('section[data-unlocked="true"] form', { timeout: 15000 });
  await page.locator('section[data-unlocked="true"]').first().scrollIntoViewIfNeeded();
};

// ---- public pages
{
  const { ctx, page } = await session(null);
  await cap(page, "01-login", "/login");
  await cap(page, "02-forgot-password", "/forgot-password");
  await cap(page, "03-apply", "/apply");
  await cap(page, "04-apply-done", "/apply/done?ref=JX5U-F8V2");
  await ctx.close();
}

// ---- super admin: every staff route
{
  const { ctx, page } = await session("admin@raiz.test");
  await cap(page, "10-dashboard", "/dashboard");
  await cap(page, "11-submissions", "/submissions");
  await page.goto(BASE + "/submissions?status=submitted", { waitUntil: "networkidle" });
  ids.submitted = (await firstHref(page, /^\/applications\/[0-9a-f-]+$/))?.split("/")[2];
  ids.approved = E.APP_APPROVED;
  await cap(page, "12-submissions-new", "/submissions/new");
  if (ids.submitted) {
    await cap(page, "13-application-details-open", `/applications/${ids.submitted}`);
    await cap(page, "14-application-fees-open", `/applications/${ids.submitted}/fees`);
    await cap(page, "15-application-activity", `/applications/${ids.submitted}/activity`);
    await cap(page, "16-application-request-info", `/applications/${ids.submitted}`, async (p) => {
      await p.locator("summary", { hasText: "Request info" }).click();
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
    await p.waitForSelector('section[data-unlocked="true"] form', { timeout: 15000 });
    await p.locator('section[data-unlocked="true"]').first().scrollIntoViewIfNeeded();
  });
  await cap(page, "43-masters-programs", "/masters/programs");
  await cap(page, "44-masters-grades", "/masters/grades");
  await cap(page, "45-masters-years", "/masters/years");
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
  const over = await firstHref(page, /^\/fee-collection\/[0-9a-f-]+$/);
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
  await ctx.close();
}

// ---- the other roles: what each one sees
const ROLES = [
  ["70-officer", "officer.both@raiz.test", ["/dashboard", "/submissions", "/students", "/fee-collection"]],
  ["71-coordinator", "coordinator@raiz.test", ["/dashboard", "/allocate", "/divisions", "/students"]],
  ["72-accountant", E.ACCOUNTANT_EMAIL, ["/fee-collection", "/fee-collection/payments"]],
];
for (const [tag, email, urls] of ROLES) {
  if (!email) continue;
  try {
    const { ctx, page } = await session(email);
    for (const url of urls) await cap(page, `${tag}${url.replace(/\//g, "-")}`, url);
    await ctx.close();
  } catch (e) {
    console.log("FAIL role", tag, String(e).slice(0, 200));
  }
}

await browser.close();
writeFileSync(path.join(OUT, "metrics.json"), JSON.stringify({ ids, results }, null, 1));
console.log("done", Object.keys(results).length);
