import "./setup";
import { eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db/client";
import { emailSend, family, feePlanLine, enrolment, guardian } from "@/lib/db/schema";
import { collectionList, leftBalance } from "@/lib/db/collection";
import { familyFees } from "@/lib/db/family/fees";
import { useTransport } from "@/lib/email/mailer";
import { formatMoney } from "@/lib/format";
import { sendMonthReminders } from "@/lib/workflows/family/reminders";
import { SUPER } from "./books";
import { YEARS } from "./forms";
import { portal, type Child } from "./family-portal";
import { authUserFor } from "./users";

// Stage 4 task 8.2: the reminder on the 28th, with a stand-in mailbox. The database and the figures are real; other
// families of the database that owe are mailed too, so each check looks at its own addresses.
const TAG = `s4rem-${Date.now()}`;
const p = portal(TAG);
const DAY = "2027-10-28";
const at = (who: string) => `${who}.${TAG}@example.com`.toLowerCase();
let aisha: Child; // Raiz Learning Centre
let bilal: Child; // Raiz Learning Centre
let zayd: Child; // Raiz Global, the same family
let paid: Child; // up to date
let invited: Child; // owes, never chose a password
let gone: Child; // left, and owes
let extra: Child; // owes, with a mother's address
let last: Child; // owes

type Mail = { from: { name: string }; to: string; subject: string; text: string };
const taken: Mail[] = [];
let tried: string[] = [];
let refuse: (to: string) => boolean = () => false;
const stub = {
  sendMail: async (mail: object) => {
    const m = mail as Mail;
    tried.push(m.to);
    await new Promise((r) => setTimeout(r, 2)); // long enough for a second run to meet the first
    if (refuse(m.to)) throw new Error("550 mailbox unavailable");
    taken.push(m);
  },
};
const to = (address: string) => taken.filter((m) => m.to === address);
const rowsOf = (familyId: string) => db().select().from(emailSend).where(eq(emailSend.familyId, familyId));
const forget = () =>
  db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`); // never deleted otherwise
    await tx.delete(emailSend).where(eq(emailSend.kind, "month_reminder"));
  });

/** What Fee accounts' monthly view asks of this child. */
async function owedBy(child: Child, day = DAY) {
  return (await rowOf(child, day)).pending;
}
async function rowOf(child: Child, day = DAY) {
  const office = authUserFor(SUPER, "super_admin");
  const list = await collectionList(office, { yearIds: YEARS, month: day.slice(0, 7) }, day);
  return list.all.find((r) => r.id === child.enrolmentId)!;
}
/** Every term of the year in full, so nothing is owed up to any month. */
async function payYear(child: Child) {
  for (const [i, t] of (await rowOf(child)).terms.entries()) await p.pay(child, t.total - t.paid, i + 1);
}

beforeAll(async () => {
  useTransport(stub);
  aisha = await p.admit(at("one"), { studentName: `Aisha ${TAG}`, motherEmail: at("mum") });
  bilal = await p.admit(at("one"), { studentName: `Bilal ${TAG}`, dob: "2016-06-06", motherEmail: at("mum") });
  zayd = await p.atGlobal(at("one"), { studentName: `Zayd ${TAG}`, motherEmail: at("mum") });
  paid = await p.admit(at("paid"));
  invited = await p.admit(at("new"), { studentName: `Dana ${TAG}` });
  gone = await p.admit(at("gone"), { studentName: `Omar ${TAG}` });
  extra = await p.admit(at("extra"), { studentName: `Elia ${TAG}`, motherEmail: at("extra-mum") });
  last = await p.admit(at("last"), { studentName: `Faris ${TAG}` });
  await p.signIn(aisha.familyId);
  await p.signIn(gone.familyId);
  await p.withdraw(gone, "2027-09-30");
  await payYear(paid);
  await db()
    .delete(guardian)
    .where(inArray(guardian.familyId, [paid.familyId, invited.familyId, gone.familyId]));
}, 60_000);
beforeEach(async () => {
  await forget();
  taken.length = 0;
  tried = [];
  refuse = () => false;
});
afterAll(async () => {
  useTransport(null);
  await forget();
  await p.cleanup();
});

describe("the reminder on the 28th", () => {
  it("is one mail to a family owing at both institutions, in P9's words", async () => {
    await sendMonthReminders(DAY);
    const [a, b, z] = [await owedBy(aisha), await owedBy(bilal), await owedBy(zayd)];
    expect(Math.min(a, b, z)).toBeGreaterThan(0);
    const mails = to(at("one"));
    expect(mails).toHaveLength(1);
    expect(mails[0]).toMatchObject({
      from: { name: "Raiz Learning Centre" },
      subject: `October fees: ${formatMoney(a + b + z)}`,
    });
    expect(mails[0]!.text).toContain("Dear Fictional Father,");
    expect(mails[0]!.text).toContain(
      `To pay by the end of October: Aisha ${formatMoney(a)} and Bilal ${formatMoney(b)} to Raiz Learning Centre, Zayd ${formatMoney(z)} to Raiz Global.`,
    );
    expect(mails[0]!.text).toMatch(/All that is pending( for Term \d)?: AED [\d,]+\./);
    expect(mails[0]!.text).toContain("after signing in:\nhttp://localhost:3000/family/sign-in?to=fees");
    // the mother's, as every family mail, and both on the family's record
    expect(to(at("mum"))).toEqual([{ ...mails[0], to: at("mum") }]);
    const rows = await rowsOf(aisha.familyId);
    expect(rows.map((r) => [r.kind, r.month, r.status, r.toAddress, r.sentBy, r.enrolmentId]).sort()).toEqual([
      ["month_reminder", "2027-10-01", "sent", at("mum"), null, null],
      ["month_reminder", "2027-10-01", "sent", at("one"), null, null],
    ]);
  });

  it("goes to nobody who pays month by month and is up to date, the term still running", async () => {
    const monthly = await p.admit(at("monthly"));
    // just what is owed up to October, the oldest term first
    let owed = await owedBy(monthly);
    for (const [i, t] of (await rowOf(monthly)).terms.entries()) {
      const part = Math.min(owed, t.total - t.paid);
      await p.pay(monthly, part, i + 1);
      owed -= part;
    }
    const after = await rowOf(monthly);
    expect(after.pending).toBe(0);
    expect(after.terms.some((t) => t.due && t.paid < t.total)).toBe(true);
    await sendMonthReminders(DAY);
    expect(to(at("monthly"))).toEqual([]);
  });

  it("goes to nobody who is up to date; a child who left is asked for; no login, no link", async () => {
    await sendMonthReminders(DAY);
    expect(to(at("paid"))).toEqual([]);
    expect(to(at("gone"))[0]!.text).toMatch(/Omar AED [\d,]+ to Raiz Learning Centre/);
    const [first] = to(at("new"));
    expect(first!.text).toContain("To pay, please contact the school office.");
    expect(first!.text).not.toContain("http");
  });

  it("goes from the 28th to the month's last day, once", async () => {
    expect(await sendMonthReminders("2027-10-27")).toBe(0);
    expect(tried).toEqual([]);
    await sendMonthReminders("2027-10-29"); // the 28th's run was missed
    await sendMonthReminders("2027-10-30");
    await sendMonthReminders("2027-10-31");
    expect(to(at("one"))).toHaveLength(1);
    // November is its own month; February's last day is the 28th
    await sendMonthReminders("2027-11-28");
    expect(to(at("one"))).toHaveLength(2);
    taken.length = 0;
    await sendMonthReminders("2027-02-28");
    await sendMonthReminders("2027-10-01");
    expect(to(at("one"))).toEqual([]);
  });

  // Vercel may call a run twice, and a slow one may still be going when the next hour's starts: the claim covers both
  it("is sent once by two runs at once", async () => {
    await Promise.all([sendMonthReminders(DAY), sendMonthReminders(DAY)]);
    expect(new Set(tried).size).toBe(tried.length);
    expect(to(at("one"))).toHaveLength(1);
    expect(await rowsOf(aisha.familyId)).toHaveLength(2);
  });

  it("goes to no family that paid between two runs", async () => {
    refuse = () => true;
    await sendMonthReminders(DAY);
    await payYear(invited);
    refuse = () => false;
    await sendMonthReminders("2027-10-29");
    expect(to(at("new"))).toEqual([]);
    await db().transaction(async (tx) => {
      await tx.execute(sql`set local session_replication_role = replica`);
      for (const table of ["term_entry", "payment"])
        await tx.execute(sql`delete from ${sql.identifier(table)} where enrolment_id = ${invited.enrolmentId}`);
    });
  });

  it("ends after three families refused in a row, and the next run carries on, those refused last", async () => {
    refuse = () => true;
    expect(await sendMonthReminders(DAY)).toBe(0);
    const first = [...tried];
    const failed = await db().select().from(emailSend).where(eq(emailSend.kind, "month_reminder"));
    expect(new Set(failed.map((r) => r.familyId)).size).toBe(3);
    expect(failed.map((r) => [r.toAddress, r.status, r.error]).sort()).toEqual(
      first.map((a) => [a, "failed", "550 mailbox unavailable"]).sort(),
    );
    refuse = () => false;
    tried = [];
    expect(await sendMonthReminders("2027-10-29")).toBeGreaterThan(1);
    expect(tried.slice(-first.length).sort()).toEqual(first.sort());
  });

  // a bad address costs its own family, not the run: the refused ones are tried the longest untried first
  it("goes on past refused addresses to the families behind them", async () => {
    const refusedAt = (child: Child, address: string, time: string) =>
      db().insert(emailSend).values({ kind: "month_reminder", familyId: child.familyId, month: "2027-10-01", toAddress: address, status: "failed", error: "550", sentAt: new Date(`2027-10-28T${time}:00+04:00`) }); // prettier-ignore
    // two bad ones first in line, then a good one, a third bad one, and a good one at the very end
    await refusedAt(invited, at("new"), "09:00");
    await refusedAt(gone, at("gone"), "09:01");
    await refusedAt(aisha, at("one"), "09:02");
    await refusedAt(extra, at("extra"), "09:03");
    await refusedAt(last, at("last"), "09:04");
    const bad = [at("new"), at("gone"), at("extra")];
    refuse = (address) => bad.includes(address);
    await sendMonthReminders(DAY);
    const ours = tried.filter((a) =>
      [at("new"), at("gone"), at("one"), at("mum"), at("extra"), at("last")].includes(a),
    );
    expect(ours).toEqual([at("new"), at("gone"), at("one"), at("mum"), at("extra"), at("last")]);
    expect(to(at("last"))).toHaveLength(1);
  });

  it("goes to a family with no login email through the mother's address, without a link", async () => {
    await db().update(family).set({ loginEmail: null }).where(eq(family.id, extra.familyId));
    try {
      await sendMonthReminders(DAY);
      expect(to(at("extra"))).toEqual([]);
      expect(to(at("extra-mum"))[0]!.text).toContain("To pay, please contact the school office.");
      expect((await rowsOf(extra.familyId)).map((r) => r.toAddress)).toEqual([at("extra-mum")]);
    } finally {
      await db().update(family).set({ loginEmail: at("extra") }).where(eq(family.id, extra.familyId)); // prettier-ignore
    }
  });

  it("takes back the mark of one address alone when only that one is refused", async () => {
    refuse = (address) => address === at("mum");
    for (let i = 0; i < 2; i++) await sendMonthReminders(DAY);
    expect(to(at("one"))).toHaveLength(1);
    refuse = () => false;
    await sendMonthReminders("2027-10-29");
    expect(to(at("one"))).toHaveLength(1);
    expect(to(at("mum"))).toHaveLength(1);
  });

  it("stops when its time is up", async () => {
    expect(await sendMonthReminders(DAY, 0)).toBe(0);
    expect(tried).toEqual([]);
  });

  it("is refused by the database twice for one address and month, and outside that kind", async () => {
    await sendMonthReminders(DAY);
    const row = { kind: "month_reminder" as const, familyId: aisha.familyId, toAddress: at("one"), status: "sent" as const }; // prettier-ignore
    const put = (over: object) =>
      db()
        .insert(emailSend)
        .values({ ...row, month: "2027-10-01", ...over });
    const refusal = async (q: Promise<unknown>) =>
      q.then(
        () => "stored",
        (e: { cause?: { constraint_name?: string } }) => e.cause?.constraint_name,
      );
    expect(await refusal(put({}))).toBe("email_send_month_once");
    expect(await refusal(put({ month: null }))).toBe("email_send_month");
    expect(await refusal(put({ kind: "family_password" }))).toBe("email_send_month");
    expect(await refusal(put({ familyId: null, toAddress: at("other") }))).toBe("email_send_family");
  });
});

/** The amount the mail asks for and all it calls pending are the parent's own Fees page (P4). */
async function mailed(child: Child, address: string, day = DAY) {
  await forget();
  taken.length = 0;
  await sendMonthReminders(day);
  const fees = await familyFees({ familyId: child.familyId }, day);
  const [mail] = to(address);
  expect(mail!.subject).toBe(`October fees: ${formatMoney(fees.toMonth)}`);
  expect(mail!.text).toContain(`${formatMoney(fees.pending)}.`);
  return { text: mail!.text, ...fees };
}

describe("what the reminder asks for", () => {
  it("is all a child who left owes, with no term to name", async () => {
    const owed = await leftBalance(gone.enrolmentId);
    expect(owed).toBeGreaterThan(0);
    const got = await mailed(gone, at("gone"));
    expect([got.toMonth, got.pending]).toEqual([owed, owed]);
    expect(got.text).toContain(`Omar ${formatMoney(owed)} to Raiz Learning Centre.`);
    expect(got.text).toContain(`All that is pending: ${formatMoney(owed)}.`);
    expect(got.text).not.toContain("for Term");
  });

  it("names the term the year is in, and counts last year's debt with this year's months", async () => {
    const before = await mailed(invited, at("new"));
    expect(before.text).toContain(`All that is pending for Term 2: ${formatMoney(before.pending)}.`);
    const old = await p.yearBefore(invited);
    const [e] = await db().select().from(enrolment).where(eq(enrolment.id, old));
    await db().insert(feePlanLine).values({ feePlanId: e!.feePlanId, kind: "tuition", label: "Tuition fee", chargeBasis: "termly", amount: 900, standardAmount: 900, sortOrder: 0, monthMask: 0b111 | (0b1111 << 5) | (0b111 << 9) }); // prettier-ignore
    expect(await leftBalance(old)).toBe(900);
    const after = await mailed(invited, at("new"));
    expect([after.toMonth, after.pending]).toEqual([before.toMonth + 900, before.pending + 900]);
    expect(after.text).toContain(`Dana ${formatMoney(before.toMonth + 900)} to Raiz Learning Centre.`);
    expect(after.text).toContain(`All that is pending for Term 2: ${formatMoney(before.pending + 900)}.`);
  });

  it("takes a term paid above its total as that term paid, and no more off the others", async () => {
    const before = await mailed(extra, at("extra"));
    const [first] = (await rowOf(extra)).terms;
    await p.pay(extra, first!.total + 100, 1);
    const after = await mailed(extra, at("extra"));
    expect([after.toMonth, after.pending]).toEqual([before.toMonth - first!.total, before.pending - first!.total]);
    expect(after.toMonth).toBeGreaterThan(0);
  });
});
