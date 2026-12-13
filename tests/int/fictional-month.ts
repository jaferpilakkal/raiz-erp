// The wireframe's September and October 2027 (docs/wireframes/raiz-accounts-wireframe.html v1.1), posted into two
// institutions' books through the real workflows (plan M17, decision 15). What it comes to is lib/books/__tests__/golden.
import { eq, sql } from "drizzle-orm";
import type { AuthUser } from "@/lib/authz";
import type { FormKind } from "@/lib/books/forms";
import type { WaitingKey } from "@/lib/books/waiting";
import { formChoices } from "@/lib/db/books/add";
import { dayPage, firstBusyDay, firstOpenDay } from "@/lib/db/books/day";
import { owedItems } from "@/lib/db/books/owed";
import { onItsWay } from "@/lib/db/books/waiting";
import { db } from "@/lib/db/client";
import { bookAccount } from "@/lib/db/schema";
import { withActor } from "@/lib/db/with-actor";
import * as v from "@/lib/validators/books";
import { collectInput, refundInput } from "@/lib/validators/collection";
import { closeDay } from "@/lib/workflows/books/day";
import { addEntry } from "@/lib/workflows/books/entries";
import { personNamed } from "@/lib/workflows/books/party";
import { payOutAdvance, paySalaries, postSalaryMonth } from "@/lib/workflows/books/people";
import { settlePayout } from "@/lib/workflows/books/settle";
import { saveDirectors, saveMoneyAccounts, saveOpening } from "@/lib/workflows/books/setup";
import { collectPayment } from "@/lib/workflows/collection/collect";
import { refundOverpaid } from "@/lib/workflows/collection/money";
import { lowerTuition, pupil } from "./books";

export const GO_LIVE = "2027-09-01";
export const DAY = "2027-10-14";
const sep = (d: number) => `2027-09-${String(d).padStart(2, "0")}`;
const oct = (d: number) => `2027-10-${String(d).padStart(2, "0")}`;

type Result = { ok: boolean; code?: string; error?: { code: string } };
async function must<T extends Result>(what: string, result: Promise<T>): Promise<T> {
  const r = await result;
  if (!r.ok) throw new Error(`${what}: ${r.code ?? r.error?.code}`);
  return r;
}

/** `school` is the wireframe's Raiz Learning Centre, `other` its Raiz Global; their books have not started. */
export async function fictionalMonth(admin: AuthUser, school: string, other: string) {
  // a payment is never received after it was saved (payment_received_on), and these days have not come yet
  const savedOn = (t: "payment" | "refund", at: string) =>
    db().execute(sql.raw(`alter table ${t} alter column created_at set default ${at}`));
  const each = async (at: string) => {
    for (const t of ["payment", "refund"] as const) await savedOn(t, at);
  };
  await each(`'${DAY} 20:00+04'`);
  try {
    await post(admin, school, other);
  } finally {
    await each("now()");
  }
}

