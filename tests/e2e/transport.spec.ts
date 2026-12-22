import { expect, test } from "@playwright/test";
import postgres from "postgres";
import { RUN, signIn, unlock } from "./helpers";

// Stage 3 task 1.6 (R5, R7): the coordinator adds a bus and its route, opens the route's record and removes it.
const BUS = `Bus ${RUN}`;
const PLATE = `E2E ${RUN}`;
const ROUTE = `Baniyas ${RUN}`;
const DRIVER = `Salim Example ${RUN}`;
const SUPERVISOR = `Nadia Example ${RUN}`;

test.afterAll(async () => {
  const sql = postgres(process.env.DATABASE_URL!);
  await sql.begin(async (tx) => {
    await tx`set local session_replication_role = replica`; // never deleted
    const bus = tx`select id from bus where plate = ${PLATE}`;
    const routes = tx`select id from bus_route where bus_id in (${bus})`;
    await tx`delete from bus_route_area where route_id in (${routes})`;
    await tx`delete from bus_route where bus_id in (${bus})`;
    await tx`delete from bus_crew_turn where bus_id in (${bus})`;
    await tx`delete from bus_crew where full_name in (${DRIVER}, ${SUPERVISOR})`;
    await tx`delete from bus_institution where bus_id in (${bus})`;
    await tx`delete from bus where plate = ${PLATE}`;
  });
  await sql.end();
});

test("a transport coordinator adds a bus and a route on it, then removes the route", async ({ page }) => {
  await signIn(page, "transport.lc@raiz.test");
  await expect(page).toHaveURL(/\/transport\/buses$/); // one portal: straight into it
  await page.getByRole("link", { name: "Add bus" }).click();
  const bus = page.getByRole("dialog");
  await bus.getByLabel("Number", { exact: true }).fill(BUS);
  await bus.getByLabel("Plate", { exact: true }).fill(PLATE);
  await bus.getByLabel("Seats", { exact: true }).fill("30");
  await bus.getByLabel("Driver", { exact: true }).fill(DRIVER);
  await bus.locator('input[name="driverMobile"]').fill("50 000 0207");
  await bus.getByLabel("Supervisor", { exact: true }).fill(SUPERVISOR);
  await bus.locator('input[name="supervisorMobile"]').fill("50 000 0208");
  await bus.getByRole("button", { name: "Save bus" }).click();
  await expect(bus).toHaveCount(0);
  await expect(page.getByRole("row").filter({ hasText: PLATE })).toContainText(BUS);

  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Routes" }).click();
  await expect(page.getByRole("heading", { name: /^Routes/, level: 1 })).toBeVisible();
  await page.getByRole("link", { name: "Add route" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name", { exact: true }).fill(ROUTE);
  await dialog.locator('select[name="busId"]').selectOption({ label: `${BUS}, ${PLATE}` });
  await dialog.getByLabel("Baniyas", { exact: true }).check();
  await expect(dialog.locator('select[name="trip"]')).toHaveValue("1");
  await dialog.getByRole("button", { name: "Save route" }).click();
  await expect(dialog).toHaveCount(0);

  const row = page.getByTestId("routes").getByRole("row").filter({ hasText: ROUTE });
  await expect(row).toContainText(BUS);
  await expect(row).toContainText("Baniyas");
  await row.getByRole("link", { name: ROUTE }).click();
  const record = page.getByTestId("route-record");
  await expect(record).toContainText("First");

  await unlock(page, ROUTE);
  await record.locator('select[name="trip"]').selectOption("2");
  await record.getByRole("button", { name: "Save" }).click();
  await expect(record.getByRole("switch")).toHaveAttribute("aria-checked", "false");
  await expect(record).toContainText("Second");

  await record.getByRole("button", { name: "Remove route" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Remove" }).click();
  await expect(record).toHaveCount(0);
  await expect(page.getByTestId("routes").getByText(ROUTE)).toHaveCount(0);
});
