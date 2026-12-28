import { expect, test } from "@playwright/test";
import postgres from "postgres";
import { printFit } from "@/lib/transport/print-fit";
import { confirmFromList, RUN, signIn, signOut, submitForm, unlock } from "./helpers";

// Stage 3 task 1.6 (R5, R7): the coordinator adds a bus and its route, opens the route's record and removes it.
const BUS = `Bus ${RUN}`;
const PLATE = `E2E ${RUN}`;
const ROUTE = `Baniyas ${RUN}`;
const DRIVER = `Salim Example ${RUN}`;
const SUPERVISOR = `Nadia Example ${RUN}`;
// the second test's own bus and two routes, made here: adding them is the first test's subject
const RIDE_BUS = `Ride ${RUN}`;
const RIDE_PLATE = `E2R ${RUN}`;
const FIRST = `Ride first ${RUN}`;
const SECOND = `Ride second ${RUN}`;
// the list test's own bus and routes
const LIST_PLATE = `E2L ${RUN}`;
// and the requests test's
const ASK_PLATE = `E2Q ${RUN}`;
// and the live map's
const LIVE_BUS = `Live ${RUN}`;
const LIVE_PLATE = `E2M ${RUN}`;
/** A grey map square, one pixel stretched. */
const SQUARE = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGO4fv36fwAH2wOTcn0y6gAAAABJRU5ErkJggg==", "base64"); // prettier-ignore
// and next year's (Y8)
const NEXT = `Next ${RUN}`;
const NEXT_PLATE = `E2N ${RUN}`;
let nextYearId: string | undefined;
const RLC = "22222222-2222-4222-8222-222222222222"; // the seed's Raiz Learning Centre
const COORDINATOR = "88888888-8888-4888-8888-888888888888";

test.afterAll(async () => {
  const sql = postgres(process.env.DATABASE_URL!);
  await sql.begin(async (tx) => {
    await tx`set local session_replication_role = replica`; // never deleted
    // the seed has no 2028-2029: everything of it is this spec's, and goes before the riders are tidied
    if (nextYearId) {
      const places = tx`select id from enrolment where academic_year_id = ${nextYearId}`;
      const plans = tx`select id from fee_plan where academic_year_id = ${nextYearId}`;
      await tx`delete from transport_note where enrolment_id in (${places})`;
      await tx`delete from bus_place where academic_year_id = ${nextYearId}`;
      await tx`delete from fee_plan_line where fee_plan_id in (${plans})`;
      await tx`delete from enrolment where academic_year_id = ${nextYearId}`;
      await tx`delete from fee_plan where academic_year_id = ${nextYearId}`;
      await tx`delete from academic_year where id = ${nextYearId}`;
    }
    const bus = tx`select id from bus where plate in (${PLATE}, ${RIDE_PLATE}, ${LIST_PLATE}, ${ASK_PLATE}, ${LIVE_PLATE}, ${NEXT_PLATE})`;
    const riders = tx`select e.id from enrolment e join student s on s.id = e.student_id
      where s.full_name like ${`E2E ${RUN} Ride %`}`;
    await tx`delete from transport_note where enrolment_id in (${riders})`;
    await tx`delete from transport_request where enrolment_id in (${riders})`;
    await tx`delete from bus_place where enrolment_id in (${riders})`;
    // the changes' own notes and the letter versions they made
    await tx`delete from fee_change_note where enrolment_id in (${riders})`;
    const later = tx`select id from document where enrolment_id in (${riders}) and version > 1`;
    await tx`delete from document_print where document_id in (${later})`;
    await tx`delete from email_send where document_id in (${later})`;
    await tx`delete from document where enrolment_id in (${riders}) and version > 1`;
    // the approved child stays, as other specs' do, but off the transport lists
    await tx`update enrolment set transport_opt_in = false, transport_until = null, pin_lat = null, pin_lng = null,
      pin_placed_at = null, pin_verified_at = null, pin_verified_by = null where id in (${riders})`;
    const routes = tx`select id from bus_route where bus_id in (${bus})`;
    await tx`delete from bus_route_area where route_id in (${routes})`;
    await tx`delete from bus_route where bus_id in (${bus})`;
    await tx`delete from bus_crew_turn where bus_id in (${bus})`;
    await tx`delete from bus_crew where full_name in (${DRIVER}, ${SUPERVISOR})`;
    await tx`delete from bus_position where bus_id in (${bus})`;
    await tx`delete from bus_institution where bus_id in (${bus})`;
    await tx`update institution set map_lat = null, map_lng = null where id = ${RLC}`;
    await tx`delete from bus where plate in (${PLATE}, ${RIDE_PLATE}, ${LIST_PLATE}, ${ASK_PLATE}, ${LIVE_PLATE}, ${NEXT_PLATE})`;
  });
  await sql.end();
});

