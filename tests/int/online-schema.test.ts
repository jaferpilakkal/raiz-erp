import { cleanOnline, NOW, openForMoney } from "./online";
import { sql, type SQL } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db/client";
import { broken, OFFICER, RLC, RZG } from "./forms";
import { portal, type Child } from "./family-portal";

// Stage 4 task 6.2: what the database itself refuses of an online payment.
const TAG = `s4db-${Date.now()}`;
const p = portal(TAG);
let child: Child;
let other: Child;
let restore: () => Promise<void>;

const run = (q: SQL) => db().execute<Record<string, string>>(q);
const why = (q: SQL) =>
  run(q).then(
    () => "",
    (e: { cause?: { message?: string } }) => e.cause?.message ?? "refused",
  );
const waiting = async (over: SQL = sql`${RLC}, ${child.familyId}, 'all', 10000, 'login'`) =>
  (
    await run(sql`insert into online_payment (institution_id, family_id, what, amount_fils, source)
      values (${over}) returning id`)
  )[0]!.id!;
const toMatch = (charge: string, institution = RLC) =>
  sql`insert into online_payment (institution_id, source, status, why, amount_fils, paid_fils, paid_at, charge_id)
      values (${institution}, 'elsewhere', 'to_match', 'not_ours', 100, 100, ${NOW.toISOString()}, ${charge})`;
const payment = (by: string | null, online: string | null, no: string) => sql`
  insert into payment (enrolment_id, institution_id, academic_year_id, amount, received_on, mode, reference, receipt_no,
    imported, created_by, online_payment_id)
  select id, institution_id, academic_year_id, 1, '2026-12-01', 'nomod', 'x', ${no}, true, ${by}, ${online}
  from enrolment where id = ${child.enrolmentId}`;

beforeAll(async () => {
  restore = await openForMoney();
  child = await p.admit(`a.${TAG}@example.com`);
  other = await p.atGlobal(`a.${TAG}@example.com`);
}, 60_000);
afterAll(async () => {
  await cleanOnline();
  await p.cleanup();
  await restore();
});

describe("an online payment in the database", () => {
  it("is one for one Nomod charge at an institution, however the charge is written", async () => {
    const hex = "0f8fad5bd9cb469fa165708677289501";
    await run(toMatch(`ch_${hex}`));
    expect(await broken(run(toMatch(`ch_${hex}`)))).toBe("online_payment_charge_once");
    expect(await broken(run(toMatch("0F8FAD5B-D9CB-469F-A165-708677289501")))).toBe("online_payment_charge_once");
    expect(await broken(run(toMatch(`ch_${hex}`, RZG)))).toBe("");
  });

  it("gives a payment a member of staff or an online payment, never both and never neither", async () => {
    const online = await waiting();
    expect(await broken(run(payment(null, null, `${TAG}-1`)))).toBe("payment_taken_by");
    expect(await broken(run(payment(OFFICER, online, `${TAG}-2`)))).toBe("payment_taken_by");
    const entry = (kind: string) => sql`insert into term_entry (enrolment_id, term, amount, kind, carry_id)
      values (${child.enrolmentId}, 1, 1, ${kind}, gen_random_uuid())`;
    expect(await broken(run(entry("carry_in")))).toBe("term_entry_taken_by");
    const book = sql`insert into book_entry (institution_id, kind, entry_date, what) values (${RLC}, 'transfer', '2027-10-01', 'x')`;
    expect(await why(book)).toMatch(/book_entry/);
  });

  it("holds one institution: a part or a payment of the other's child is refused", async () => {
    const online = await waiting();
    const part = (institution: string, c: Child) => sql`
      insert into online_payment_part (online_payment_id, institution_id, enrolment_id, academic_year_id, amount)
      select ${online}, ${institution}, id, academic_year_id, 1 from enrolment where id = ${c.enrolmentId}`;
    expect(await broken(run(part(RLC, other)))).toBe("online_payment_part_enrolment_fk");
    expect(await broken(run(part(RZG, other)))).toBe("online_payment_part_payment_fk");
    expect(await broken(run(part(RLC, child)))).toBe("");
    expect(await why(sql`update online_payment_part set amount = 2 where online_payment_id = ${online}`)).toMatch(
      "kept",
    );
  });

  it("only moves forward, keeps what was asked, and is never deleted", async () => {
    const id = await waiting();
    const set = (s: SQL) => why(sql`update online_payment set ${s} where id = ${id}`);
    for (const change of [
      sql`amount_fils = 1`,
      sql`institution_id = ${RZG}`,
      sql`family_id = null, source = 'link'`,
      sql`source = 'link'`,
    ])
      expect(await set(change)).toMatch("never changes");
    expect(await set(sql`status = 'matched'`)).toMatch(/cannot become|violates/);
    expect(await set(sql`status = 'paid'`)).toMatch("online_payment_paid"); // nothing paid said
    expect(await set(sql`status = 'paid', paid_at = now(), paid_fils = 10000, charge_id = 'ch_a'`)).toBe("");
    expect(await set(sql`status = 'waiting', paid_at = null, paid_fils = null`)).toMatch(/written once|cannot become/);
    expect(await set(sql`status = 'to_match', why = 'amount'`)).toMatch("cannot become");
    expect(await set(sql`charge_id = 'ch_b'`)).toMatch("written once");
    expect(await set(sql`fee_fils = 5`)).toBe("");
    expect(await why(sql`delete from online_payment where id = ${id}`)).toMatch("kept");
    for (const table of ["online_payment", "online_payment_part", "nomod_event"])
      expect(await why(sql`truncate ${sql.identifier(table)} cascade`)).toMatch("kept");
  });
});