async function post(admin: AuthUser, school: string, other: string) {
  const actor = admin.id;
  /** An account by its key or its name. */
  const account = async (of: string, name: string) => {
    const all = await db().select().from(bookAccount).where(eq(bookAccount.institutionId, of));
    return all.find((a) => a.key === name || a.name === name)!.id;
  };
  const add = (form: FormKind, date: string, fields: object, of = school) =>
    must(`${form} ${date}`, addEntry(actor, v.entryInput.parse({ institutionId: of, form, date, ...fields }), date));
  const fee = async (child: string, amount: number, day: string, mode = "cash") =>
    must(
      `fee ${day}`,
      collectPayment(
        admin,
        collectInput.parse({
          enrolmentId: child,
          amount,
          mode,
          reference: mode === "cash" ? "" : mode === "cheque" ? "000123" : "REF-1",
          receivedOn: day,
        }),
        day,
      ),
    );
  const pay = async (name: string, amount: number, day: string, mode?: string) =>
    fee(await pupil(school, name), amount, day, mode);
  /** 8,400.00 by transfer from a pupil who turns out to owe less, so that a part can go back. */
  const overpaid = async (name: string, day: string) => {
    const child = await pupil(school, name);
    await fee(child, 8400, day, "account_transfer");
    await lowerTuition(child, 3000);
    return child;
  };
  const refund = async (child: string, amount: number, day: string) => {
    const input = { enrolmentId: child, term: 1, amount, refundedOn: day, mode: "account_transfer", reference: "REF-2", reason: "Paid twice" }; // prettier-ignore
    await must(`refund ${day}`, refundOverpaid(admin, refundInput(day).parse(input), day));
  };
  const settle = async (
    kind: WaitingKey,
    day: string,
    arrived: string,
    covers: (paidOn: string) => boolean,
    note = "",
  ) => {
    const waiting = (await onItsWay(db(), school)).waiting.filter((w) => w.key === kind && covers(w.day));
    const item = Object.fromEntries(waiting.map((w) => [w.item, "on"]));
    const input = v.settleInput.parse({ institutionId: school, kind, date: day, into: bank, arrived, item, note });
    await must(`settle ${day}`, settlePayout(actor, input, day));
  };
  /** Closes every day up to `last`, each with its boxes counted as they should be but for what `short` takes. */
  const closeTo = async (last: string, short: { day: string; fils: number; reason: string } | null = null) => {
    for (;;) {
      const open = await firstOpenDay(db(), school, GO_LIVE);
      if (open > last) return;
      const day = (await firstBusyDay(db(), school, open, last)) ?? last;
      const page = await dayPage(school, GO_LIVE, last, day);
      const miss = short?.day === day ? short : null;
      const input = {
        institutionId: school,
        day,
        box: Object.fromEntries(
          page.boxes.map((b) => [
            b.id,
            { shown: b.shouldHold, counted: ((b.shouldHold - (miss?.fils ?? 0)) / 100).toFixed(2), reason: miss?.reason ?? "" }, // prettier-ignore
          ]),
        ),
        tick: Object.fromEntries(page.documents.map((d) => [d.id, "on"])),
      };
      await must(`close ${day}`, closeDay(actor, v.closeDayInput.parse(input), last));
    }
  };
  const person = async (name: string) => {
    const find = async () => (await formChoices(db(), school)).people.find((p) => p.name === name)?.value;
    const known = await find();
    if (known) return known;
    await must(name, saveDirectors(actor, v.namesInput.parse({ institutionId: school, newName: name })));
    return (await find())!;
  };

  // Setup, A10
  await must("bank", saveMoneyAccounts(actor, v.moneyAccountsInput.parse({ institutionId: school, newBank: "Example Bank" }))); // prettier-ignore
  const bank = await account(school, "Example Bank");
  const cash = await account(school, "cash");
  const theirCash = await account(other, "cash");
  const opening = (institutionId: string, balance: Record<string, string>, row: object) =>
    must(
      "opening",
      saveOpening(actor, v.openingInput.parse({ institutionId, goLive: GO_LIVE, balance, row }), GO_LIVE),
    );
  await opening(other, { [theirCash]: "51,000.00" }, {});
  await opening(
    school,
    {
      [cash]: "2,000.00",
      [bank]: "150,000.00",
      [await account(school, "vat_reclaim")]: "400.00",
      [await account(school, "vat_owed")]: "1,900.00",
    },
    {
      1: { kind: "deposits_paid", who: "Example Landlord", what: "Ejari", amount: "10,000.00" },
      2: { kind: "deposits_paid", who: "DEWA", amount: "2,000.00" },
      3: { kind: "bills", who: "Example Bus Company", amount: "3,150.00", dueOn: sep(15) },
      4: { kind: "salaries_to_pay", what: "Salaries to pay, August", amount: "58,000.00" },
    },
  );
  const toPay = async () => (await owedItems(db(), school, "owed_by")).find((i) => i.what.includes("alaries"))!.item;
  const payout = async (what: string, date: string, fils: number) => {
    const item = await toPay();
    const pays = { institutionId: school, createdBy: actor, item, what, date, from: [{ account: bank, fils }] };
    await withActor(actor, "books", (tx) => paySalaries(tx, pays));
  };
  const bill =
    (name: string, of = school) =>
    async (beforeVat: string, vat = "") => ({
      category: await account(of, name),
      beforeVat,
      vat,
    });

  // September
  await payout("Salaries paid, August", sep(1), 58_000_00);
  await add("expense", sep(2), { ...(await bill("Rent")("9,500.00")), what: "September rent", money: bank });
  for (const [i, amount] of [8400, 8400, 8400, 8400, 7140].entries())
    await pay(`Cash Example ${i + 1}`, amount, sep(3 + i));
  for (const [i, amount] of [8400, 8400, 8400, 6300].entries())
    await pay(`Card Example ${i + 1}`, amount, sep(6 + i), "pos");
  for (const [i, amount] of [8400, 8400, 4200].entries())
    await pay(`Link Example ${i + 1}`, amount, sep(7 + i), "nomod");
  for (const [i, amount] of [8400, 8400, 8400, 8400, 8400, 3360].entries())
    await pay(`Transfer Example ${i + 1}`, amount, sep(9 + i), "account_transfer");
  await refund(await overpaid("Salim Example", sep(8)), 1050, sep(16));
  const ahmed = await withActor(actor, "books", (tx) => personNamed(tx, school, "Ahmed Example"));
  const advance = (await withActor(
    actor,
    "books",
    (tx) =>
    payOutAdvance(tx, { institutionId: school, createdBy: actor, partyId: ahmed, fils: 1_000_00, from: cash, date: sep(10) }), // prettier-ignore
  ))!;
  const bus = (await formChoices(db(), school)).open.find((o) => o.key === "bills")!;
  await add("pay_bill", sep(15), { party: bus.partyId!, amount: "3,150.00", money: bank, item: { [bus.item]: "on" } });
  await add("other_income", sep(17), {
    ...(await bill("others")("1,200.00", "60.00")),
    money: cash,
    note: "Hall hire",
  });
  await add("expense", sep(18), { ...(await bill("Office Items")("860.00", "43.00")), what: "Files and paper", purchasedFrom: "Example Stationers", money: cash }); // prettier-ignore
  await settle("card_waiting", sep(20), "31,027.50", () => true);
  await add("expense", sep(21), { ...(await bill("Refreshments")("120.00", "6.00")), what: "Drinking water", purchasedFrom: "Example Grocery", money: cash }); // prettier-ignore
  await settle("nomod_waiting", sep(22), "20,475.00", () => true);
  await add("transfer", sep(25), { money: cash, to: bank, amount: "38,000.00" });
  await add("expense", sep(27), { ...(await bill("Utilities - Water & Electricity")("1,240.00", "62.00")), what: "Water and electricity", money: bank }); // prettier-ignore
  await add("expense", sep(30), { ...(await bill("Bank charges")("25.00")), what: "Bank charge", money: bank });
  await add("bill", sep(30), { ...(await bill("Student Transportation")("2,200.00", "110.00")), who: "Example Bus Company", what: "September bill", dueOn: oct(15) }); // prettier-ignore
  await withActor(actor, "books", (tx) =>
    postSalaryMonth(
      tx,
      { institutionId: school, createdBy: actor, month: "2027-09", what: "Salaries to pay, September", gross: 58_000_00, recovered: [{ item: advance, fils: 500_00 }] }, // prettier-ignore
      sep(30),
    ),
  );
  await closeTo(sep(30), { day: sep(21), fils: 20_00, reason: "Not found after two counts" });

  // October, up to the 12th closed
  await payout("Salaries paid, September", oct(1), 57_500_00);
  await add("expense", oct(1), { ...(await bill("Rent")("9,500.00")), what: "October rent", money: bank });
  for (const [i, day] of [1, 1, 4, 4, 5, 5, 6, 8, 8, 11].entries()) await pay(`Term Example ${i + 1}`, 2100, oct(day));
  await pay("Mariam Example", 4200, oct(12));
  await pay("Omar Example", 8400, oct(2), "pos");
  await pay("Layla Example", 8400, oct(4), "account_transfer");
  const nadia = await overpaid("Nadia Example", oct(1));
  for (const name of ["Rashid", "Amna", "Saif"]) await pay(`${name} Example`, 2100, oct(5), "nomod");
  await add("deposit_taken", oct(6), { who: "Example Canteen Services", what: "Canteen", amount: "2,000.00", money: bank }); // prettier-ignore
  await pay("Noura Example", 2100, oct(7), "cheque");
  await add("expense", oct(7), { ...(await bill("Car Fuel")("180.00", "9.00")), what: "Car fuel", money: cash });
  await settle("card_waiting", oct(8), "8,274.00", (day) => day === oct(2));
  await add("bill", oct(8), { ...(await bill("Office Items")("420.00", "21.00")), who: "Example Stationers", reference: "2291", what: "Bill 2291", dueOn: oct(20) }); // prettier-ignore
  await add("to_person", oct(9), { person: await person("Khalid Example"), amount: "500.00", money: bank, what: "Personal use, company card" }); // prettier-ignore
  await add("income_later", oct(10), { ...(await bill("others")("800.00", "40.00")), who: "Community Club Example", note: "Hall hire", dueOn: oct(25) }); // prettier-ignore
  for (const name of ["Hessa", "Jassim"]) await pay(`${name} Example`, 2100, oct(11), "pos");
  await add("paid_for_other", oct(11), { ...(await bill("Cleaning Items", other)("1,000.00", "50.00")), what: "Cleaning items", money: bank }); // prettier-ignore
  await pay("Sultan Example", 2100, oct(12), "nomod");
  await settle("nomod_waiting", oct(12), "315.00", () => false, "Asked Nomod support");
  await add("person_paid", oct(12), { person: await person("Sara Example"), ...(await bill("Office Items")("200.00")), what: "Printer ink" }); // prettier-ignore
  await closeTo(oct(12));

  // the 13th, still to be closed, and today
  await pay("Faisal Example", 2100, oct(13));
  await pay("Salma Example", 2100, oct(13));
  await pay("Yusuf Example", 2625, oct(13), "pos");
  await pay("Maryam Example", 1575, oct(13));
  await pay("Adam Example", 3150, oct(13), "account_transfer");
  await pay("Zayd Example", 2100, oct(13), "nomod");
  await add("expense", oct(13), { ...(await bill("Refreshments")("80.00", "4.00")), what: "Drinking water", purchasedFrom: "Example Grocery", money: cash }); // prettier-ignore
  await refund(nadia, 525, oct(13));
  await add("transfer", oct(13), { money: cash, to: bank, amount: "20,000.00" });
  await pay("Huda Example", 1260, DAY);
  await add("expense", DAY, { ...(await bill("Utilities - Printer")("1,000.00", "50.00")), what: "Printer toner", purchasedFrom: "Example Office Supplies", deduction: "50.00", deductionReason: "Old toner returned", extra: "10.00", extraReason: "Delivery", money: bank }); // prettier-ignore

  // Raiz Global: fees, and a bill not paid yet
  for (const amount of [8400, 8400, 4200]) await fee(await pupil(other), amount, oct(4));
  await add("bill", oct(5), { ...(await bill("Rent", other)("2,000.00")), who: "Example Landlord", what: "October rent" }, other); // prettier-ignore
  return { bank };
}
