import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { getTableName, is } from "drizzle-orm";
import { PgTable } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import * as schema from "@/lib/db/schema";

const read = (dir: string) =>
  readdirSync(dir)
    .filter((f) => f.endsWith(".ts"))
    .map((f) => ({ f, src: readFileSync(join(dir, f), "utf8") }));
/** Every source file under the folders, at any depth, without the tests. */
const sources = (...dirs: string[]) =>
  dirs.flatMap((dir) =>
    readdirSync(dir, { recursive: true, encoding: "utf8" })
      .map((f) => `${dir}/${f.replaceAll("\\", "/")}`)
      .filter((path) => /\.tsx?$/.test(path) && !path.includes("/__tests__/"))
      .map((path) => ({ path, src: readFileSync(path, "utf8") })),
  );

describe("no unguarded action (ADR-003)", () => {
  // no session exists yet / sign-out needs none / the parent form is public by design (ADR-011: honeypot, rate limit, zod)
  // / a reset request has no session and answers the same for any email / a staff member sets only their own password,
  // with the session an invite or reset link opened (requireUser; M9b) / a parent form's document file is only staged
  // under a random token (ADR-038: rate limit, its bytes checked; the save that uses it authorizes its own record)
  // / the bell opens and marks read only what it lists for the signed-in user themselves (requireUser; M18)
  // / a family's sign-in, password and forgot password come before any session (zod, rate limit; choosing needs the
  // mailed link's token, forgot answers the same for any email) and its sign-out needs none (ADR-059)
  // / a payment link needs no login: its token is checked, and all it opens is paying that one child's fees
  const PUBLIC = new Set([
    "loginAction",
    "logoutAction",
    "submitPublicApplicationAction",
    "uploadPartAction",
    "forgotPasswordAction",
    "setPasswordAction",
    "openBellItemAction",
    "familySignInAction",
    "familySignOutAction",
    "choosePasswordAction",
    "familyForgotPasswordAction",
    "payByLinkAction",
  ]);
  /** A top-level function's own body: from its declaration to the next top-level declaration. */
  const body = (src: string, name: string) => {
    const start = src.search(new RegExp(`\\bfunction ${name}[<(]`)); // generic helpers: function guarded<S>(
    const rest = src.slice(start + 1).search(/\n(export |async function |function |const |type )/);
    return src.slice(start, rest === -1 ? undefined : start + 1 + rest);
  };
  for (const { f, src } of read("lib/actions")) {
    // a family has no grants: its actions ask who is signed in, and the family's scope (stage 4)
    const check = ["family.ts", "family-pay.ts", "family-bell.ts"].includes(f) ? "requireFamily" : "authorize";
    // local helpers count only if their own body makes that check, so removing it there fails every caller
    const helpers = [...src.matchAll(/^async function (\w+)/gm)]
      .map((m) => m[1])
      .filter((h) => new RegExp(`\\b${check}\\(`).test(body(src, h)));
    const guard = new RegExp(`\\b(${[check, ...helpers].join("|")})\\(`);
    const names = [...src.matchAll(/export async function (\w+)/g)].map((m) => m[1]);
    for (const name of names.filter((n) => !PUBLIC.has(n))) {
      it(`${f}: ${name} calls ${check}(), directly or through a local helper that does`, () => {
        expect(body(src, name)).toMatch(guard);
      });
    }
  }
});