test("a transport coordinator adds a bus and a route on it, then removes the route", async ({ page }) => {
  await signIn(page, "transport.lc@raiz.test");
  await expect(page).toHaveURL(/\/transport$/); // one portal: straight into it
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Buses" }).click();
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

// Tasks 3.3 and 3.4 (R2, R3): a child with transport is placed, moved to another route behind the switch, taken off.
test("a coordinator places a student, moves them and takes them off the bus", async ({ page, browser }) => {
  test.setTimeout(90_000);
  const sql = postgres(process.env.DATABASE_URL!);
  await sql.begin(async (tx) => {
    const [{ id: bus }] = await tx`insert into bus (number, plate, seats, added_by)
      values (${RIDE_BUS}, ${RIDE_PLATE}, 30, ${COORDINATOR})
      returning id`;
    await tx`insert into bus_institution (bus_id, institution_id) values (${bus}, ${RLC})`;
    for (const [name, trip] of [
      [FIRST, 1],
      [SECOND, 2],
    ] as const) {
      const [{ id: route }] = await tx`insert into bus_route (institution_id, bus_id, name, trip, added_by)
        values (${RLC}, ${bus}, ${name}, ${trip}, ${COORDINATOR}) returning id`;
      await tx`insert into bus_route_area (route_id, institution_id, area_id)
        select ${route}, ${RLC}, id from area where institution_id = ${RLC} and name = 'Baniyas'`;
    }
  });
  await sql.end();

  const name = await submitForm(browser, "Ride", "A", false, true);
  await signIn(page, "officer.lc@raiz.test");
  await confirmFromList(page, name);
  await page.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByTestId("review-status")).toHaveText("Approved");
  await signOut(page);
  await signIn(page, "transport.lc@raiz.test");
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Students" }).click();
  const list = page.getByTestId("transport-students");
  const row = list.getByRole("row").filter({ hasText: name });
  await expect(row).toContainText("Approved, no division yet");
  await page.getByRole("link", { name: "Not assigned" }).click();
  await expect(page).toHaveURL(/tab=unassigned/); // the row is on All too, whose window closes back to All
  await row.getByRole("link", { name: `Place ${name}` }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Route").selectOption({ label: `${FIRST}, ${RIDE_BUS}, 0 of 30 seats` });
  await dialog.getByRole("button", { name: "Place" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(row).toHaveCount(0); // no longer "Not assigned"
  await page.getByRole("link", { name: "All", exact: true }).click();
  await expect(page).not.toHaveURL(/tab=/);
  await expect(row).toContainText(`${FIRST}, ${RIDE_BUS}`);

  // tasks 8.4 and 8.5 (R1): the dashboard's figures are the Students page's own, and the bus has one seat taken
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Dashboard" }).click();
  const figures = page.getByTestId("transport-figures");
  const unassigned = figures.getByRole("link", { name: /^Not assigned:/ });
  const n = Number(await unassigned.textContent());
  await expect(page.getByTestId("seats").getByRole("row").filter({ hasText: RIDE_BUS })).toContainText(/1\s*30\s*Has room/); // prettier-ignore
  await unassigned.click();
  await expect(page).toHaveURL(/tab=unassigned/);
  await expect(page.getByTestId("transport-students").locator("tbody tr")).toHaveCount(n);
  await page.getByRole("link", { name: "All", exact: true }).click();

  await row.getByRole("link", { name }).click();
  const transport = page.getByTestId("transport");
  await expect(transport).toContainText(`${FIRST}, ${RIDE_BUS}`);
  await expect(transport.getByRole("link", { name: "WhatsApp" })).toHaveAttribute("href", "https://wa.me/971500000000");
  await expect(page.getByTestId("transport-months")).toContainText("a month");
  await unlock(page, "Transport");
  await transport.getByLabel("Route").selectOption({ label: `${SECOND}, ${RIDE_BUS}, second trip, 0 of 30 seats` });
  await transport.getByRole("button", { name: "Save" }).click();
  await expect(transport.getByRole("switch")).toHaveAttribute("aria-checked", "false");
  await expect(transport).toContainText(`${SECOND}, ${RIDE_BUS}, second trip`);

  await unlock(page, "Transport");
  await transport.getByLabel("Route").selectOption("off");
  await transport.getByRole("button", { name: "Save" }).click();
  await expect(transport).toContainText("Not assigned");
  const activity = page.getByTestId("transport-activity");
  await expect(activity).toContainText(`Placed on the ${FIRST} route`);
  await expect(activity).toContainText(`Taken off the ${SECOND} route`);
});

// Tasks 4.3 to 4.5 (R3, R4): each change shows what it does to the fees before it is saved.
test("a coordinator adds a student, changes the area, skips a month and stops transport", async ({ page, browser }) => {
  test.setTimeout(90_000);
  const name = await submitForm(browser, "Ride", "B");
  await signIn(page, "officer.lc@raiz.test");
  await confirmFromList(page, name);
  await page.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByTestId("review-status")).toHaveText("Approved");
  await signOut(page);
  await signIn(page, "transport.lc@raiz.test");
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Students" }).click();

  await page.getByRole("link", { name: "Add student" }).click();
  await page.getByRole("searchbox", { name: "Student" }).fill(name);
  await page.getByRole("button", { name: "Find" }).click();
  await page.getByTestId("found").getByRole("link", { name }).click();
  const fee = page.getByTestId("fee-effect");
  await page.getByLabel("Area").selectOption({ label: "Baniyas, AED 330 a month" });
  await page.getByLabel("Pick-up and drop point").fill("Villa 8, behind the clinic");
  await expect(fee).toContainText("Transport fees: +AED 3,300");
  await expect(fee).toContainText("April to March, 10 months at AED 330.");
  await page.getByLabel("Reason").fill("Her mother asked by phone");
  await page.getByRole("button", { name: "Add to transport" }).click();

  const transport = page.getByTestId("transport");
  const months = page.getByTestId("transport-months");
  const dialog = page.getByRole("dialog");
  await expect(transport).toContainText("Villa 8, behind the clinic");
  await expect(months).toContainText("AED 330 a month.");

  await page.getByRole("link", { name: "Change area" }).click();
  await dialog.getByLabel("New area").selectOption({ label: "Shamkha, AED 480 a month" });
  await dialog.getByLabel("Pick-up and drop point").fill("Villa 40, near the mosque");
  await dialog.getByLabel("From").selectOption({ label: "October 2027" });
  await expect(fee).toContainText("Transport fees: +AED 900");
  await expect(fee).toContainText("October to March, 6 months, AED 150 more each.");
  await dialog.getByLabel("Reason").fill("The family moved");
  await dialog.getByRole("button", { name: "Save change" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(months).toContainText("Shamkha, Oct–Mar: AED 480 a month.");
  await expect(transport).toContainText("Shamkha");

  await unlock(page, "Months");
  await months.getByRole("checkbox", { name: "Jan" }).uncheck();
  await expect(fee).toContainText("Transport fees: −AED 480");
  await expect(fee).toContainText("January is not billed.");
  await months.getByLabel("Reason").fill("Travelling in January");
  await months.getByRole("button", { name: "Save" }).click();
  await expect(months.getByRole("switch")).toHaveAttribute("aria-checked", "false");
  await expect(months).toContainText("Shamkha, Oct–Dec, Feb–Mar: AED 480 a month.");

  await page.getByRole("link", { name: "Stop transport" }).click();
  await dialog.getByLabel("Last month").selectOption({ label: "November 2027" });
  await expect(fee).toContainText("Transport fees: −AED 1,440");
  await dialog.getByLabel("Reason").fill("The father drives from December");
  await dialog.getByRole("button", { name: "Stop transport" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(months).toContainText("Shamkha, Oct–Nov: AED 480 a month.");
  const activity = page.getByTestId("transport-activity");
  await expect(activity).toContainText("Added to transport from April 2027");
  await expect(activity).toContainText("Area changed from Baniyas to Shamkha from October 2027");
  await expect(activity).toContainText("Skips January 2028");
  await expect(activity).toContainText("Transport stopped after November 2027");
});

// Tasks 5.1 and 5.2 (R6, R9): the pick-up order is changed behind the switch; a bus with two trips prints two pages.
// Task 7.2 (R3, R6, R9): a parent's pin is marked until the coordinator verifies it on the map. No parent can place one
// yet (stage 4), so it is put in here; the map's squares are answered here too, nothing leaves the machine.
test("a coordinator changes the pick-up order and prints the bus list", async ({ page, browser }) => {
  test.setTimeout(120_000);
  const sql = postgres(process.env.DATABASE_URL!);
  const names = [
    await submitForm(browser, "Ride", "C", false, true),
    await submitForm(browser, "Ride", "D", false, true),
  ];
  await signIn(page, "officer.lc@raiz.test");
  for (const name of names) {
    await confirmFromList(page, name);
    await page.getByRole("button", { name: "Approve" }).click();
    await expect(page.getByTestId("review-status")).toHaveText("Approved");
  }
  await signOut(page);

  const busId = await sql.begin(async (tx) => {
    const [{ id: bus }] = await tx`insert into bus (number, plate, seats, added_by)
      values (${`List ${RUN}`}, ${LIST_PLATE}, 30, ${COORDINATOR}) returning id`;
    await tx`insert into bus_institution (bus_id, institution_id) values (${bus}, ${RLC})`;
    const routes: string[] = [];
    for (const trip of [1, 2]) {
      const [{ id }] = await tx`insert into bus_route (institution_id, bus_id, name, trip, added_by)
        values (${RLC}, ${bus}, ${`List ${trip} ${RUN}`}, ${trip}, ${COORDINATOR}) returning id`;
      routes.push(id);
    }
    // as the app leaves them: a place has the point and the pin of its child
    for (const [i, name] of names.entries()) {
      await tx`update enrolment set pickup_point = ${`Villa ${i + 8}`}
        where student_id in (select id from student where full_name = ${name})`;
      if (i === 1)
        await tx`update enrolment set pin_lat = 24.301234, pin_lng = 54.637891, pin_placed_at = now()
          where student_id in (select id from student where full_name = ${name})`;
      await tx`insert into bus_place (enrolment_id, institution_id, academic_year_id, route_id, area_id, position,
          pickup_point, pin_lat, pin_lng, first_day, added_by)
        select e.id, e.institution_id, e.academic_year_id, ${routes[0]!}, e.area_id, ${i + 1}, e.pickup_point,
          e.pin_lat, e.pin_lng, y.start_date, ${COORDINATOR}
        from enrolment e join student s on s.id = e.student_id join academic_year y on y.id = e.academic_year_id
        where s.full_name = ${name}`;
    }
    return bus as string;
  });
  await sql.end();

  await signIn(page, "transport.lc@raiz.test");
  await page.goto(`/transport/buses/${busId}`);
  await expect(page.getByRole("button", { name: "Print list" })).toBeVisible();
  const first = page.getByTestId("trip-1");
  const rows = first.locator("tbody tr");
  await expect(rows).toContainText([names[0]!, names[1]!]);
  await expect(rows.filter({ hasText: names[1]! })).toContainText("Pin not verified");
  await expect(rows.filter({ hasText: names[0]! })).not.toContainText("Pin not verified");
  await expect(first.getByRole("link", { name: `WhatsApp Fictional Father` }).first()).toHaveAttribute(
    "href",
    "https://wa.me/971500000000",
  );
  await expect(page.getByTestId("trip-2")).toContainText("No students ride this trip.");
  await unlock(page, `Students on the List 1 ${RUN} route, first trip`);
  await first.getByLabel(`Order of ${names[1]}`).fill("1");
  await first.getByLabel(`Order of ${names[0]}`).fill("2");
  await first.getByRole("button", { name: "Save" }).click();
  await expect(first.getByRole("switch")).toHaveAttribute("aria-checked", "false");
  await expect(rows).toContainText([names[1]!, names[0]!]);

  await page.goto(`/print/bus-list/${busId}`);
  const pages = page.getByTestId("trip-page");
  await expect(pages).toHaveCount(2);
  await expect(pages.first()).toContainText("2 students");
  await expect(pages.first().locator("tbody tr")).toContainText([names[1]!, names[0]!]);
  await expect(pages.first().locator("tbody tr").first()).toContainText("Pin not verified");
  const pdf = (await page.pdf({ preferCSSPageSize: true })).toString("latin1");
  expect(pdf.match(/\/Type \/Page\b/g)).toHaveLength(2);

  // a full bus still prints one page for each trip: 50 rows, every other one long in each column that wraps
  const long = ["Abdulrahman Example Mathew, Raiz Learning Centre", "Building 14, East 1, behind the clinic", "Mohammed Example Al Mathew"]; // prettier-ignore
  // and every pin still to be verified
  const marked = long[1]!.length + "Pin not verified".length + 2;
  const fit = printFit(Array.from({ length: 50 }, (_, i) => (i % 2 ? Math.max(long[0]!.length, marked) : names[0]!.length))); // prettier-ignore
  await pages.first().evaluate(
    (section, { fit, long }) => {
      const body = section.querySelector("tbody")!;
      const row = body.rows[0]!;
      body.replaceChildren(
        ...Array.from({ length: 50 }, (_, i) => {
          const copy = row.cloneNode(true) as HTMLTableRowElement;
          // the first words of each cell, so the pin's mark stays after the point
          if (i % 2) [1, 3, 4].forEach((cell, n) => (copy.cells[cell]!.firstChild!.textContent = long[n]!));
          return copy;
        }),
      );
      section.style.setProperty("--fit", String(fit));
    },
    { fit, long },
  );
  const full = await page.pdf({ preferCSSPageSize: true, path: process.env.BUS_LIST_PDF });
  expect(full.toString("latin1").match(/\/Type \/Page\b/g)).toHaveLength(2);

  const outside: { url: string; referer: string | undefined }[] = [];
  const answered: string[] = [];
  page.on("request", (r) => {
    if (new URL(r.url()).hostname !== "localhost") outside.push({ url: r.url(), referer: r.headers().referer });
  });
  await page.route("https://tile.openstreetmap.org/**", (route) => {
    answered.push(route.request().url());
    return route.fulfill({ contentType: "image/png", body: SQUARE });
  });
  await page.goto(`/transport/buses/${busId}`);
  await page.getByTestId("trip-1").getByRole("link", { name: names[1]! }).click();
  const transport = page.getByTestId("transport");
  await expect(transport).toContainText("Placed by the parent, not verified");
  expect(outside).toEqual([]); // no map until the window opens
  await transport.getByRole("link", { name: "Verify" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("region", { name: "Map with the pick-up pin" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Pick-up pin" })).toBeVisible();
  await expect.poll(() => dialog.locator("img.leaflet-marker-icon").evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0); // prettier-ignore
  await expect(dialog).toContainText("Pin at 24.301234, 54.637891");
  await expect(dialog.locator("img.leaflet-tile-loaded").first()).toBeVisible();
  expect(answered.length).toBeGreaterThan(0);
  // only map squares are asked for, each answered here, with the site's address and not the page's
  expect(outside.map((r) => r.url).sort()).toEqual([...answered].sort());
  for (const r of outside) {
    expect(r.url).toMatch(/^https:\/\/tile\.openstreetmap\.org\/\d+\/\d+\/\d+\.png$/);
    expect(r.referer).toBe(`${new URL(page.url()).origin}/`);
  }
  await dialog.getByRole("button", { name: "Verify" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(transport).toContainText("Verified by ");
  await expect(transport.getByRole("link", { name: "Verify" })).toHaveCount(0);
  await expect(page.getByTestId("transport-activity")).toContainText("Pick-up pin verified");
  await page.goto(`/transport/buses/${busId}`);
  await expect(page.getByTestId("trip-1")).not.toContainText("Pin not verified");
});

// Task 6.2 (R8): a parent's request is accepted, with its route and its fee; another is declined with a reason. No parent
// can send one yet (stage 4), so the two are put in here.
test("a coordinator accepts one transport request and declines another", async ({ page, browser }) => {
  test.setTimeout(120_000);
  const starts = await submitForm(browser, "Ride", "E");
  const stops = await submitForm(browser, "Ride", "F", false, true);
  await signIn(page, "officer.lc@raiz.test");
  for (const name of [starts, stops]) {
    await confirmFromList(page, name);
    await page.getByRole("button", { name: "Approve" }).click();
    await expect(page.getByTestId("review-status")).toHaveText("Approved");
  }
  await signOut(page);

  const sql = postgres(process.env.DATABASE_URL!);
  // every month the year bills, from April: April to June and September to March
  const months = 4071;
  const enrolment = (name: string) => sql`select e.id, e.institution_id, e.academic_year_id from enrolment e
    join student s on s.id = e.student_id where s.full_name = ${name}`;
  await sql.begin(async (tx) => {
    const [{ id: bus }] = await tx`insert into bus (number, plate, seats, added_by)
      values (${`Ask ${RUN}`}, ${ASK_PLATE}, 22, ${COORDINATOR}) returning id`;
    await tx`insert into bus_institution (bus_id, institution_id) values (${bus}, ${RLC})`;
    const [{ id: route }] = await tx`insert into bus_route (institution_id, bus_id, name, added_by)
      values (${RLC}, ${bus}, ${`Ask ${RUN}`}, ${COORDINATOR}) returning id`;
    await tx`insert into bus_route_area (route_id, institution_id, area_id)
      select ${route}, ${RLC}, id from area where institution_id = ${RLC} and name = 'Baniyas'`;
    await tx`insert into transport_request (enrolment_id, institution_id, academic_year_id, kind, area_id, pickup_point,
        months, asked_by)
      select e.*, 'start', a.id, 'Villa 8, behind the clinic', ${months}, ${COORDINATOR}
      from (${enrolment(starts)}) e join area a on a.institution_id = e.institution_id and a.name = 'Baniyas'`;
  });

  await signIn(page, "transport.lc@raiz.test");
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Requests" }).click();
  const list = page.getByTestId("transport-requests");
  const row = list.getByRole("row").filter({ hasText: starts });
  await expect(row).toContainText("Baniyas, Villa 8, behind the clinic, from April");
  await row.getByRole("link", { name: `Accept the request of ${starts}` }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Baniyas, AED 330 a month");
  await dialog.getByLabel("Route").selectOption({ label: `Ask ${RUN}, Ask ${RUN}, 0 of 22 seats` });
  await expect(dialog.getByTestId("fee-effect")).toContainText("Transport fees: +AED 3,300");
  await dialog.getByRole("button", { name: "Accept" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(row).toHaveCount(0);

  // the second is sent while the list stands open: it shows once the coordinator comes back to the window
  await sql`insert into transport_request (enrolment_id, institution_id, academic_year_id, kind, months, note, asked_by)
    select e.*, 'stop', ${months}, 'We drive from April', ${COORDINATOR} from (${enrolment(stops)}) e`;
  await sql.end();
  const back = async () => {
    await page.waitForTimeout(2100); // two returns closer than two seconds are one
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  };
  const other = list.getByRole("row").filter({ hasText: stops });
  await expect(other).toHaveCount(0);
  // without a connection the page stays as it is, and no error page takes its place
  await page.context().setOffline(true);
  await back();
  await expect(page.getByRole("heading", { name: "Requests", level: 1 })).toBeVisible();
  await page.context().setOffline(false);
  await back();
  await expect(other).toContainText("From April");
  await other.getByRole("link", { name: `Decline the request of ${stops}` }).click();
  await dialog.getByLabel("Reason for the parent").fill("Please call me first.");
  // while a window with a form is open, coming back asks for nothing and what is typed stays
  const asked: string[] = [];
  page.on("request", (r) => asked.push(r.url()));
  await back();
  await page.waitForTimeout(500);
  expect(asked).toEqual([]);
  await expect(dialog.getByLabel("Reason for the parent")).toHaveValue("Please call me first.");
  await dialog.getByRole("button", { name: "Decline" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(other).toHaveCount(0);

  await page.getByRole("link", { name: "Answered", exact: true }).click();
  await expect(row).toContainText("Accepted");
  await expect(other).toContainText("Declined");
  await expect(other).toContainText("Please call me first.");
});

// Tasks 8.1 to 8.3 (R6, R10) and Q38: the phone's code is made and shown once, what it then sends stands on the live map
// beside the school, and the map moves its buses without being made again.
test("a bus's phone is registered and the bus shows on the live map", async ({ page, browser }) => {
  test.setTimeout(150_000);
  const sql = postgres(process.env.DATABASE_URL!);
  const [{ id: busId }] = await sql`insert into bus (number, plate, seats, added_by)
    values (${LIVE_BUS}, ${LIVE_PLATE}, 30, ${COORDINATOR}) returning id`;
  await sql`insert into bus_institution (bus_id, institution_id) values (${busId}, ${RLC})`;
  await sql.end();
  const squares = async (p: typeof page) =>
    p.route("https://tile.openstreetmap.org/**", (route) => route.fulfill({ contentType: "image/png", body: SQUARE }));

  const office = await browser.newPage();
  await squares(office);
  await signIn(office, "admin@raiz.test");
  await office.goto(`/masters?id=${RLC}`);
  await unlock(office, "Raiz Learning Centre");
  const location = office.getByRole("region", { name: "Map with the school's location" });
  await location.click(); // a click places it
  await expect(office.getByLabel("Latitude")).not.toHaveValue("");
  await office.getByLabel("Latitude").fill("24.3");
  await office.getByLabel("Longitude").fill("54.63");
  await expect(location.getByRole("button", { name: "School" })).toBeVisible();
  await office.getByRole("button", { name: "Save", exact: true }).click();
  await expect(office.getByText("24.3, 54.63")).toBeVisible();
  await signOut(office);
  await office.close();

  await squares(page);
  await signIn(page, "transport.lc@raiz.test");
  await page.goto(`/transport/buses/${busId}`);
  const trips = page.locator("section", { has: page.getByRole("heading", { name: "Trip times" }) });
  await expect(trips).toContainText("No phone");
  await unlock(page, "Trip times");
  await trips.getByRole("button", { name: "New phone code" }).click();
  const shown = trips.getByRole("status");
  await expect(shown).toContainText("/api/bus-position");
  const code = (await shown.locator("dd").nth(1).innerText()).trim();
  expect(code).toMatch(/^[0-9a-f]{32}$/);
  expect(page.url()).not.toContain(code);
  await trips.getByRole("button", { name: "Cancel" }).click();
  await expect(trips).toContainText("No signal yet");
  await expect(trips).not.toContainText(code);
  await unlock(page, "Trip times");
  await expect(trips.getByRole("button", { name: "New phone code" })).toBeVisible(); // not the code again
  await expect(trips).not.toContainText(code);

  // as the phone does: a posted form, no session
  const phone = await browser.newContext();
  const at = Math.floor(Date.now() / 1000);
  const sends = (lat: string, later = 0) =>
    phone.request.post("/api/bus-position", {
      form: { id: code, lat, lon: "54.64", timestamp: String(at + later) },
      maxRedirects: 0,
    });
  expect((await sends("24.31")).status()).toBe(200);

  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Live map" }).click();
  const row = page.getByTestId("live-buses").getByRole("row").filter({ hasText: LIVE_BUS });
  await expect(row).toContainText("Sending");
  const map = page.getByRole("region", { name: "Map with the bus positions" });
  const marker = map.getByRole("button", { name: LIVE_BUS });
  await expect(marker).toBeVisible();
  await expect(map.getByRole("button", { name: "School" })).toBeVisible();
  await map.evaluate((el) => Object.assign(el, { kept: true }));
  await map.getByRole("button", { name: "Zoom out" }).click();
  await page.waitForTimeout(500); // the zoom's animation
  // where a mark stands on the map, whatever the page around it does
  const on = async (mark: typeof marker) => {
    const [own, of] = [(await mark.boundingBox())!, (await map.boundingBox())!];
    return { x: Math.round(own.x - of.x), y: Math.round(own.y - of.y) };
  };
  const school = map.getByRole("button", { name: "School" });
  const [bus, zoomed] = [await on(marker), await on(school)];
  expect((await sends("24.312", 1)).status()).toBe(200); // a little north, a second later
  await expect.poll(async () => (await on(marker)).y, { timeout: 45_000 }).toBeLessThan(bus.y);
  // the same map, at the same view: only the bus moved
  expect(await map.evaluate((el) => (el as unknown as { kept?: boolean }).kept)).toBe(true);
  expect(await on(school)).toEqual(zoomed);
  await phone.close();
});

// Task 6.2 (Y8): a child approved for next year, who had no bus this year, is placed; this year's list does not change.
test("a coordinator places a student on next year's bus", async ({ page, browser }) => {
  test.setTimeout(90_000);
  const name = await submitForm(browser, "Ride", "G");
  await signIn(page, "officer.lc@raiz.test");
  await confirmFromList(page, name);
  await page.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByTestId("review-status")).toHaveText("Approved");
  await signOut(page);

  const sql = postgres(process.env.DATABASE_URL!);
  await sql.begin(async (tx) => {
    const [year] = await tx`insert into academic_year (institution_id, label, start_date, end_date, term_months)
      values (${RLC}, '2028-2029', '2028-04-01', '2029-03-31', '{7,480,3584}') returning id`;
    nextYearId = year!.id;
    // as a re-registration's approval leaves it: a frozen plan that bills the bus in every month of the year (4071)
    const [plan] = await tx`insert into fee_plan (institution_id, academic_year_id, grade_id, admission_type,
        frozen_at, months_from, term_months)
      select e.institution_id, ${year!.id}, e.grade_id, 're_registration', now(), '2028-04-01', '{7,480,3584}'
      from enrolment e join student s on s.id = e.student_id where s.full_name = ${name} returning id`;
    await tx`insert into fee_plan_line (fee_plan_id, kind, area_id, label, charge_basis, amount, standard_amount,
        month_mask)
      select ${plan!.id}, 'transport', id, 'Transportation fee', 'monthly', 350, 350, 4071
      from area where institution_id = ${RLC} and name = 'Baniyas'`;
    await tx`insert into enrolment (student_id, institution_id, academic_year_id, grade_id, program_id, admission_type,
        admission_date, fee_plan_id, status, transport_opt_in, area_id, pickup_point)
      select e.student_id, e.institution_id, ${year!.id}, e.grade_id, e.program_id, 're_registration', '2028-04-01',
        ${plan!.id}, 'approved', true, a.id, 'Villa 8, behind the clinic'
      from enrolment e join student s on s.id = e.student_id
        join area a on a.institution_id = e.institution_id and a.name = 'Baniyas'
      where s.full_name = ${name}`;
    const [bus] = await tx`insert into bus (number, plate, seats, added_by)
      values (${NEXT}, ${NEXT_PLATE}, 30, ${COORDINATOR}) returning id`;
    await tx`insert into bus_institution (bus_id, institution_id) values (${bus!.id}, ${RLC})`;
    const [route] = await tx`insert into bus_route (institution_id, bus_id, name, added_by)
      values (${RLC}, ${bus!.id}, ${NEXT}, ${COORDINATOR}) returning id`;
    await tx`insert into bus_route_area (route_id, institution_id, area_id)
      select ${route!.id}, ${RLC}, id from area where institution_id = ${RLC} and name = 'Baniyas'`;
  });
  await sql.end();

  await signIn(page, "transport.lc@raiz.test");
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Students" }).click();
  const list = page.getByTestId("transport-students");
  const row = list.getByRole("row").filter({ hasText: name });
  await expect(page.getByLabel("School year")).toBeVisible();
  await expect(row).toHaveCount(0); // no bus this year
  await page.getByLabel("School year").selectOption({ label: "2028–2029" });
  await page.waitForURL(/year=2028-2029/);
  await expect(row).toContainText("Had no bus this year");
  await row.getByRole("link", { name: `Place ${name}` }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Route").selectOption({ label: `${NEXT}, ${NEXT}, 0 of 30 seats` });
  await dialog.getByRole("button", { name: "Place" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(row).toHaveCount(0);
  await page.getByRole("link", { name: /^Keeps the place/ }).click();
  await expect(row).toContainText(`${NEXT}, ${NEXT}`);

  await page.setViewportSize({ width: 375, height: 800 });
  await page.reload();
  await expect(row).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

  await page.getByLabel("School year").selectOption({ label: "2027–2028" });
  await page.waitForURL(/year=2027-2028/);
  await expect(page.getByRole("link", { name: "Add student" })).toBeVisible();
  await expect(row).toHaveCount(0);
});
