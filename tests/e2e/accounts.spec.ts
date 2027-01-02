import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";
import { clearNumbers, confirmFromList, openPortal, savePayment, signIn, signOut, submitForm, unlock } from "./helpers";

// M17: the Accounts portal, in Raiz Learning Centre's books. Fictional names and figures (the wireframe's).
test.describe.configure({ mode: "serial" });
const RLC = "22222222-2222-4222-8222-222222222222";
const TODAY = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Dubai" });

const sql = postgres(process.env.DATABASE_URL!);
let trn: string | null = null;
let paidBy = ""; // the enrolment the day close's payment is for
test.afterAll(async () => {
  await sql.begin(async (tx) => {
    // money rows are insert-only by trigger
    await tx`set local session_replication_role = replica`;
    // the other specs' fees would reach books that have started, and their staff could not be deleted then
    for (const t of [
      "bank_match_line",
      "bank_match",
      "receipt_flag",
      "book_set_aside",
      "day_count",
      "day_close_box",
      "day_close_collector",
      "day_close",
      "book_line",
      "book_entry_check",
      "vat_settled_month",
      "book_entry",
      "book_item",
      "book_party",
      "month_close",
      "books",
    ])
      await tx`delete from ${tx(t)} where institution_id = ${RLC}`;
    await tx`delete from book_account where institution_id = ${RLC} and name in ('Example Bank', 'Example category')`;
    if (!paidBy) return;
    for (const t of ["document", "term_entry", "payment"])
      await tx`delete from ${tx(t)} where enrolment_id = ${paidBy}`;
    await clearNumbers(tx, RLC);
    await tx`update institution set trn = ${trn} where id = ${RLC}`;
  });
  await sql.end();
});

test("the super admin sets up the accounts and starts the books", async ({ page }) => {
  await signIn(page, "admin@raiz.test");
  await openPortal(page, "Accounts");
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Settings" }).click();
  await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
  await page.getByLabel("Institution").selectOption({ label: "Raiz Learning Centre" });
  await expect(page).toHaveURL(new RegExp(`institution=${RLC}`));
  await expect(page.getByText("Accounts not started")).toBeVisible();

  await unlock(page, "Cash & bank");
  await page.getByRole("button", { name: "Add bank account" }).click();
  await page.getByLabel("New bank account").fill("Example Bank");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("row", { name: /Example Bank/ })).toContainText("Account transfers");

  await unlock(page, "Go-live");
  await page.getByLabel("Accounts starts on").fill(TODAY);
  await expect(page.getByLabel("Financial year starts")).toHaveValue("4");
  await page.getByLabel("Cash in hand, amount").fill("2,000.00");
  await page.getByLabel("Example Bank, amount").fill("150,000.00");
  await page.getByLabel("VAT receivable, amount").fill("400.00");
  await page.getByLabel("VAT payable, amount").fill("1,900.00");
  await page.getByRole("button", { name: "Add a balance" }).click();
  await page.getByLabel("Unpaid bill, who").fill("Example Bus Company");
  await page.getByLabel("Unpaid bill, what for").fill("August transport");
  await page.getByLabel("Unpaid bill, amount").fill("3,150.00");
  await page.getByRole("button", { name: "Add a balance" }).click();
  await page.getByLabel("What it is").last().selectOption({ label: "Deposit paid" });
  await page.getByLabel("Deposit paid, who").fill("Ejari, DEWA");
  await page.getByLabel("Deposit paid, amount").fill("12,000.00");
  // the rest and the total follow what is typed
  await expect(page.getByRole("row", { name: /Opening equity/ })).toContainText("159,350.00");
  await expect(page.getByRole("row", { name: /^Total/ })).toContainText("164,400.00");
  await page.getByRole("button", { name: "Save" }).click();

  const list = page.getByTestId("opening");
  await expect(list.getByRole("row", { name: /Unpaid bill: Example Bus Company/ })).toContainText("3,150.00");
  await expect(list.getByRole("row", { name: /Opening equity/ })).toContainText("159,350.00");
  await expect(list.getByRole("row", { name: /^Total/ })).toHaveText("Total164,400.00164,400.00");
  await expect(page.getByText("Financial year starts 1 April")).toBeVisible();

  await unlock(page, "Directors");
  await page.getByRole("button", { name: "Add director" }).click();
  await page.getByLabel("New name").fill("Khalid Example");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "Khalid Example" })).toBeVisible();
  await signOut(page);
});

test("an institution admin sees their own setup, and changes only the categories", async ({ page }) => {
  await signIn(page, "admin.lc@raiz.test");
  await page.goto("/accounts/setup");
  await expect(page.getByTestId("opening")).toContainText("159,350.00");
  await expect(page.getByLabel("Institution")).toHaveCount(0);
  await expect(page.getByRole("switch")).toHaveCount(2); // the expense and the income categories
  await unlock(page, "Expense categories");
  await page.getByRole("button", { name: "Add category" }).click();
  await page.getByLabel("New name").fill("Example category");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Example category")).toBeVisible();
  await unlock(page, "Income categories");
  await page.getByRole("button", { name: "Add category" }).click();
  await page.getByLabel("New name").fill("Example category"); // a name is unique within its type only
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByTestId("income-categories").getByRole("row", { name: /Example category/ })).toContainText(
    "Added here · not used yet",
  );
});