describe("fee engine is pure (M1)", () => {
  it("lib/fees imports only its own files: no lib/db, no I/O", () => {
    for (const { f, src } of read("lib/fees")) {
      const imports = [...src.matchAll(/\bfrom\s+["']([^"']+)["']|\b(?:import|require)\s*\(\s*["']([^"']+)["']/g)];
      expect(
        imports.map((m) => m[1] ?? m[2]).filter((p) => !p.startsWith("./")),
        `lib/fees/${f}`,
      ).toEqual([]);
    }
  });
});

describe("every write path sets an actor (DR-59)", () => {
  // a write through the global db(), or its own transaction there, would leave the audit log without who did it
  const CALL = /\bdb\(\)\s*\.\s*(?:insert|update|delete|transaction)\b/;
  const RAW =
    /\bdb\(\)\s*\.\s*execute\b[^`]*`[^`]*\b(?:insert\s+into|delete\s+from|update\s+\S+\s+set|truncate|merge\s+into)\b/i;
  // withActor itself; the request counters, which are no records
  // and the buses' position stream, held to its one table below
  const MAY = new Set(["lib/db/with-actor.ts", "lib/db/rate-limit.ts", "lib/workflows/transport/positions.ts"]);
  const global = ({ path, src }: { path: string; src: string }) => !MAY.has(path) && (CALL.test(src) || RAW.test(src));

  it("nothing in the app or its scripts writes through the global db()", () => {
    expect(
      sources("app", "lib", "scripts")
        .filter(global)
        .map((f) => f.path),
    ).toEqual([]);
    // the two that may are seen, so the scanner reads what it should
    expect([...MAY].filter((path) => global({ path: "x", src: readFileSync(path, "utf8") }))).toEqual([...MAY]);
  });
  it.each([
    ["a write in a portal's workflow", "lib/workflows/books/x.ts", "await db().insert(bookEntry).values(v);"],
    ["a write in a read module", "lib/db/x.ts", "await db()\n    .update(student)\n    .set(v);"],
    ["raw SQL", "lib/workflows/x.ts", "await db().execute(sql`delete from payment where id = ${id}`);"],
    ["typed raw SQL in a script", "scripts/ops/x.ts", "await db().execute<{ id: string }>(sql`\n  with a as (insert into payment (id) values (1) returning id) select id from a`);"], // prettier-ignore
    [
      "a transaction without an actor",
      "lib/workflows/hr/x.ts",
      "await db().transaction(async (tx) => tx.delete(student));",
    ],
  ])("refuses %s", (_, path, src) => {
    expect(global({ path, src })).toBe(true);
  });
  it("lets a raw read be", () => {
    expect(global({ path: "lib/db/x.ts", src: "await db().execute(sql`select updated_at from student`);" })).toBe(
      false,
    );
  });
});

describe("SQL is never put together from text (DR-59)", () => {
  // sql.raw takes a string as it is: a value in it is not a parameter
  const raw = (src: string) => /\bsql\s*\.\s*raw\b/.test(src);
  it("nothing in the app or its scripts uses sql.raw", () => {
    expect(
      sources("app", "lib", "scripts")
        .filter((f) => raw(f.src))
        .map((f) => f.path),
    ).toEqual([]);
    expect(raw("await tx.execute(sql.raw(`delete from ${table}`));")).toBe(true);
  });
});

describe("staff creation with no signed-in actor stays out of the web app (go-live B10)", () => {
  // createStaffWithLink checks no role: it is the owner's script's way in (scripts/ops/create-staff.ts). A server
  // action, a route or a component that called it would let anyone who reaches it make a super admin.
  it("nothing under app/, components/ or lib/actions mentions it", () => {
    for (const dir of ["app", "components", "lib/actions"]) {
      for (const f of readdirSync(dir, { recursive: true, encoding: "utf8" }).filter((n) => /\.tsx?$/.test(n))) {
        expect(readFileSync(join(dir, f), "utf8"), `${dir}/${f}`).not.toMatch(/\bcreateStaffWithLink\b/);
      }
    }
  });
});

describe("the payments import stays out of the web app (go-live carry-over, M16)", () => {
  // importPayments checks no role and writes money rows from a file: it is the owner's script's way in
  // (scripts/ops/import-payments.ts). A server action, a route or a component that called it would let anyone who
  // reaches it write payments.
  it("nothing under app/, components/ or lib/actions mentions it", () => {
    for (const dir of ["app", "components", "lib/actions"]) {
      for (const f of readdirSync(dir, { recursive: true, encoding: "utf8" }).filter((n) => /\.tsx?$/.test(n))) {
        expect(readFileSync(join(dir, f), "utf8"), `${dir}/${f}`).not.toMatch(
          /\bimportPayments\b|collection\/import\b/,
        );
      }
    }
  });
});

describe("the app runs next to its database (ADR-020)", () => {
  it("vercel.json pins functions to bom1, Mumbai: Supabase's ap-south-1", () => {
    // Vercel's default is iad1 (Washington): every query then crossed the globe, 2–7 s per click
    expect(JSON.parse(readFileSync("vercel.json", "utf8")).regions).toEqual(["bom1"]);
  });
  it("getUser is React's cache(): the staff layout and its page share one Auth check, and each request makes its own", () => {
    // React scopes cache() to one server request; a memo of our own (a module variable) would hand one staff member's
    // session to the next request. Its per-request behaviour is React's to test: it needs React's server renderer.
    const src = readFileSync("lib/auth/index.ts", "utf8");
    expect(src).toMatch(/^import \{ cache \} from "react";$/m);
    expect(src).toMatch(/^export const getUser = cache\(async \(\)/m);
  });
});

describe("portal write boundary (blueprint §8, data-model §10 'Ownership for the guard test')", () => {
  // Fee collection's own tables; collection may also write the Phase 1 tables it shares (money documents, plans).
  const MONEY = [
    "payment",
    "term_entry",
    "refund",
    "refund_request",
    "number_counter",
    "issued_number",
    "fee_change_note",
    "document_print",
    "online_payment",
    "online_payment_part",
    "nomod_event",
    "pay_link",
  ];
  // the Accounts portal's own tables: lib/workflows/books/ writes these and nothing else (plan M17, decision 3)
  const BOOKS = [
    "books",
    "book_account",
    "book_party",
    "book_item",
    "book_entry",
    "book_entry_check",
    "vat_settled_month",
    "book_line",
    "day_close",
    "day_close_box",
    "day_close_collector",
    "day_count",
    "book_set_aside",
    "receipt_flag",
    "month_close",
    "bank_match",
    "bank_match_line",
  ];
  // the HR portal's own tables: lib/workflows/hr/ writes these, and what it shares (plan M18)
  const HR = [
    "staff_member",
    "staff_employment",
    "hr_list_item",
    "staff_salary",
    "staff_salary_allowance",
    "staff_file",
    "hr_setting",
    "hr_start",
    "holiday",
    "staff_leave",
    "appraisal",
    "staff_warning",
    "salary_adjustment",
    "salary_advance",
    "salary_run",
    "salary_line",
    "salary_part",
    "salary_advance_part",
    "salary_paid",
    "staff_expiry_mail",
  ];
  // the Teachers portal's own tables: lib/workflows/teachers/ writes these (stage 2, decision 1)
  const TEACHERS = [
    "acting_class_teacher",
    "teacher_remark",
    "student_remark",
    "leave_request",
    "student_absence",
    "report_card",
    "division_timetable",
    "circular",
    "circular_audience",
    "circular_read",
  ];
  // the Transportation portal's own tables: lib/workflows/transport/ writes these (stage 3, decision 1)
  const TRANSPORT = [
    "bus",
    "bus_institution",
    "bus_crew",
    "bus_crew_turn",
    "bus_route",
    "bus_route_area",
    "bus_place",
    "transport_note",
    "transport_request",
    "bus_position",
  ];
  // one family above the children: only its own workflows write it (stage 4, task 1.3)
  const FAMILY = [
    "family",
    "guardian",
    "family_login",
    "family_link",
    "family_request",
    "family_circular_read",
    "family_bell_read",
  ];
  // Masters writes a class teacher's bare name, until HR has joined the names to their records (plan M18, decision 10)
  const HR_TOO = new Set(["lib/workflows/masters.ts staff_member", "lib/workflows/masters.ts staff_employment"]);
  const COLLECTION_MAY = new Set([...MONEY, "export_log", "document", "fee_plan_line", "discount", "fee_plan"]);
  const TABLES = new Map(
    Object.entries(schema)
      .filter(([, v]) => is(v, PgTable))
      .map(([k, v]) => [k, getTableName(v as PgTable)]),
  );
  const NAMES = new Set(TABLES.values());
  const DRIZZLE = /\.\s*(?:insert|update|delete)\(\s*(?:[A-Za-z_$][\w$]*\.)*([A-Za-z_$][\w$]*)\s*\)/g; // schema.payment too
  const RAW = /\b(?:insert\s+into|delete\s+from)\s+([^\s(]+)|\bupdate\s+([^\s(]+)\s+set\b/gi;

  /** The tables a source file writes; a target it cannot resolve to a table is returned as `?name`. */
  const writes = (src: string) => {
    const code = src.replace(/create(?:Hash|Hmac)\([^)]*\)\s*\.update\(/g, "createHash().hash("); // a hash, not a write
    const out = [...code.matchAll(DRIZZLE)].map((m) => TABLES.get(m[1]) ?? `?${m[1]}`);
    for (const [, body] of code.matchAll(/\bsql`([^`]*)`/g))
      for (const m of body.matchAll(RAW)) {
        const raw = (m[1] ?? m[2]).replace(/^public\./, "").replaceAll('"', "");
        const ref = /^\$\{(\w+)\}$/.exec(raw)?.[1];
        out.push(ref ? (TABLES.get(ref) ?? `?${ref}`) : NAMES.has(raw) ? raw : `?${raw}`);
      }
    return out;
  };
  // the roles' and the classes' own functions (DR-56): nobody else writes these two, HR's leaving calls them
  const OWNERS: Record<string, string[]> = {
    staff_access: ["lib/workflows/masters.ts", "lib/workflows/inviteStaff.ts", "lib/workflows/hr/start.ts"],
    division: ["lib/workflows/divisions.ts", "lib/workflows/hr/start.ts"],
    next_grade: ["lib/workflows/masters.ts"],
    re_registration: ["lib/workflows/reregistration.ts", "lib/workflows/year-end.ts"],
    certificate_counter: ["lib/documents/refresh.ts"],
  };
  /** What a file at `path` may not write. */
  const violations = (path: string, src: string) =>
    writes(src).flatMap((t) =>
      OWNERS[t] && !OWNERS[t].includes(path)
        ? [`${path}: writes ${t}, which only ${OWNERS[t].join(", ")} may`]
        : t.startsWith("?")
          ? [`${path}: cannot resolve the write target ${t.slice(1)}`]
          : // every portal's mails have one writer (the owner's changes of 8 Dec 2026, PR 5)
            t === "email_send"
            ? path === "lib/workflows/email.ts"
              ? []
              : [`${path}: writes email_send, which only lib/workflows/email.ts may`]
            : t !== "export_log" && path.startsWith("lib/workflows/books/") !== BOOKS.includes(t)
              ? [`${path}: writes ${t}; the books' tables and lib/workflows/books/ belong together`]
              : TEACHERS.includes(t) && !path.startsWith("lib/workflows/teachers/")
                ? [`${path}: writes ${t}, a Teachers table`]
                : TRANSPORT.includes(t) && !path.startsWith("lib/workflows/transport/")
                  ? [`${path}: writes ${t}, a Transportation table`]
                  : FAMILY.includes(t) && !path.startsWith("lib/workflows/family/")
                    ? [`${path}: writes ${t}, a family table`]
                    : HR.includes(t) && !path.startsWith("lib/workflows/hr/") && !HR_TOO.has(`${path} ${t}`)
                      ? [`${path}: writes ${t}, an HR table`]
                      : path.startsWith("lib/workflows/collection/")
                        ? COLLECTION_MAY.has(t)
                          ? []
                          : [`${path}: fee collection writes ${t}, a table it does not own`]
                        : MONEY.includes(t)
                          ? [`${path}: writes ${t}, a fee collection table`]
                          : [],
    );
  const tree = sources("lib", "app");

  it("the real tree keeps to it, with takeNumber writing number_counter from collection/", () => {
    expect(tree.flatMap(({ path, src }) => violations(path, src))).toEqual([]);
    const numbers = tree.find((t) => t.path === "lib/workflows/collection/numbers.ts")!;
    expect(writes(numbers.src)).toEqual(["number_counter"]);
    expect(writes(tree.find((t) => t.path === "lib/workflows/email.ts")!.src)).toContain("email_send");
    // the scanner sees both kinds of write elsewhere too: drizzle calls and raw SQL
    expect(writes(tree.find((t) => t.path === "lib/db/rate-limit.ts")!.src)).toContain("rate_limit");
    expect(writes(tree.find((t) => t.path === "lib/workflows/masters.ts")!.src)).toContain("institution");
  });
  it("the position stream, which writes without an actor, writes nothing but the positions", () => {
    const stream = tree.find((t) => t.path === "lib/workflows/transport/positions.ts")!;
    expect(new Set(writes(stream.src))).toEqual(new Set(["bus_position"]));
  });
  it("lets only the Teachers workflows write an acting place", () => {
    const raw = "await tx.execute(sql`delete from acting_class_teacher where id = 1`);";
    expect(violations("lib/workflows/hr/leave.ts", raw)).toHaveLength(1);
    expect(violations("lib/workflows/teachers/acting.ts", raw)).toEqual([]);
  });
  it("lets only the family workflows write a guardian", () => {
    const raw = "await tx.execute(sql`delete from guardian where id = 1`);";
    expect(violations("lib/workflows/students.ts", raw)).toHaveLength(1);
    expect(violations("lib/workflows/family/family.ts", raw)).toEqual([]);
  });
  it.each(["staff_access", "division"])("lets only its owners write %s (DR-56)", (t) => {
    const raw = `await tx.execute(sql\`delete from ${t} where id = 1\`);`;
    expect(violations("lib/workflows/hr/leaving.ts", raw)).toHaveLength(1);
    expect(violations("lib/workflows/hr/start.ts", raw)).toEqual([]);
  });
  it.each([
    "payment",
    "term_entry",
    "refund_request",
    "document",
    "document_print",
    "export_log",
    "fee_change_note",
    "fee_plan_line",
    "discount",
    "fee_plan",
  ])("lets collection write %s", (t) => {
    const raw = `await tx.execute(sql\`insert into ${t} (id) values (1)\`);`;
    expect(violations("lib/workflows/collection/pay.ts", raw)).toEqual([]);
  });
  // `document` also holds the letter and the cards, which are Admission's (DR-59)
  const ADMISSIONS = /["'`](?:admission_letter|id_card|ot_card|leaving_certificate)["'`]/;
  it("collection's documents are the money ones: it names no letter and no card", () => {
    const files = tree.filter((f) => f.path.startsWith("lib/workflows/collection/"));
    expect(files.length).toBeGreaterThan(0);
    expect(files.filter((f) => ADMISSIONS.test(f.src)).map((f) => f.path)).toEqual([]);
    expect(ADMISSIONS.test('await tx.insert(document).values({ ...at, kind: "admission_letter" });')).toBe(true);
  });
  it("lets the books write each of their tables, and the log of exports", () => {
    for (const t of [...BOOKS, "export_log"])
      expect(
        violations("lib/workflows/books/post.ts", `await tx.execute(sql\`insert into ${t} (id) values (1)\`);`),
      ).toEqual([]);
  });
  it.each(["payment", "term_entry", "document_print"])("refuses a Phase 1 workflow writing %s", (t) => {
    expect(violations("lib/workflows/approve.ts", `await tx.execute(sql\`delete from ${t}\`);`)).toHaveLength(1);
  });
  it.each([
    ["a Phase 1 path writing the counter", "lib/workflows/fees.ts", "await tx.insert(numberCounter).values(v);"],
    ["collection writing a Phase 1 table", "lib/workflows/collection/pay.ts", "await tx.update(student).set(s);"],
    [
      "raw SQL inserting a payment from Phase 1",
      "lib/workflows/approve.ts",
      "await tx.execute(sql`insert into payment (id) values (1)`);",
    ],
    ["fee collection writing the books", "lib/workflows/collection/pay.ts", "await tx.insert(bookEntry).values(v);"],
    ["a Phase 1 workflow writing a salary", "lib/workflows/masters.ts", "await tx.insert(staffSalary).values(v);"],
    ["the books writing a payment", "lib/workflows/books/post.ts", "await tx.insert(payment).values(v);"],
    ["a target that is not a table", "lib/workflows/review.ts", "await tx.delete(notATable).where(w);"],
    ["fee collection writing the mail log", "lib/workflows/collection/pay.ts", "await tx.insert(emailSend).values(v);"],
    [
      "an action writing the mail log",
      "lib/actions/email.ts",
      "await tx.execute(sql`insert into email_send (id) values (1)`);",
    ],
    [
      "a table reached through the schema namespace",
      "lib/workflows/fees.ts",
      "await tx.insert(s.numberCounter).values(v);",
    ],
  ])("refuses %s", (_, path, src) => {
    expect(violations(path, src)).toHaveLength(1);
  });
});

describe("a frozen plan's transport lines are Transportation's (stage 3, DR-68)", () => {
  // the module that writes them; only Transportation decides when
  const WRITER =
    /(?:from\s+|import\(\s*)["'](?:@\/lib\/workflows\/collection\/transport|[./]*collection\/transport)["']/;
  const SIBLING = /(?:from\s+|import\(\s*)["']\.\/transport["']/;
  it("only lib/workflows/transport/ imports collection's transport writer", () => {
    const importers = sources("lib", "app", "components", "scripts")
      .filter(
        ({ path, src }) => WRITER.test(src) || (path.startsWith("lib/workflows/collection/") && SIBLING.test(src)),
      )
      .map(({ path }) => path);
    expect(importers.length).toBeGreaterThan(0);
    expect(importers.filter((path) => !path.startsWith("lib/workflows/transport/"))).toEqual([]);
    expect(WRITER.test('import { setTransport } from "@/lib/workflows/collection/transport";')).toBe(true);
    expect(WRITER.test('import { setTransport } from "../collection/transport";')).toBe(true);
  });

  // a line's kind is past what the scan above can see, so each other writer of the table has a test of its own
  it("no other file writes fee_plan_line than those whose test holds them off a frozen transport line", () => {
    const WRITES =
      /\.\s*(?:insert|update|delete)\(\s*(?:[A-Za-z_$][\w$]*\.)*feePlanLine\s*\)|\b(?:insert\s+into|delete\s+from|update)\s+fee_plan_line\b/;
    const held = [
      "lib/workflows/collection/transport.ts", // the writer itself
      "lib/workflows/collection/fees.ts", // tests/int/fee-lines: a posted transport row is refused
      "lib/workflows/fees.ts", // tests/int/fees: refused after approval; tests/int/correct: a correction's freeze
      "lib/workflows/masters.ts", // tests/int/masters: unfrozen plans only
      "lib/workflows/students.ts", // tests/int/withdrawal: with Transportation's half left out, nothing moves
    ];
    const writers = sources("lib", "app", "scripts")
      .filter(({ src }) => WRITES.test(src))
      .map(({ path }) => path);
    expect(writers.sort()).toEqual(held.sort());
  });
});

describe("a division is removed, never deleted (stage 2, decision 5)", () => {
  const DELETES = /\.\s*delete\(\s*(?:[A-Za-z_$][\w$]*\.)*division\s*\)|\bdelete\s+from\s+(?:public\.)?"?division\b/i;
  it("nothing in the source deletes from division", () => {
    expect(
      sources("lib", "app", "scripts")
        .filter((f) => DELETES.test(f.src))
        .map((f) => f.path),
    ).toEqual([]);
  });
  it("the scan sees both kinds of delete", () => {
    expect(DELETES.test("await tx.delete(division).where(w);")).toBe(true);
    expect(DELETES.test("await tx.delete(s.division).where(w);")).toBe(true);
    expect(DELETES.test("await tx.execute(sql`delete from division where id = ${id}`);")).toBe(true);
    expect(DELETES.test("await tx.delete(divisionRoll).where(w);")).toBe(false);
  });
});

describe("every staff page looks like Raiz (ADR-044)", () => {
  // what a new portal could get wrong without seeing it; the rest is docs/design-system.md, "New portal checklist"
  const STAFF = "app/(staff)";
  const files = readdirSync(STAFF, { recursive: true, encoding: "utf8" }).map((f) => f.replaceAll("\\", "/"));
  const src = (f: string) => readFileSync(join(STAFF, f), "utf8");

  it("declares one of the five page templates, itself or in a layout above it", () => {
    const framed = files.filter((f) => /(^|\/)layout\.tsx$/.test(f) && src(f).includes("<Page ")).map(dirname);
    const bare = files.filter(
      (f) =>
        /(^|\/)page\.tsx$/.test(f) &&
        !src(f).includes("<Page ") &&
        !src(f).includes("  permanentRedirect(") && // an old address draws nothing
        !framed.some((d) => f.startsWith(`${d}/`)),
    );
    expect(bare).toEqual([]);
  });

  it("has at most one dark tile, and leaves the brand's yellow, green, ribbon and photo to the frame", () => {
    for (const f of files.filter((n) => n.endsWith(".tsx"))) {
      expect(src(f).split("<OwedTile").length - 1, f).toBeLessThanOrEqual(1);
      expect(src(f), f).not.toMatch(/brand-yellow|brand-green|<Ribbon|pupils\.webp/);
    }
  });
});

describe("the shared Dashboard's address is gone (ADR-052, N5)", () => {
  it("no code links to the bare /dashboard: each portal's dashboard has its own address in lib/portals", () => {
    const bare = /["'`]\/dashboard["'`?]/;
    const naming = sources("app", "components", "lib")
      .filter(({ src }) => bare.test(src))
      .map(({ path }) => path);
    expect(naming).toEqual([]);
  });

  it("would catch a link, a redirect and a refresh", () => {
    const bare = /["'`]\/dashboard["'`?]/;
    for (const line of ['href="/dashboard"', 'redirect("/dashboard")', "`/dashboard?institution=${id}`"])
      expect(bare.test(line), line).toBe(true);
    expect(bare.test('href: "/dashboard/fees"')).toBe(false);
    expect(bare.test('from "@/lib/books/dashboard"')).toBe(false);
  });
});
