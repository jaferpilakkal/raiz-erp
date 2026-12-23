import "./setup";
import { eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db/client";
import { collectionList } from "@/lib/db/collection";
import { emailSend, guardian } from "@/lib/db/schema";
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

  it("stops at the mailbox's first refusal, and the next run carries on with the rest, the refused one last", async () => {
    refuse = () => true;
    expect(await sendMonthReminders(DAY)).toBe(0);
    const firstFamily = [...tried];
    expect(firstFamily.length).toBeGreaterThan(0);
    expect(firstFamily.length).toBeLessThanOrEqual(2);
    const failed = await db().select().from(emailSend).where(eq(emailSend.kind, "month_reminder"));
    expect(failed.map((r) => [r.toAddress, r.status, r.error]).sort()).toEqual(
      firstFamily.map((a) => [a, "failed", "550 mailbox unavailable"]).sort(),
    );
    refuse = () => false;
    tried = [];
    expect(await sendMonthReminders("2027-10-29")).toBeGreaterThan(1);
    expect(tried.slice(-firstFamily.length)).toEqual(firstFamily);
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