test("the accounts keeper adds an expense, pays a bill and repays nobody", async ({ page }) => {
  await signIn(page, "admin.lc@raiz.test");
  await openPortal(page, "Accounts");
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Add", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Add", level: 1 })).toBeVisible();
  const journal = page.getByTestId("journal").locator("tbody tr");
  const crumb = page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("link", { name: "Add" });

  await page.getByRole("link", { name: "Record an expense" }).click();
  // Record an expense: the VAT is worked out, and both sides show before saving
  await page.getByLabel("Category").selectOption({ label: "Utilities - Printer" });
  await page.getByLabel("Particulars").fill("Printer toner");
  await page.getByLabel("Supplier").fill("Example Office Supplies");
  await page.getByLabel("Paid from").selectOption({ label: "Example Bank" });
  await page.getByLabel("Amount (AED)").fill("1,000.00");
  await page.getByLabel("VAT 5%").check();
  await expect(page.getByLabel("VAT (AED)")).toHaveValue("50.00");
  // or the total first: the amount before VAT follows it, and the other way round
  const [before, total] = [page.getByLabel("Amount (AED)"), page.getByLabel("Total (AED)")];
  await expect(total).toHaveValue("1,050.00");
  await total.fill("100");
  await expect(before).toHaveValue("95.24");
  await expect(page.getByLabel("VAT (AED)")).toHaveValue("4.76");
  await before.fill("1,000.00");
  await expect(total).toHaveValue("1,050.00");
  await page.getByText("Deductions and charges").click();
  await page.getByLabel("Deduction (AED)").fill("50");
  await page.getByLabel("Extra charges (AED)").fill("10");
  await expect(journal).toHaveText(["Utilities - Printer960.00", "VAT receivable50.00", "Example Bank1,010.00"]);
  // a missing reason is refused by the form itself, and nothing typed is lost
  await page.getByRole("button", { name: "Save" }).click();
  await page.getByLabel("Deduction reason").fill("Discount at the till");
  await page.getByLabel("Charges reason").fill("Delivery");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Expense: saved.")).toBeVisible();
  await expect(page.getByLabel("Particulars")).toHaveValue("");

  // Pay a bill: the supplier's one open bill is ticked and its amount filled in; more than that is refused
  await crumb.click();
  await page.getByRole("link", { name: "Pay a bill" }).click();
  const supplier = page.getByRole("combobox", { name: "Supplier" });
  await supplier.selectOption({ label: "Example Bus Company" });
  await expect(page.getByRole("checkbox", { name: /August transport/ })).toBeChecked();
  await expect(page.getByLabel("Amount (AED)")).toHaveValue("3,150.00");
  await page.getByLabel("Paid from").selectOption({ label: "Example Bank" });
  await page.getByLabel("Amount (AED)").fill("3,150.01");
  await expect(page.getByText("Not more than 3,150.00.")).toBeVisible();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "That is more than is open now." })).toBeVisible();
  await expect(supplier).toHaveValue(/.+/); // a refusal keeps what was chosen
  await page.getByLabel("Amount (AED)").fill("3,000");
  await expect(journal).toHaveText(["Bills payable: Example Bus Company3,000.00", "Example Bank3,000.00"]);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Bill payment: saved.")).toBeVisible();

  await crumb.click();
  await page.getByRole("link", { name: "Repay a person" }).click();
  await expect(page.getByText("None", { exact: true })).toBeVisible();

  // Income under Others wants its note; the VAT goes to VAT payable
  await crumb.click();
  await page.getByRole("link", { name: "Receive income", exact: true }).click();
  await page.getByLabel("Category").selectOption({ label: "Others" });
  await page.getByLabel("Amount (AED)").fill("1,200");
  await page.getByLabel("VAT 5%").check();
  await page.getByLabel("Received into").selectOption({ label: "Example Bank" });
  await expect(page.getByLabel("Note")).toHaveAttribute("required", "");
  await page.getByLabel("Note").fill("Hall hire for a community event");
  await expect(journal).toHaveText(["Example Bank1,260.00", "Others1,200.00", "VAT payable60.00"]);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Income received: saved.")).toBeVisible();

  // no adjustment entry for them
  await expect(page.getByRole("link", { name: "Adjustment entry" })).toHaveCount(0);
});

test("a form left half filled keeps what was typed, and its date only where it was changed", async ({ page }) => {
  const before = (days: number) => new Date(Date.parse(TODAY) - days * 86_400_000).toISOString().slice(0, 10);
  await signIn(page, "admin.lc@raiz.test");
  await page.goto("/accounts/add");
  const form = page.getByRole("link", { name: "Record an expense" });
  const leave = async () => {
    await page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("link", { name: "Add" }).click();
    await expect(form).toBeVisible();
  };
  // yesterday: the server says another day is today
  await page.route("**/accounts/add**", async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, body: (await response.text()).replaceAll(TODAY, before(1)) });
  });
  await form.click();
  await expect(page.getByLabel("Payment date")).toHaveValue(before(1));
  await page.getByLabel("Particulars").fill("Left half filled");
  await leave();
  await page.unrouteAll({ behavior: "wait" });
  // the next day
  await form.click();
  await expect(page.getByLabel("Particulars")).toHaveValue("Left half filled");
  await expect(page.getByLabel("Payment date")).toHaveValue(TODAY);
  await expect(page.getByLabel("Bill date")).toHaveValue(TODAY);
  await page.getByLabel("Payment date").fill(before(2));
  await leave();
  await form.click();
  await expect(page.getByLabel("Payment date")).toHaveValue(before(2));
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByLabel("Payment date")).toHaveValue(TODAY);
  await leave();
  await form.click();
  await expect(page.getByLabel("Particulars")).toHaveValue("");
});

