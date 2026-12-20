// See capture-hr.sh. The Accounts portal on the fictional September and October 2027 of its drawing, at the drawing's day.
import { eq, sql } from "drizzle-orm";
import { db } from "../../../lib/db/client";
import { institution } from "../../../lib/db/schema";
import { withActor } from "../../../lib/db/with-actor";
import { closeMonthOf, SUPER, testBooks } from "../../../tests/int/books";
import { DAY, fictionalMonth } from "../../../tests/int/fictional-month";
import { authUserFor } from "../../../tests/int/users";
import { on, open, run, shoot, start, type Shot } from "./shoot";

const RLC = "22222222-2222-4222-8222-222222222222";
const RG = "11111111-1111-4111-8111-111111111111";

/** Fills in the form that is open, not the phone's picker of forms above it. */
const bill = (pick: Record<string, string>, type: Record<string, string>): Shot[2] => {
  return async (page) => {
    const form = page.locator("form").filter({ has: page.getByRole("button", { name: "Save" }) });
    for (const [label, option] of Object.entries(pick)) {
      const of = form.getByLabel(label).first();
      const value = await of.locator("option", { hasText: option }).first().getAttribute("value");
      await of.selectOption(value!);
    }
    for (const [label, text] of Object.entries(type)) await form.getByLabel(label).first().fill(text);
    if ("Amount before VAT (AED)" in type) await page.getByLabel("VAT applicable, 5%").check();
  };
};

/** Ticks September on a VAT form and types what the return says. */
const settled = (money: string, label: string, amount: string): Shot[2] => {
  return async (page) => {
    await page.getByRole("group", { name: "Months it settles" }).getByRole("checkbox").first().check();
    await bill({ [money]: "Example Bank" }, { [label]: amount })!(page);
  };
};

async function main() {
  on(DAY);
  const [school, other] = [await testBooks("FMS", null), await testBooks("FMO", null)];
  await fictionalMonth(authUserFor(SUPER, "super_admin"), school.id, other.id);
  // September is closed, for its VAT: the drawing's dashboard still has it open
  await closeMonthOf(school, "2027-09");
  // the drawing's two institutions, by name; the seed's step aside
  await withActor(SUPER, "pictures", async (tx) => {
    await tx.update(institution).set({ name: "Seed A" }).where(eq(institution.id, RLC));
    await tx.update(institution).set({ name: "Seed B" }).where(eq(institution.id, RG));
    await tx.update(institution).set({ name: "Raiz Learning Centre" }).where(eq(institution.id, school.id));
    await tx.update(institution).set({ name: "Raiz Global" }).where(eq(institution.id, other.id));
  });
  // when the drawing says they were entered, not when this ran
  await db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`);
    await tx.execute(sql`update book_entry set created_at = entry_date + time '10:00' + (created_at - date_trunc('day', created_at)) / 24`); // prettier-ignore
  });
  const [at, there] = [`institution=${school.id}`, `institution=${other.id}`];
  const add = (form: string) => `/accounts/add?${at}&form=${form}`;
  await start(DAY);
  await shoot("admin@raiz.test", [
    ["a1-dashboard", `/accounts?${at}`],
    ["a1-other-institution", `/accounts?${there}`],
    ["a2-income", add("other_income"), bill({ Category: "Others", "Received into": "Example Bank" }, { "Amount before VAT (AED)": "1,200.00", Note: "Hall hire for a community event" })], // prettier-ignore
    ["a2-income-later", add("income_later")],
    ["a2-expense", add("expense"), bill({ Category: "Utilities - Printer", "Paid by": "Example Bank" }, { Particular: "Printer toner", "Purchased from": "Example Office Supplies", "Amount before VAT (AED)": "1,000.00", "Deduction (AED)": "50.00", "Extra charges (AED)": "10.00" })], // prettier-ignore
    ["a2-expense-by-a-person", add("expense"), bill({ Category: "Office Items", "Paid by": "Khalid Example" }, { Particular: "Printer paper", "Purchased from": "Example Stationers", "Amount before VAT (AED)": "300.00" })], // prettier-ignore
    ["a2-from-supplier", add("from_supplier"), bill({ "Expense category it comes off": "Utilities - Printer" }, { Supplier: "Example Office Supplies", "Amount before VAT (AED)": "200.00" })], // prettier-ignore
    ["a2-other-institution", add("paid_for_other")],
    ["a2-transfer", add("transfer")],
    ["a2-vat-paid", add("vat_paid"), settled("Paid from", "Amount paid", "8,300.00")],
    ["a2-vat-refunded", add("vat_refunded"), settled("Received into", "Amount received", "100.00")],
    ["a2-vat-none", `/accounts/add?${there}&form=vat_paid`],
    ["a2-adjustment", add("adjustment")],
    ["a3-entries", `/accounts/entries?${at}`],
    ["a6-owed", `/accounts/owed?${at}`],
    ["a9-reports", `/accounts/reports?${at}`],
    ["a9-vat", `/accounts/reports?${at}&report=vat-summary`],
    ["a10-setup", `/accounts/setup?${at}`],
    ["a10-income-open", `/accounts/setup?${at}`, open("Income categories")],
    ["a10-opening-open", `/accounts/setup?${there}`, open("Go-live")],
  ]);
}
run(main);
