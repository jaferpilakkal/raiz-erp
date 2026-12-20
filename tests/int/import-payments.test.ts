import "./setup";
import { rolesFor } from "./users";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { and, eq, inArray, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { aisha, frozenPlan } from "@/tests/factories";
import { db } from "@/lib/db/client";
import { changeLog, discount, enrolment, feePlan, feePlanLine, payment, student, termEntry } from "@/lib/db/schema";
import { computeFeePlan } from "@/lib/fees";
import { vatSplit } from "@/lib/fees/terms";
import type { AuthUser } from "@/lib/authz";
import { openingInput } from "@/lib/validators/books";
import { cancelInput } from "@/lib/validators/collection";
import { saveOpening } from "@/lib/workflows/books/setup";
import { importPayments } from "@/lib/workflows/collection/import";
import { cancelReceipt } from "@/lib/workflows/collection/money";
import { type ImportRow } from "@/lib/workflows/collection/import-csv";
import { main as importMain } from "@/scripts/ops/import-payments";
import { countTestData, wipeIn } from "@/scripts/ops/wipe-test-data";
import { cleanBooks, entries, pupil as booksPupil, testBooks, yearAt } from "./books";
import { BUDS, gradeId, JUNIOR, RLC, RZG, YEAR, yearOf } from "./forms";
import { assertMoneyHeld } from "./money";

// M16 task 2: the go-live carry-over on fictional pupils with Aisha's plan (Terms 3,317 · 3,622 · 2,716 = 9,655).
const ADMIN_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const TAG = `m16imp-${Date.now()}`;
const TODAY = "2027-11-15";
const NOW = new Date("2027-11-15T10:00:00+04:00");
const made: string[] = [];
const students: string[] = [];
const no = (label: string) => `${TAG.toUpperCase()}-${label}`;
const rcpt = (n: number) => `${TAG}-T${n}`; // a sheet's own numbers: free text, unique

async function pupil(label: string, frozen = true, inst = RLC) {
  const plan = computeFeePlan(aisha);
  const g7 = await gradeId(inst === RLC ? "GRADE-7" : "KG-1");
  const [fp] = await db()
    .insert(feePlan)
    .values({
      institutionId: inst,
      academicYearId: yearOf(inst),
      gradeId: g7,
      admissionType: "re_registration",
      ...(frozen && frozenPlan()),
    })
    .returning();
  await db()
    .insert(feePlanLine)
    .values(
      plan.lines.map((l, i) => ({
        feePlanId: fp!.id,
        kind: l.kind === "tuition" ? ("tuition" as const) : ("adhoc" as const),
        label: l.label,
        chargeBasis: l.basis,
        amount: l.amount,
        standardAmount: l.kind === "tuition" ? l.amount : null,
        sortOrder: i,
        monthMask: l.months,
        term: l.term ?? null,
      })),
    );
  await db()
    .insert(discount)
    .values(
      aisha.discounts!.map((d) => ({
        feePlanId: fp!.id,
        kind: d.kind,
        name: d.name,
        percent: d.percent,
        flatAmount: d.flat,
        createdBy: ADMIN_ID,
      })),
    );
  const [r] = await db().execute<{ id: string; sid: string }>(sql`
    with s as (insert into student (admission_no, full_name, dob, gender, status)
      values (${no(label)}, ${`${TAG} ${label}`}, '2015-01-01', 'girl', 'active') returning id)
    insert into enrolment (student_id, academic_year_id, institution_id, program_id, grade_id, admission_type,
      admission_date, fee_plan_id, status)
    select s.id, ${yearOf(inst)}, ${inst}, ${inst === RLC ? JUNIOR : BUDS}, ${g7}, 're_registration', '2027-04-01', ${fp!.id},
      'approved'::enrolment_status from s returning id, student_id as sid`);
  made.push(r!.id);
  students.push(r!.sid);
  return r!.id;
}

let line = 1;
const row = (label: string, n: number, amount: string, over: Partial<ImportRow> = {}): ImportRow => ({
  line: ++line,
  admissionNo: no(label),
  receiptNo: rcpt(n),
  receivedOn: "2027-05-10",
  amount,
  mode: "pos",
  reference: "",
  note: "",
  ...over,
});
const run = (rows: ImportRow[], apply: boolean, year = "2027-2028") =>
  importPayments(rows, ADMIN_ID, { year, apply, today: TODAY, now: NOW });
const mine = () =>
  db()
    .select()
    .from(payment)
    .where(inArray(payment.enrolmentId, made.length ? made : [ADMIN_ID]));
const entriesOf = async (id: string) =>
  (
    await db()
      .select()
      .from(termEntry)
      .where(eq(termEntry.enrolmentId, id))
      .orderBy(termEntry.createdAt, termEntry.term)
  ).map((e) => [e.term, e.amount]);
// other test files run beside this one, so a count of every counter or receipt would flake: ask what an import did.
// number_counter is audited with the actor's reason, so an import that took a number would leave an "import" row.
const numbersTaken = async () =>
  (
    await db().execute<{ n: number }>(
      sql`select count(*)::int as n from change_log where table_name = 'number_counter' and reason = 'import'`,
    )
  )[0]!.n;
const receiptDocs = async () =>
  (
    await db().execute<{ n: number }>(
      sql`select count(*)::int as n from document where kind = 'receipt' and enrolment_id in ${sql`(${sql.join(
        made.length ? made.map((m) => sql`${m}::uuid`) : [sql`${ADMIN_ID}::uuid`],
        sql`, `,
      )})`}`,
    )
  )[0]!.n;

afterAll(async () => {
  if (!made.length) return;
  const ids = sql`(${sql.join(
    made.map((m) => sql`${m}::uuid`),
    sql`, `,
  )})`;
  await db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`); // money rows are insert-only by trigger
    await tx.execute(sql`delete from term_entry where enrolment_id in ${ids}`);
    await tx.execute(sql`delete from payment where enrolment_id in ${ids}`);
    await tx.execute(sql`create temp table gone on commit drop as
      select student_id, fee_plan_id from enrolment where id in ${ids}`);
    await tx.execute(sql`delete from enrolment where id in ${ids}`);
    await tx.execute(sql`delete from student where id in (select student_id from gone) or full_name like ${`${TAG}%`}`);
    await tx.execute(sql`delete from fee_plan_line where fee_plan_id in (select fee_plan_id from gone)`);
    await tx.execute(sql`delete from discount where fee_plan_id in (select fee_plan_id from gone)`);
    await tx.execute(sql`delete from fee_plan where id in (select fee_plan_id from gone)`);
  });
});

describe("importPayments: a good file", () => {
  it("writes imported payments and term entries that add up, with no receipt and no number taken", async () => {
    const a = await pupil("A");
    const b = await pupil("B");
    const docsBefore = await receiptDocs();
    const countersBefore = await numbersTaken();
    const rows = [
      row("A", 1, "3317", { reference: "SHEET-1" }),
      row("A", 2, "2000", { receivedOn: "2027-09-05", mode: "cash" }),
      row("B", 3, "9655", { mode: "other", note: "Cheque, bank of the sheet" }),
    ];
    const r = await run(rows, true);
    expect(r).toMatchObject({ ok: true, applied: true });
    if (!r.ok) return;

    const ps = await mine();
    expect(ps).toHaveLength(3);
    for (const p of ps) {
      expect(p).toMatchObject({
        imported: true,
        beforeVatFils: null,
        vatFils: null,
        createdBy: ADMIN_ID,
        cancelledAt: null,
      });
    }
    expect(ps.map((p) => p.receiptNo).sort()).toEqual([rcpt(1), rcpt(2), rcpt(3)]);
    expect(await entriesOf(a)).toEqual([
      [1, 3317],
      [2, 2000],
    ]);
    expect(await entriesOf(b)).toEqual([
      [1, 3317],
      [2, 3622],
      [3, 2716],
    ]);
    await assertMoneyHeld(a);
    await assertMoneyHeld(b);
    expect(await receiptDocs()).toBe(docsBefore);
    expect(await numbersTaken()).toBe(countersBefore);
    expect(
      await db()
        .select()
        .from(changeLog)
        .where(and(eq(changeLog.tableName, "payment"), eq(changeLog.reason, "import"))),
    ).not.toHaveLength(0);

    // the report: per student the terms, paid before, imported, still due; per institution the highest number
    const sa = r.report.students.find((s) => s.admissionNo === no("A"))!;
    expect(sa).toMatchObject({
      totals: [3317, 3622, 2716],
      paidBefore: [0, 0, 0],
      imported: [3317, 2000, 0],
      left: [0, 1622, 2716],
    });
    expect(JSON.stringify(r.report)).not.toMatch(/phone|email|mobile/i);
    const inst = r.report.institutions.find((i) => i.rows === 3)!;
    expect(inst).toMatchObject({ sum: 3317 + 2000 + 9655, highestReceiptNo: rcpt(3) });
  });

  it("the dry run reports the same and writes nothing", async () => {
    await pupil("D");
    const before = (await mine()).length;
    const r = await run([row("D", 20, "1000")], false);
    expect(r).toMatchObject({ ok: true, applied: false });
    expect((await mine()).length).toBe(before);
  });

  it("splits two rows of one student by date, whatever their order in the file", async () => {
    const c = await pupil("C");
    const r = await run(
      [row("C", 31, "500", { receivedOn: "2027-08-01" }), row("C", 30, "3317", { receivedOn: "2027-04-02" })],
      true,
    );
    expect(r.ok).toBe(true);
    const ps = Object.fromEntries((await mine()).filter((p) => p.enrolmentId === c).map((p) => [p.receiptNo, p.id]));
    const es = await db().select().from(termEntry).where(eq(termEntry.enrolmentId, c));
    const of = (id: string) => es.filter((e) => e.paymentId === id).map((e) => [e.term, e.amount]);
    expect(of(ps[rcpt(30)]!)).toEqual([[1, 3317]]); // the earlier date fills Term 1 first
    expect(of(ps[rcpt(31)]!)).toEqual([[2, 500]]);
    await assertMoneyHeld(c);
  });

  it("an over-balance is judged after the earlier rows of the same student", async () => {
    await pupil("E");
    const r = await run(
      [row("E", 40, "9000", { receivedOn: "2027-04-02" }), row("E", 41, "1000", { receivedOn: "2027-04-03" })],
      true,
    );
    expect(r).toMatchObject({ ok: false });
    if (!r.ok) expect(r.refusals).toEqual([{ line: expect.any(Number), message: expect.stringContaining("owes 655") }]);
  });

  it("a receipt number typed in another case is the same receipt, in the file and in the system", async () => {
    await pupil("CS");
    const r = await run(
      [row("CS", 0, "100", { receiptNo: `${TAG}-cs-1` }), row("CS", 0, "100", { receiptNo: `${TAG}-CS-1` })],
      false,
    );
    expect(r).toMatchObject({ ok: false });
    if (!r.ok) expect(r.refusals[0]!.message).toContain("already on line");
    expect(await run([row("CS", 0, "100", { receiptNo: `${TAG}-CS-2` })], true)).toMatchObject({ ok: true });
    const again = await run([row("CS", 0, "100", { receiptNo: `${TAG}-cs-2` })], false);
    expect(again).toMatchObject({ ok: false });
    if (!again.ok) expect(again.refusals[0]!.message).toContain("already in the system");
  });

  it("a pasted copy of a receipt is refused as a copy, and the genuine row is not blamed", async () => {
    await pupil("Q");
    const r = await run(
      [row("Q", 80, "9655", { receivedOn: "2027-04-05" }), row("Q", 80, "9655", { receivedOn: "2027-04-01" })],
      true,
    );
    expect(r).toMatchObject({ ok: false });
    if (!r.ok)
      expect(r.refusals).toEqual([{ line: expect.any(Number), message: expect.stringContaining("already on line") }]);
  });

  it("takes money already collected the normal way into account", async () => {
    const f = await pupil("F");
    const [p] = await db()
      .insert(payment)
      .values({
        enrolmentId: f,
        institutionId: RLC,
        academicYearId: YEAR,
        amount: 3317,
        receivedOn: "2026-05-01",
        mode: "pos",
        reference: "POS-F",
        receiptNo: rcpt(49),
        ...vatSplit(3317),
        createdBy: ADMIN_ID,
      })
      .returning({ id: payment.id });
    await db()
      .insert(termEntry)
      .values({ enrolmentId: f, term: 1, amount: 3317, kind: "payment", paymentId: p!.id, createdBy: ADMIN_ID });
    const r = await run([row("F", 50, "7000")], false);
    expect(r.ok).toBe(false); // 9,655 − 3,317 = 6,338 left
    expect(await run([row("F", 50, "6338")], false)).toMatchObject({ ok: true });
  });
});

describe("a wrong imported payment, cancelled, comes in again under its sheet number (M16 Q8 A)", () => {
  const SUPER: AuthUser = { id: ADMIN_ID, ...rolesFor("super_admin", []), isActive: true, institutionIds: [] };
  const cancel = (paymentId: string) =>
    cancelReceipt(SUPER, cancelInput.parse({ paymentId, reason: "Wrong amount typed" }), "2027-11-16");
  const broken = (q: Promise<unknown>) =>
    q.then(
      () => "",
      (e: { cause?: { constraint_name?: string }; constraint_name?: string }) =>
        e.cause?.constraint_name ?? e.constraint_name ?? String(e),
    );

  it("the corrected row is written and the terms add up; a live or our own cancelled number is still refused", async () => {
    const r8 = await pupil("R8");
    expect(await run([row("R8", 190, "3000")], true)).toMatchObject({ ok: true });
    const [wrong] = await db()
      .select()
      .from(payment)
      .where(eq(payment.receiptNo, rcpt(190)));
    // while the wrong one stands, its number is refused by the workflow and by the index
    const again = await run([row("R8", 190, "3317")], false);
    expect(again).toMatchObject({ ok: false });
    if (!again.ok) expect(again.refusals[0]!.message).toContain("already in the system");
    const copy = { ...wrong!, id: undefined, createdAt: NOW };
    expect(await broken(db().insert(payment).values(copy))).toBe("payment_receipt_no_unique");

    expect(await cancel(wrong!.id)).toMatchObject({ ok: true, creditNoteNo: null });
    // a receipt of ours never takes a cancelled imported payment's number
    const ourCopy = {
      ...wrong!,
      id: undefined,
      imported: false,
      mode: "cash" as const,
      ...vatSplit(wrong!.amount),
      createdAt: NOW,
      cancelledAt: null,
      cancelledBy: null,
      cancelReason: null,
      creditNoteNo: null,
    };
    expect(
      await broken(
        db()
          .insert(payment)
          .values({ ...ourCopy, receiptNo: rcpt(190) }),
      ),
    ).toBe("issued_number_pk");
    expect(await run([row("R8", 190, "3317")], true)).toMatchObject({ ok: true });
    const rows = await db()
      .select()
      .from(payment)
      .where(eq(payment.receiptNo, rcpt(190)));
    expect(rows.map((p) => [p.amount, p.cancelledAt !== null]).sort()).toEqual([
      [3000, true],
      [3317, false],
    ]);
    expect((await entriesOf(r8)).filter(([t]) => t === 1).reduce((a, [, x]) => a + x!, 0)).toBe(3317);
    await assertMoneyHeld(r8);
    // the corrected row now holds the number: a third import is refused again
    expect(await run([row("R8", 190, "1")], false)).toMatchObject({ ok: false });
    // the report's highest number counts the rows imported before, not only this file's
    const follow = await run([row("R8", 185, "1")], false);
    expect(follow.ok && follow.report.institutions[0]!.highestReceiptNo).toBe(rcpt(190));

    // a cancelled receipt of ours (not imported) never frees its number
    const r9 = await pupil("R9");
    const [ours] = await db()
      .insert(payment)
      .values({
        enrolmentId: r9,
        institutionId: RLC,
        academicYearId: YEAR,
        amount: 100,
        receivedOn: "2027-05-01",
        mode: "cash",
        receiptNo: rcpt(191),
        ...vatSplit(100),
        createdBy: ADMIN_ID,
        createdAt: NOW,
      })
      .returning();
    await db()
      .update(payment)
      .set({ cancelledAt: new Date(), cancelledBy: ADMIN_ID, cancelReason: "Paid twice", creditNoteNo: `${TAG}-CN91` })
      .where(eq(payment.id, ours!.id));
    expect(await run([row("R9", 191, "100")], false)).toMatchObject({ ok: false });
    expect(
      await broken(
        db()
          .insert(payment)
          .values({
            ...ours!,
            id: undefined,
            cancelledAt: null,
            cancelledBy: null,
            cancelReason: null,
            creditNoteNo: null,
            createdAt: NOW,
          }),
      ),
    ).toBe("payment_receipt_no_unique");
  });
});

describe("the report's highest receipt number", () => {
  it("compares the counter, not the whole text, so a term token does not mislead (P2.11 {T})", async () => {
    await pupil("HC");
    const r = await run(
      [
        row("HC", 0, "100", { receiptNo: `${TAG}-T2-2027-90000090` }),
        row("HC", 0, "100", { receiptNo: `${TAG}-T1-2027-90000100` }),
      ],
      false,
    );
    expect(r.ok && r.report.institutions[0]!.highestReceiptNo).toBe(`${TAG}-T1-2027-90000100`);
  });
});

describe("importPayments: every refusal is reported, and none writes", () => {
  it("collects them all before writing anything", async () => {
    await pupil("G");
    await pupil("NOFREEZE", false);
    const [orphan] = await db().execute<{ id: string }>(
      sql`insert into student (admission_no, full_name, dob, gender, status)
          values (${no("ORPHAN")}, ${`${TAG} orphan`}, '2015-01-01', 'girl', 'active') returning id`,
    );
    students.push(orphan!.id);
    // a receipt number that is in the system already, from a first good import
    await pupil("H");
    expect((await run([row("H", 60, "100")], true)).ok).toBe(true);

    const rows = [
      row("NOBODY", 61, "100"), // unknown admission number
      row("ORPHAN", 62, "100"), // no 2027-2028 enrolment
      row("NOFREEZE", 63, "100"), // plan not frozen
      row("G", 64, "100"),
      row("G", 64, "100"), // number twice in the file
      row("G", 60, "100"), // number already in the system
      row("G", 65, "100", { receivedOn: "2027-11-16" }), // after today
      row("G", 66, "100", { receivedOn: "2026-03-31" }), // before 1 April 2026
      row("G", 67, "0"),
      row("G", 68, "12.5"),
      row("G", 69, "-3"),
      row("G", 70, "10000"), // over the balance
      row("G", 71, "100", { mode: "visa" }),
      row("G", 72, "100", { mode: "other" }), // no note
      row("G", 73, "100", { receivedOn: "31/12/2027" }),
      row("G", 74, "100", { note: "x".repeat(301), reference: "y".repeat(101) }), // longer than F3's form allows
      row("G", 75, "100", { receiptNo: "R 75" }), // a space in the number
    ];
    const before = (await mine()).length;
    const docs = await receiptDocs();
    const nums = await numbersTaken();
    const r = await run(rows, true);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    const said = (n: number) =>
      r.refusals
        .filter((x) => x.line === rows[n]!.line)
        .map((x) => x.message)
        .join(" | ");
    expect(said(0)).toMatch(/No student has admission number/);
    expect(said(1)).toMatch(/no 2027-2028 enrolment/);
    expect(said(2)).toMatch(/not frozen/);
    expect(said(4)).toMatch(/already on line/);
    expect(said(5)).toMatch(/already in the system/);
    expect(said(6)).toMatch(/after today/);
    expect(said(7)).toMatch(/before 1 April 2026/);
    for (const n of [8, 9, 10]) expect(said(n)).toMatch(/whole number of dirhams above 0/);
    expect(said(11)).toMatch(/owes/);
    expect(said(12)).toMatch(/not a mode/);
    expect(said(13)).toMatch(/needs a note/);
    expect(said(14)).toMatch(/not a date/);
    expect(said(15)).toMatch(/reference is over 100.*note is over 300/);
    expect(said(16)).toMatch(/space or line break/);
    expect(said(3)).toBe(""); // the good row is not refused
    expect((await mine()).length).toBe(before); // nothing was written, not even the good row
    expect(await receiptDocs()).toBe(docs);
    expect(await numbersTaken()).toBe(nums);
  });
});

describe("the script", () => {
  const dir = mkdtempSync(join(tmpdir(), "m16-"));
  const file = (name: string, body: string) => {
    const p = join(dir, name);
    writeFileSync(p, `admission_no,receipt_no,received_on,amount,mode,reference,note\n${body}`);
    return p;
  };
  const out: string[] = [];
  const go = (args: string[]) =>
    importMain([...args, "--year", "2027-2028", "--by", "admin@raiz.test"], (s) => out.push(s));

  it("a dry run prints the report and writes nothing; --apply with the wrong count refuses; the right count writes", async () => {
    const s = await pupil("S");
    const p = file(
      "good.csv",
      `${no("S")},${rcpt(80)},2026-05-10,3317,pos,POS-9,\n${no("S")},${rcpt(81)},2026-06-10,100,cash,,\n`,
    );
    await go(["--file", p]);
    expect(await mine()).toEqual(expect.not.arrayContaining([expect.objectContaining({ receiptNo: rcpt(80) })]));
    expect(out.join("\n")).toContain("Nothing changed");
    expect(out.join("\n")).toContain("Set this institution's first receipt number on screen 10 to continue after it");
    expect(out.join("\n")).toContain(no("S"));

    await expect(go(["--file", p, "--apply", "3"])).rejects.toThrow(/file has 2 rows: nothing was written/);
    expect((await mine()).filter((x) => x.enrolmentId === s)).toHaveLength(0);

    await go(["--file", p, "--apply", "2"]);
    expect((await mine()).filter((x) => x.enrolmentId === s)).toHaveLength(2);
    await assertMoneyHeld(s);
  });

  it("a refusal prints every line and exits through an error; an unknown --by is refused", async () => {
    const p = file("bad.csv", `NOPE-1,${rcpt(90)},2026-05-10,100,pos,,\n${no("S")},${rcpt(91)},2026-05-10,0,pos,,\n`);
    out.length = 0;
    await expect(go(["--file", p, "--apply", "2"])).rejects.toThrow(/2 refusals: nothing was written/);
    expect(out.filter((l) => l.startsWith("Line "))).toHaveLength(2);
    await expect(importMain(["--file", p, "--by", "admin@raiz.test"], () => {})).rejects.toThrow(/Missing --year/);
    await expect(
      importMain(["--file", p, "--year", "2027-2028", "--by", "nobody@raiz.test"], () => {}),
    ).rejects.toThrow(/not an active super admin/);
  });
});

describe("importPayments: the year is each child's own institution's (ADR-048)", () => {
  it("one file with children of both institutions goes into each one's own year of that name", async () => {
    const [lc, global] = [await pupil("BOTH-LC"), await pupil("BOTH-RZG", true, RZG)];
    const rows = [row("BOTH-LC", 301, "100"), row("BOTH-RZG", 302, "200")];
    const r = await run(rows, true);
    expect(r.ok && r.report.institutions.map((i) => i.name).sort()).toEqual(["Raiz Global", "Raiz Learning Centre"]);
    const at = async (id: string) =>
      (await mine()).filter((p) => p.enrolmentId === id).map((p) => [p.institutionId, p.academicYearId, p.amount]);
    expect(await at(lc)).toEqual([[RLC, YEAR, 100]]);
    expect(await at(global)).toEqual([[RZG, yearOf(RZG), 200]]);
  });

  it("each institution has its own sheet: both may hold receipt 1001, none of them twice (A6)", async () => {
    await pupil("SAME-LC");
    await pupil("SAME-RZG", true, RZG);
    const both = [row("SAME-LC", 1001, "100"), row("SAME-RZG", 1001, "200")];
    expect(await run(both, true)).toMatchObject({ ok: true });
    const held = (await mine()).filter((p) => p.receiptNo === rcpt(1001)).map((p) => [p.institutionId, p.amount]);
    expect(held.sort()).toEqual([
      [RZG, 200],
      [RLC, 100],
    ]);
    const again = await run([row("SAME-RZG", 1001, "1"), row("SAME-LC", 1002, "1"), row("SAME-LC", 1002, "1")], false);
    expect(!again.ok && again.refusals.map((x) => x.message)).toEqual([
      expect.stringContaining("already in the system"),
      expect.stringContaining("already on line"),
    ]);
  });

  it("a child with a year of that name at each institution is refused: the file does not say which was paid", async () => {
    const id = await pupil("MOVED");
    const { id: place } = await testBooks("IMP", null);
    const g7 = await gradeId("GRADE-7", place);
    const later = await yearAt(place, { startDate: "2098-04-01", endDate: "2099-03-31" }); // 2027-2028 by name too
    const [fp] = await db()
      .insert(feePlan)
      .values({ institutionId: place, academicYearId: later, gradeId: g7, admissionType: "re_registration" })
      .returning();
    await db().execute(sql`
      insert into enrolment (student_id, academic_year_id, institution_id, program_id, grade_id, admission_type,
        admission_date, fee_plan_id, status)
      select student_id, ${later}, ${place}, (select program_id from grade where id = ${g7}), ${g7}, 're_registration', '2098-04-01', ${fp!.id},
        'approved'::enrolment_status from enrolment where id = ${id}`);
    try {
      const r = await run([row("MOVED", 304, "100")], true);
      expect(!r.ok && r.refusals.map((x) => x.message)).toEqual([
        `${no("MOVED")} has a 2027-2028 enrolment at each institution: the row does not say which.`,
      ]);
      expect((await mine()).filter((p) => p.enrolmentId === id)).toEqual([]);
    } finally {
      await db().execute(sql`delete from enrolment where institution_id = ${place}`); // before cleanBooks, which takes the child
      await cleanBooks([place]);
    }
  });

  it("a row from the day Accounts started on is refused, and Accounts never starts before an imported payment (DR-15)", async () => {
    const { id: place } = await testBooks("IMB", null);
    const child = await booksPupil(place);
    const [{ admissionNo }] = await db()
      .select({ admissionNo: student.admissionNo })
      .from(student)
      .innerJoin(enrolment, eq(enrolment.studentId, student.id))
      .where(eq(enrolment.id, child));
    const at = (n: number, receivedOn: string) => run([row("", n, "105", { admissionNo, receivedOn })], true);
    const start = (goLive: string) =>
      saveOpening(ADMIN_ID, openingInput.parse({ institutionId: place, goLive }), TODAY);
    try {
      expect(await at(305, "2027-05-10")).toMatchObject({ ok: true });
      expect(await start("2027-05-10")).toMatchObject({ error: { code: "imported", message: expect.stringContaining(`${rcpt(305)}.`) } }); // prettier-ignore
      expect(await start("2027-05-11")).toEqual({ ok: true });
      const late = await at(306, "2027-05-11");
      expect(!late.ok && late.refusals.map((x) => x.message)).toEqual([
        expect.stringMatching(/^Received on 2027-05-11, and Accounts started at Example IMB\d+ on 11 May 2027: /),
      ]);
      expect(await at(306, "2027-05-09")).toMatchObject({ ok: true });
      // one of them cancelled later corrects a copying mistake: nothing in the books
      const [p] = await db()
        .select()
        .from(payment)
        .where(eq(payment.receiptNo, rcpt(306)));
      const user: AuthUser = { id: ADMIN_ID, ...rolesFor("super_admin", []), isActive: true, institutionIds: [] };
      const cancel = cancelInput.parse({ paymentId: p!.id, reason: "Wrong amount typed" });
      expect(await cancelReceipt(user, cancel, "2027-11-16")).toMatchObject({ ok: true });
      expect(await entries(place)).toEqual([]);
    } finally {
      await cleanBooks([place]);
    }
  });

  it("another year's name finds no enrolment, and writes nothing", async () => {
    await pupil("OTHER-YEAR");
    const r = await run([row("OTHER-YEAR", 303, "100")], true, "2026-2027");
    expect(!r.ok && r.refusals.map((x) => x.message).join()).toMatch(/has no 2026-2027 enrolment/);
  });
});

describe("the wipe and the money invariant", () => {
  it("the wipe removes imported payments with the rest", async () => {
    await pupil("W");
    await run([row("W", 100, "1000")], true);
    class Rollback extends Error {}
    await expect(
      db().transaction(async (tx) => {
        const n = (await countTestData(tx)).applications;
        const before = await countTestData(tx);
        expect(before.payments).toBeGreaterThan(0);
        await wipeIn(tx, n);
        const after = await countTestData(tx);
        expect(after.payments).toBe(0);
        expect(after.termEntries).toBe(0);
        throw new Rollback();
      }),
    ).rejects.toThrow(Rollback);
    expect((await mine()).some((p) => p.receiptNo === rcpt(100))).toBe(true); // rolled back
  });

  it("receipts − refunds = held for every pupil imported here", async () => {
    for (const id of made) await assertMoneyHeld(id);
    expect(await db().select({ id: enrolment.id }).from(enrolment).where(inArray(enrolment.id, made))).toHaveLength(
      made.length,
    );
  });
});