test("an entry opens to both its sides, and is reversed once with a reason", async ({ page }) => {
  await signIn(page, "admin.lc@raiz.test");
  await page.goto("/accounts/add?form=expense");
  await page.getByLabel("Category").selectOption({ label: "Refreshments" });
  await page.getByLabel("Particulars").fill("Drinking water for e2e");
  await page.getByLabel("Paid from").selectOption({ label: "Example Bank" });
  await page.getByLabel("Amount (AED)").fill("84");
  // left before the save answers: once it is saved, the form does not come back filled in
  let answer = () => {};
  const held = new Promise<void>((go) => (answer = go));
  await page.route("**/accounts/add**", async (route) => {
    if (route.request().method() === "POST") await held;
    await route.continue();
  });
  await page.getByRole("button", { name: "Save" }).click();
  const left = page.waitForResponse((r) => r.request().method() === "GET" && r.url().includes("/accounts/add"));
  await page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("link", { name: "Add" }).click();
  await (await left).finished();
  answer();
  await expect(page.getByText("Expense: saved.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Add", level: 1 })).toBeVisible();
  await page.unrouteAll({ behavior: "wait" });
  await page.getByRole("link", { name: "Record an expense" }).click();
  await expect(page.getByLabel("Particulars")).toHaveValue("");

  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Entries" }).click();
  const entry = page.getByTestId("entries").getByRole("row", { name: /Drinking water for e2e/ });
  await expect(entry).toHaveCount(1);
  await expect(entry).toContainText("84.00");
  await entry.getByRole("link", { name: "Expense", exact: true }).click();
  await expect(page.getByTestId("journal").locator("tbody tr")).toHaveText(["Refreshments84.00", "Example Bank84.00"]);
  await expect(page.getByTestId("entry-open")).toContainText("saved by");

  await entry.getByRole("link", { name: "Reverse" }).click();
  const dialog = page.getByRole("dialog", { name: "Reverse this entry?" });
  await expect(dialog.getByTestId("reverse-facts")).toContainText("84.00");
  await dialog.getByRole("link", { name: "Cancel" }).click();
  await expect(dialog).toHaveCount(0);
  await entry.getByRole("link", { name: "Reverse" }).click();
  await dialog.getByLabel("Reason").fill("Entered twice");
  await dialog.getByRole("button", { name: "Reverse" }).click();
  await expect(page.getByText("Reversed: the opposite entry is dated today.")).toBeVisible();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(entry).toHaveCount(2); // the entry, marked, and its opposite
  await expect(entry.filter({ hasText: "Reversal" })).toContainText("reverses Expense");
  await expect(entry.getByRole("link", { name: "Reverse" })).toHaveCount(0);

  // a filter narrows the list, and the export follows it
  await page.getByLabel("Category").selectOption({ label: "Refreshments" });
  await expect(page).toHaveURL(/category=/);
  await expect(entry).toHaveCount(2);
  await page.getByTestId("export").click();
  const download = page.waitForEvent("download");
  await page.getByTestId("export-csv").click();
  expect((await download).suggestedFilename()).toBe("entries.csv");
});

test("the super admin saves an adjustment entry once both sides are equal", async ({ page }) => {
  await signIn(page, "admin@raiz.test");
  await page.goto(`/accounts/add?institution=${RLC}&form=adjustment`);
  await page.getByLabel("Row 1, account").selectOption({ label: "Furniture - Assets" });
  await page.getByLabel("Row 1, debit").fill("860.00");
  await page.getByLabel("Row 2, account").selectOption({ label: "Office Items" });
  await page.getByLabel("Row 2, credit").fill("800.00");
  await page.getByLabel("Note").fill("The office items were a table");
  await expect(page.getByText("Debit and credit must be equal.")).toBeVisible();
  await page.getByLabel("Row 2, credit").fill("860.00");
  await expect(page.getByText("Debit and credit must be equal.")).toHaveCount(0);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Adjustment entry: saved.")).toBeVisible();
});

/** The officer takes 100 from this file's pupil: the receipt's number. */
async function take100(page: Page, mode: "Cash" | "POS" | "Other") {
  await page.goto(`/fee-collection/${paidBy}/collect`);
  await page.getByLabel("Amount (AED)").fill("100");
  await page.getByRole("group", { name: "Payment method" }).getByText(mode, { exact: true }).click();
  if (mode !== "Cash") await page.getByLabel("Reference").fill("REF-1");
  if (mode === "Other") await page.getByLabel("Note").fill("Example voucher");
  await savePayment(page);
  const no = (await page.getByTestId("receipt-no").textContent())!.trim();
  await page.getByRole("button", { name: "Close", exact: true }).click();
  return no;
}

test("a card payment waits until it is settled; a settlement that matches nothing waits in Unmatched", async ({
  page,
  browser,
}) => {
  test.setTimeout(120_000);
  const name = await submitForm(browser, "Accounts", "RLC");
  await signIn(page, "officer.lc@raiz.test");
  await confirmFromList(page, name);
  await page.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByTestId("review-status")).toHaveText("Approved");
  [{ trn }] = await sql<{ trn: string | null }[]>`select trn from institution where id = ${RLC}`;
  [{ id: paidBy }] = await sql<{ id: string }[]>`select e.id from enrolment e
    join application a on a.id = e.application_id where a.student_name = ${name}`;
  await sql`update institution set trn = '100000000000003' where id = ${RLC}`; // fictional
  await take100(page, "POS");
  const second = await take100(page, "POS");
  await signOut(page);

  await signIn(page, "admin.lc@raiz.test");
  await openPortal(page, "Accounts");
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Pending settlement" }).click();
  await expect(page.getByTestId("totals")).toContainText("POSAED 200.002 payments");
  const waiting = page.getByTestId("waiting");
  await expect(waiting.getByRole("row", { name: new RegExp(second) })).toContainText(name);
  // the oldest day is ticked already; more than what is left ticked comes to is refused
  const all = page.getByRole("checkbox", { name: "All" });
  const one = waiting.getByRole("checkbox", { name: `Select ${second}` });
  await expect(all).toBeChecked();
  await one.uncheck();
  await expect(all).not.toBeChecked();
  await all.check();
  await expect(one).toBeChecked();
  await one.uncheck();
  await expect(waiting).toContainText("Total, 1 selected");
  await page.getByLabel("Bank account").selectOption({ label: "Example Bank" });
  await page.getByLabel("Amount received (AED)").fill("100.01");
  await expect(page.getByText("Not more than 100.00.")).toBeVisible();
  await page.getByLabel("Amount received (AED)").fill("98.50");
  await expect(page.getByTestId("settlement").locator("dt, dd")).toHaveText([
    "Payments",
    "100.00",
    "Amount received",
    "98.50",
    "POS charges",
    "1.50",
  ]);
  await page.getByRole("button", { name: "Settle", exact: true }).click();
  await expect(page.getByText("Settled.")).toBeVisible();
  await expect(page.getByTestId("totals")).toContainText("POSAED 100.001 payment");

  // the next one of the same kind, with nothing reloaded: what is left is ticked
  await expect(one).toBeChecked();
  await page.getByLabel("Bank account").selectOption({ label: "Example Bank" });
  await page.getByLabel("Amount received (AED)").fill("98.50");
  await page.getByRole("button", { name: "Settle", exact: true }).click();
  await expect(page.getByText("No pending payments")).toBeVisible();

  // Entries keeps what a settlement covered
  await page.goto(`/accounts/entries?institution=${RLC}`);
  await page.getByTestId("entries").getByRole("link", { name: "Settlement", exact: true }).first().click();
  const covered = page.getByTestId("covered").getByRole("row", { name: new RegExp(second) });
  await expect(covered).toContainText(name);
  await expect(covered).toContainText("100.00");

  // the old address leads to the new one, with what it asked for
  await page.goto(`/accounts/on-its-way?institution=${RLC}`);
  await expect(page).toHaveURL(`/accounts/pending?institution=${RLC}`);

  // nothing to tick: the money waits under its note, and is resolved from there
  await page.locator("label", { hasText: /^Nomod$/ }).click();
  await page.getByLabel("Bank account").selectOption({ label: "Example Bank" });
  await page.getByLabel("Amount received (AED)").fill("315");
  await page.getByLabel("Note").fill("Asked Nomod support");
  await page.getByRole("button", { name: "Settle", exact: true }).click();
  const check = page.getByTestId("to-check").getByRole("row", { name: /Nomod settlement/ });
  await expect(check).toContainText("Asked Nomod support");
  await expect(check).toContainText("315.00");
  await check.getByRole("link", { name: "Resolve Nomod settlement" }).click();
  const dialog = page.getByRole("dialog", { name: "Resolve" });
  await dialog.getByLabel("Note").fill("They answer on Monday");
  await dialog.getByRole("button", { name: "Save note" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(check).toContainText("They answer on Monday");
  // found out: the form it is resolved with takes the money from there, not from the bank a second time
  await check.getByRole("link", { name: "Resolve Nomod settlement" }).click();
  await dialog.getByRole("link", { name: "Receive income" }).click();
  await expect(page.getByLabel("Received into").locator("option:checked")).toHaveText(
    "Unmatched: Nomod settlement (315.00 left)",
  );
  await page.getByLabel("Category").selectOption({ label: "Example category" });
  await page.getByLabel("Amount (AED)").fill("315");
  await expect(page.getByTestId("journal").locator("tbody tr").first()).toHaveText("Unmatched315.00");
  await signOut(page);
});

test("cash is reserved on an open day, and released", async ({ page }) => {
  await signIn(page, "admin.lc@raiz.test");
  await page.goto("/accounts");
  const balance = page.getByTestId("balance").filter({ has: page.getByRole("heading", { name: "Cash", exact: true }) });
  const reserve = async (amount: string, note: string) => {
    await balance.getByRole("link", { name: "Update Reserved cash" }).click();
    const dialog = page.getByRole("dialog", { name: "Reserved cash" });
    await dialog.getByLabel("Amount (AED)").fill(amount);
    await dialog.getByLabel("Note").fill(note);
    await dialog.getByRole("button", { name: "Save" }).click();
    return dialog;
  };
  const closing = page.getByTestId("sheet").getByRole("row", { name: /^Closing balance/ });
  const before = await closing.innerText();
  const dialog = await reserve("999,999", "School trip");
  await expect(dialog.getByRole("alert")).toContainText("The balance is ");
  await dialog.getByLabel("Amount (AED)").fill("250");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(balance).toContainText(/Reserved cash\s*Update\s*250\.00/);
  expect(await closing.innerText()).toBe(before); // no total moves
  await expect(await reserve("0", "Trip paid")).toHaveCount(0);
  await expect(balance).toContainText(/Reserved cash\s*Update\s*0\.00/);
  await signOut(page);
});

test("a day is counted, ticked and flagged; with a cash difference the super admin closes it", async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page, "officer.lc@raiz.test");
  const no = await take100(page, "Cash");
  await signOut(page);

  await signIn(page, "admin.lc@raiz.test");
  await openPortal(page, "Accounts");
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Day close" }).click();
  await expect(page.getByTestId("day-state")).toHaveText("Open");
  const box = page.getByTestId("box");
  await expect(box.getByRole("row")).toHaveText([
    "Opening balance0.00",
    "Cash received: 1 fee payment100.00",
    "Opening balances2,000.00",
    "Expected cash2,100.00",
  ]);
  await expect(page.getByTestId("collectors").getByRole("row", { name: /Cash/ })).toContainText("100.00");
  // nothing counted: the browser points at it and the day stays open
  const close = page.getByRole("button", { name: /^Close / });
  await close.click();
  await page.getByLabel("Counted cash in Cash in hand (AED)").fill("2,050.00");
  await expect(page.getByTestId("difference")).toHaveText("Short 50.00");
  await page.getByLabel("Reason").fill("Wrong change given");
  await expect(close).toHaveCount(0); // not theirs to close: the count is sent

  const receipt = page.getByTestId("day-documents").getByRole("row", { name: new RegExp(no) });
  await receipt.getByRole("link", { name: `Flag ${no}` }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Reason").fill("Cash is 50 short");
  await dialog.getByRole("button", { name: "Flag" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(receipt).toContainText("Cash is 50 short");
  await expect(page.getByLabel("Counted cash in Cash in hand (AED)")).toHaveValue("2,050.00"); // the count is kept
  for (const line of await page.getByTestId("day-documents").getByRole("checkbox").all()) await line.check();
  await page.getByRole("button", { name: "Send to super admin" }).click();
  await expect(page.getByText("Sent to super admin.")).toBeVisible();
  await expect(page.getByTestId("day-state")).toHaveText("Open");
  await expect(page.getByTestId("day-sent")).toContainText("Sent to super admin by Demo Institution Admin");
  await signOut(page);

  // the super admin is led to the day by the bell, and finds it as it was counted
  await signIn(page, "admin@raiz.test");
  await openPortal(page, "Accounts");
  await page.getByTestId("bell").click();
  await page.getByRole("button", { name: /Cash difference to close: .*, Cash in hand short 50\.00/ }).click();
  await expect(page.getByLabel("Counted cash in Cash in hand (AED)")).toHaveValue("2,050.00");
  await expect(page.getByLabel("Reason")).toHaveValue("Wrong change given");
  for (const line of await page.getByTestId("day-documents").getByRole("checkbox").all())
    await expect(line).toBeChecked();
  await close.click();
  await expect(page.getByText(/ is closed\.$/)).toBeVisible();
  await expect(page.getByTestId("day-state")).toHaveText("Closed");
  await expect(page.getByTestId("day-sent")).toHaveCount(0);
  await expect(box).toContainText("Wrong change given");
  await expect(page.getByRole("checkbox")).toHaveCount(0);
  // no more money today, cash or bank
  await page.goto(`/accounts/add?form=expense&institution=${RLC}`);
  await page.getByLabel("Category").selectOption({ label: "Refreshments" });
  await page.getByLabel("Particulars").fill("Tape");
  await page.getByLabel("Paid from").selectOption({ label: "Cash in hand" });
  await page.getByLabel("Amount (AED)").fill("10");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("alert").filter({ hasText: / is closed$/ })).toBeVisible();
  await signOut(page);

  // the collector sees the flag, and settles it with a note
  await signIn(page, "officer.lc@raiz.test");
  await page.goto("/fee-collection/payments");
  await expect(page.getByTestId("flags")).toContainText("Cash is 50 short");
  await page.getByRole("link", { name: `Settle the flag on ${no}` }).click();
  await dialog.getByLabel("Resolution").fill("Wrong change, agreed");
  await dialog.getByRole("button", { name: "Settle" }).click();
  await expect(page.getByText("Flag settled.")).toBeVisible();
  await expect(page.getByTestId("flags")).toHaveCount(0);

  // money taken another way after the close: where it is, is still said on Pending settlement
  const late = await take100(page, "Other");
  await signOut(page);
  await signIn(page, "admin.lc@raiz.test");
  await page.goto("/accounts/pending");
  await page.getByRole("link", { name: `Resolve ${late}` }).click();
  await dialog.getByRole("link", { name: "Choose account" }).click();
  await dialog.getByLabel("Account").selectOption({ label: "Cash in hand" });
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("link", { name: `Resolve ${late}` })).toHaveCount(0);
});

test("Owed leads to a supplier's book, and a money account to its own", async ({ page }) => {
  await signIn(page, "admin.lc@raiz.test");
  await openPortal(page, "Accounts");
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Receivables & payables" }).click();
  const by = page.getByTestId("owed-by-the-school");
  await expect(by.getByRole("row", { name: /Example Bus Company/ })).toContainText("150.00"); // 3,150 less 3,000 paid
  await expect(by.getByRole("row", { name: /Example Bus Company/ })).toContainText("from go-live");
  await by.getByRole("link", { name: "Example Bus Company" }).click();
  await expect(page.getByRole("heading", { name: "Ledger of Example Bus Company", level: 1 })).toBeVisible();
  const book = page.getByTestId("book");
  await expect(book.getByRole("row")).toHaveCount(4); // the heading, brought forward, the opening bill, the payment
  await expect(book.getByRole("row").last()).toContainText("150.00");

  // its name changes behind the switch
  await unlock(page, "Name");
  await page.getByLabel("Name", { exact: true }).fill("Example Bus Company LLC");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("heading", { name: "Ledger of Example Bus Company LLC", level: 1 })).toBeVisible();

  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Cash & bank" }).click();
  const accounts = page.getByTestId("money-accounts");
  await expect(accounts.getByRole("row", { name: /Example Bank/ })).toContainText("150,000.00");
  await accounts.getByRole("link", { name: "Example Bank" }).click();
  await expect(page.getByRole("heading", { name: "Ledger of Example Bank", level: 1 })).toBeVisible();
  await expect(book).toContainText("Drinking water for e2e");
  const download = page.waitForEvent("download");
  await page.getByTestId("export").click();
  await page.getByTestId("export-xlsx").click();
  expect((await download).suggestedFilename()).toBe("book.xlsx");
});

test("the bank's lines are ticked against its statement, and the month says what it waits for", async ({ page }) => {
  await signIn(page, "admin.lc@raiz.test");
  await openPortal(page, "Accounts");
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Month close" }).click();
  await expect(page.getByRole("heading", { name: "Month close", level: 1 })).toBeVisible();
  const ticked = page.getByTestId("ticked");
  await expect(ticked).toContainText("150,000.00"); // the opening balance of the one bank account

  await page.getByRole("link", { name: "Add bank charge or interest" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Amount (AED)").fill("25");
  await dialog.getByRole("button", { name: "Add and tick" }).click();
  await expect(ticked).toContainText("149,975.00");
  const charge = page.getByRole("checkbox", { name: /^Bank charge of .* is matched$/ });
  await expect(charge).toBeChecked();
  const saved = page.waitForResponse((r) => r.request().method() === "POST");
  await charge.click();
  await expect(ticked).toContainText("150,000.00"); // shown at once, saved a moment later
  await (await saved).finished();
  await page.reload();
  await expect(charge).not.toBeChecked(); // kept as it was made

  await page.getByLabel("Statement balance (AED)").fill("150,000.00");
  await expect(page.getByTestId("difference")).toContainText("0.00, matched");
  await expect(page.getByTestId("month-checks")).toContainText("Banks reconciled");
  await expect(page.getByTestId("month-checks").getByRole("link", { name: /^Close / })).toHaveCount(0);
  const [year, month] = TODAY.split("-").map(Number);
  const next = new Date(Date.UTC(year!, month!, 1)).toISOString().slice(0, 10); // the month has to be over
  await expect(page.getByTestId("month-checks").getByText("Available from").locator("time")).toHaveAttribute("datetime", next); // prettier-ignore
});

/** How far the page goes on under what it shows: 0 or so, or the purple menu ends before the page does. */
const emptyFoot = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollHeight - document.querySelector("main")!.getBoundingClientRect().bottom - window.scrollY); // prettier-ignore

test("the dashboard shows each day, month, quarter, term and year on one sheet", async ({ page }) => {
  test.setTimeout(90_000);
  await signIn(page, "admin.lc@raiz.test");
  await openPortal(page, "Accounts");
  await expect(page.getByRole("heading", { name: "Accounts dashboard", level: 1 })).toBeVisible();
  const sheet = page.getByTestId("sheet");
  const amount = (row: string, n: number) => sheet.getByRole("row", { name: new RegExp(`^${row}`) }).getByRole("cell").nth(n); // prettier-ignore
  await expect(sheet.getByRole("heading", { name: "Daily sheet" })).toBeVisible();
  await expect(sheet.getByRole("columnheader")).toHaveText(["", "Cash", "Bank", "Pending settlement", "Total"]);
  await expect(amount("Closing balance", 4)).toHaveText(/\d\.\d\d$/);

  // the day's list: the filter leaves one amount column, and its total is that row of the sheet
  const list = page.getByTestId("transactions");
  const all = await list.getByRole("row").count();
  for (const show of ["Income", "Expenses", "Other transactions", "Transfers"]) {
    await page.locator("label", { hasText: new RegExp(`^${show}$`) }).click();
    if (show === "Other transactions") {
      await expect(amount(show, 4)).toHaveText("0.00"); // none on this day
      await expect(list).toHaveCount(0);
      continue;
    }
    await expect(list.getByRole("columnheader")).toHaveText(["Type", "Reference", "Particulars", "Mode", show]);
    expect(await list.getByRole("row").count()).toBeLessThan(all);
    if (show === "Transfers") continue; // the sheet's Transfers come to 0: the list says how much was moved
    const of = (await amount(show, 4).innerText()).replace(/^[+−]/, "");
    await expect(
      list
        .getByRole("row", { name: /^Total/ })
        .getByRole("cell")
        .last(),
    ).toHaveText(of);
  }
  await expect(page).toHaveURL(/show=transfers/);
  // the print at the top is the whole sheet whatever is chosen, the one beside the filter the list as it is shown
  const paper = page.frameLocator("#print-frame").getByRole("main");
  await sheet.getByRole("button", { name: "Print" }).click();
  await expect(paper.getByRole("heading", { level: 1 })).toContainText("Daily sheet, ");
  await expect(paper.getByRole("row", { name: /^Opening balance/ })).toBeAttached(); // the frame itself is invisible
  await expect(paper.getByRole("row", { name: /^Fee payment/ }).first()).toBeAttached();
  await page.getByRole("button", { name: "Print Transfers" }).click();
  await expect(paper.getByRole("heading", { level: 1 })).toContainText("Transfers, ");
  await expect(paper.getByRole("columnheader")).toHaveText(["Type", "Reference", "Particulars", "Mode", "Transfers"]);
  await expect(paper.getByText(/Opening balance|Fee payment/)).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("radio", { name: "Transfers" })).toBeChecked();

  // what the day's balances are made of comes to the sheet's closing row
  const balances = page.getByTestId("balances");
  for (const [n, name] of ["Cash", "Bank", "Pending settlement"].entries())
    await expect(balances.getByTestId("balance").nth(n)).toContainText(`${name}${await amount("Closing balance", n + 1).innerText()}`); // prettier-ignore
  await expect(page.getByTestId("fees-due").getByRole("row", { name: /^Due/ })).toBeVisible();
  // today is closed already, so it is no task; what reached the bank without a payment is
  await expect(page.getByTestId("tasks").getByRole("row")).toHaveCount(2);
  await expect(page.getByTestId("tasks").getByRole("row", { name: /^Unmatched/ }).getByRole("link")).toHaveText("Resolve"); // prettier-ignore
  await expect(page.getByText(/Needs action|Money today|On its way|Left today|Without VAT/)).toHaveCount(0);
  expect(await emptyFoot(page)).toBeLessThan(8);

  // Accounts started today: there is no day to either side. The longer times
  await expect(sheet.getByRole("link", { name: /^(Previous|Next)$/ })).toHaveCount(0);
  for (const [by, title, summary] of [
    ["Month", "Monthly sheet", "Daily summary"],
    ["Quarter", "Quarterly sheet", "Monthly summary"],
    ["Term", "Term sheet", "Monthly summary"],
    ["Year", "Yearly sheet", "Monthly summary"],
  ]) {
    await sheet.getByRole("link", { name: by, exact: true }).click();
    await expect(sheet.getByRole("heading", { name: title })).toBeVisible();
    await expect(page.getByTestId("transactions")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: summary })).toBeVisible();
    // net profit is the income less the expenses of the sheet above it
    const fils = async (row: string) => Number((await amount(row, 4).innerText()).replace("−", "-").replace(/[+,]/g, "")); // prettier-ignore
    const net = await page.getByTestId("net").locator("span").last().innerText();
    expect(Number(net.replace("−", "-").replace(/,/g, ""))).toBeCloseTo((await fils("Income")) + (await fils("Expenses")), 2); // prettier-ignore
  }
  await page.getByTestId("summary").getByRole("link").last().click(); // a month of the year opens its own sheet
  await expect(sheet.getByRole("heading", { name: "Monthly sheet" })).toBeVisible();
  await page.getByTestId("summary").getByRole("link").last().click();
  await expect(sheet.getByRole("heading", { name: "Daily sheet" })).toBeVisible();
  await signOut(page);

  // all institutions together keep their tasks; the sheet is one institution's
  await signIn(page, "admin@raiz.test");
  await page.goto("/accounts?institution=all");
  await expect(page.getByTestId("tasks")).toContainText("Raiz Learning Centre");
  await expect(page.getByTestId("sheet")).toHaveCount(0);
  await page.getByLabel("Institution").selectOption({ label: "Raiz Learning Centre" });
  await expect(page.getByTestId("sheet")).toBeVisible();
});

test("the reports read the same books, and all institutions together is the super admin's", async ({ page }) => {
  await signIn(page, "admin.lc@raiz.test");
  await openPortal(page, "Accounts");
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Reports" }).click();
  await expect(page.getByRole("heading", { name: "Reports", level: 1 })).toBeVisible();
  const report = page.getByTestId("report");
  // it opens by payment date, each side under its heading with its total, then what is left
  await expect(page.getByText("By payment date")).toBeVisible();
  for (const name of ["Income", "Total income", "Expenses", "Total expenses"])
    await expect(report.getByRole("row", { name: new RegExp(`^${name}`) })).toBeVisible();
  await expect(report.getByRole("row", { name: /^Net (profit|loss)/ })).toBeVisible();
  await expect(report.getByRole("row", { name: /^VAT on/ })).toHaveCount(2);
  await page.getByLabel("Basis").selectOption("Invoice date");
  await expect(page.getByText("By invoice date")).toBeVisible();
  await page.getByRole("combobox", { name: "VAT", exact: true }).selectOption("Excluded");
  await expect(report.getByRole("row", { name: /^VAT on/ })).toHaveCount(0);
  await page.getByLabel("VAT on the expense").selectOption("With VAT");
  await expect(report.getByRole("row", { name: /^Total expenses/ })).toBeVisible();
  await expect(report.getByRole("row", { name: /^Net/ })).toHaveCount(0);
  await page.getByRole("link", { name: "Trial balance" }).click();
  await expect(page.getByRole("heading", { name: "Trial balance" })).toBeVisible();
  const [debit, credit] = await report.getByRole("row", { name: /^Total/ }).getByRole("cell").allInnerTexts().then((t) => t.slice(1)); // prettier-ignore
  expect(debit).toMatch(/^\d/);
  expect(credit).toBe(debit);
  const download = page.waitForEvent("download");
  await page.getByTestId("export").click();
  await page.getByTestId("export-xlsx").click();
  expect((await download).suggestedFilename()).toBe("trial-balance.xlsx");
  await page.getByRole("link", { name: "VAT summary" }).click();
  await expect(report.getByRole("table")).toHaveCount(1);
  await expect(report.getByRole("row", { name: /^Settled/ })).toBeVisible();
  await page.getByRole("link", { name: "Day close history" }).click();
  await expect(report.getByRole("row").nth(1)).toContainText("Cash in hand: Short 50.00");
  await expect(page.getByText("All institutions")).toHaveCount(0);
  await signOut(page);

  await signIn(page, "admin@raiz.test");
  await page.goto("/accounts/reports?report=balance-sheet");
  await page.getByLabel("Institution").selectOption({ label: "All institutions" });
  await expect(page).toHaveURL(/institution=all/);
  await expect(page.getByRole("heading", { name: "Balance sheet" })).toBeVisible();
  const whole = async (name: string) =>
    (
      await report
        .getByRole("row", { name: new RegExp(`^${name}`) })
        .getByRole("cell")
        .allInnerTexts()
    ).slice(1);
  expect(await whole("Total assets")).toEqual(await whole("Total liabilities and equity"));
  await expect(report.getByRole("row", { name: /^Total (cash and bank|liabilities|equity)/ })).toHaveCount(4);
});

test("VAT is paid for a closed month, and the gap to the books settles itself", async ({ page }) => {
  await signIn(page, "admin.lc@raiz.test");
  await page.goto("/accounts");
  await expect(page.getByTestId("vat")).toContainText("Net VAT payable");
  await page.getByRole("link", { name: "Pay VAT" }).click();
  await expect(page.getByText("No closed months to settle")).toBeVisible();

  // the books began last month, with 1,900.00 of VAT owed and 400.00 to reclaim, and that month is closed
  const before = new Date(`${TODAY.slice(0, 7)}-01T00:00:00Z`);
  before.setUTCMonth(before.getUTCMonth() - 1);
  const month = before.toISOString().slice(0, 10);
  await sql.begin(async (tx) => {
    await tx`set local session_replication_role = replica`;
    const [{ started_by: by }] = await tx`update books set go_live = ${month} where institution_id = ${RLC} returning started_by`; // prettier-ignore
    await tx`update book_entry set entry_date = ${month} where institution_id = ${RLC} and kind = 'opening'`;
    await tx`insert into month_close (institution_id, month, closed_by) values (${RLC}, ${month}, ${by})`;
    // today was closed above, and a closed day takes no payment from the bank either
    for (const t of ["day_close_box", "day_close_collector", "day_close"])
      await tx`delete from ${tx(t)} where institution_id = ${RLC}`;
  });
  await page.reload();
  await page.getByRole("group", { name: "Months" }).getByRole("checkbox").first().check();
  await expect(page.getByText("Net VAT payable").locator("..")).toContainText("1,500.00");
  await page.getByLabel("Amount paid").fill("1,510.00");
  await page.getByLabel("Paid from").selectOption({ label: "Example Bank" });
  await expect(page.getByTestId("journal").locator("tbody tr")).toHaveText([
    "VAT payable1,900.00",
    "VAT difference10.00",
    "VAT receivable400.00",
    "Example Bank1,510.00",
  ]);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("VAT paid: saved.")).toBeVisible();
  await page.goto("/accounts/entries");
  await expect(page.getByRole("row", { name: /VAT paid/ }).first()).toContainText("1,510.00");
  await page.goto("/accounts/reports?report=vat-summary");
  await expect(page.getByTestId("report").getByRole("row", { name: /^Settled/ })).toContainText("VAT paid");
});

test("an officer has no Accounts", async ({ page }) => {
  await signIn(page, "officer.lc@raiz.test");
  await expect(page.getByTestId("portal-tile")).toHaveText([/^Admission/, /^Fee collection/, /^My page/]); // no Accounts tile
  for (const path of [
    "/accounts",
    "/accounts/setup",
    "/accounts/add",
    "/accounts/entries",
    "/accounts/day-close",
    "/accounts/pending",
    "/accounts/on-its-way",
    "/accounts/owed",
    "/accounts/money",
    "/accounts/money/book",
    "/accounts/month-close",
    "/accounts/reports",
  ])
    expect((await page.goto(path))?.status()).toBe(404);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 375, height: 812 } });
  test("Setup fits the width", async ({ page }) => {
    await signIn(page, "admin.lc@raiz.test");
    await page.goto("/accounts/setup");
    await expect(page.getByTestId("opening")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });
  test("Entries fits the width", async ({ page }) => {
    await signIn(page, "admin.lc@raiz.test");
    await page.goto("/accounts/entries");
    await expect(page.getByTestId("entries")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });
  test("Day close fits the width", async ({ page }) => {
    await signIn(page, "admin.lc@raiz.test");
    await page.goto(`/accounts/day-close?day=${TODAY}`);
    await expect(page.getByTestId("day-documents")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });
  test("Pending settlement fits the width", async ({ page }) => {
    await signIn(page, "admin.lc@raiz.test");
    await page.goto("/accounts/pending");
    await expect(page.getByTestId("totals")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });
  test("the day's transactions are filtered by a select", async ({ page }) => {
    await signIn(page, "admin.lc@raiz.test");
    await page.goto("/accounts");
    await expect(page.getByRole("radio", { name: "Expenses" })).toBeHidden();
    await page.getByRole("combobox", { name: "Show" }).selectOption("Expenses");
    await expect(page.getByTestId("transactions")).not.toContainText("Fee payment");
    await expect(page.getByTestId("transactions")).toContainText("Total");
  });
  for (const path of ["", "?by=month", "?by=year", "owed", "money", "money/book", "month-close", "reports"])
    test(`${path || "the dashboard"} fits the width`, async ({ page }) => {
      await signIn(page, "admin.lc@raiz.test");
      await page.goto(`/accounts/${path}`);
      await expect(page.getByRole("table").first()).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(
        0,
      );
    });
  test("Add is two steps, and Back keeps what was typed", async ({ page }) => {
    const wide = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    await signIn(page, "admin.lc@raiz.test");
    await page.goto("/accounts/add");
    expect(await wide()).toBeLessThanOrEqual(0);
    await page.getByRole("link", { name: "Transfer between accounts" }).click();
    await expect(page.getByRole("heading", { name: "Transfer between accounts", level: 1 })).toBeVisible();
    await page.getByLabel("Amount (AED)").fill("123");
    await page.getByText("Note", { exact: true }).click();
    await page.getByLabel("Note").fill("Cash to the bank");
    expect(await wide()).toBeLessThanOrEqual(0);
    await page.goBack();
    await page.getByRole("link", { name: "Transfer between accounts" }).click();
    await expect(page.getByLabel("Amount (AED)")).toHaveValue("123");
    await expect(page.getByLabel("Note")).toHaveValue("Cash to the bank");
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByLabel("Amount (AED)")).toHaveValue("");
  });

  test("every form link opens its form", async ({ page }) => {
    await signIn(page, "admin.lc@raiz.test");
    await page.goto("/accounts/add");
    const links = await page
      .locator('main a[href*="form="]')
      .evaluateAll((all) => all.map((a) => [a.getAttribute("href")!, a.textContent!.trim()]));
    expect(links).toHaveLength(18);
    for (const [href, label] of links) {
      await page.goto(href);
      await expect(page.getByRole("heading", { name: label, level: 1 })).toBeVisible();
    }
  });
});
