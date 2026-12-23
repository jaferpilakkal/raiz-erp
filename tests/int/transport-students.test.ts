import "./setup";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { authUserFor } from "./users";
import { db } from "@/lib/db/client";
import { area, enrolment, guardian, student } from "@/lib/db/schema";
import { studentTransport } from "@/lib/db/transport/student";
import { transportStudents } from "@/lib/db/transport/students";
import { withActor } from "@/lib/db/with-actor";
import { placeStudent } from "@/lib/workflows/transport/places";
import { cleanBooks, pupil, SUPER, testBooks, type TestBooks } from "./books";
import { code, OFFICER } from "./forms";
import { addBus, addRoute, cleanRiders, rider, withdrawn } from "./riders";
import { familyOf } from "./family";

// Stage 3 tasks 3.2 and 3.4: who is on Students (R2), and a child's transport (R3). The clock stands at 10 May 2027.
const TODAY = "2027-05-10";
let a: TestBooks;
let b: TestBooks;
let areaA: string;
let areaB: string;

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${TODAY}T08:00:00Z`) });
  [a, b] = [await testBooks("TSA", null), await testBooks("TSB", null)];
  const areaOf = async (at: string) => (await db().select({ id: area.id }).from(area).where(eq(area.institutionId, at)))[0]!.id; // prettier-ignore
  [areaA, areaB] = [await areaOf(a.id), await areaOf(b.id)];
});
afterAll(async () => {
  vi.useRealTimers();
  await cleanRiders([a?.id, b?.id].filter((id) => id !== undefined));
  if (a && b) await cleanBooks([a.id, b.id]);
});

const set = (id: string, values: Partial<typeof enrolment.$inferInsert>) =>
  withActor(SUPER, "test", (tx) => tx.update(enrolment).set(values).where(eq(enrolment.id, id)));
const place = async (enrolmentId: string, routeId: string) =>
  expect(code(await placeStudent(authUserFor(OFFICER, "transport_coordinator", a.id), { enrolmentId, routeId }))).toBe("ok"); // prettier-ignore

describe("R2: who is on Students", () => {
  it("is every child who uses transport, assigned or not, of this institution alone", async () => {
    const busId = await addBus([a.id]);
    const routeId = await addRoute(a.id, busId, [areaA], { name: "Baniyas" });
    const placed = await rider(a.id, areaA, { name: "Amal Example" });
    const waiting = await rider(a.id, areaA, { name: "Badr Example" }); // approved, without a division
    const unbilled = await rider(a.id, areaA, { name: "Celine Example", billed: false });
    const gone = await rider(a.id, areaA, { name: "Dana Example" });
    const stopped = await rider(a.id, areaA, { name: "Eman Example" });
    const stopping = await rider(a.id, areaA, { name: "Farah Example" });
    await pupil(a.id, "Gita Example"); // does not use transport
    await rider(b.id, areaB, { name: "Huda Example" });
    await set(gone, withdrawn);
    await set(stopped, { transportUntil: "2027-04-30" });
    await set(stopping, { transportUntil: TODAY });
    await place(placed, routeId);

    const list = await transportStudents(a.id);
    expect(list.map((c) => c.id)).toEqual([placed, waiting, unbilled, stopping]);
    expect(list.map((c) => c.place?.routeName ?? null)).toEqual(["Baniyas", null, null, null]);
    expect(list.map((c) => c.unbilled)).toEqual([null, null, "No transport fee: Baniyas had no price", null]);
    expect(list[1]).toMatchObject({ divisionId: null, areaName: "Baniyas", pickupPoint: "Example gate" });
    expect((await transportStudents(b.id)).map((c) => c.name)).toEqual(["Huda Example"]);
  });

  it("shows the place a child takes up later", async () => {
    const busId = await addBus([a.id]);
    const routeId = await addRoute(a.id, busId, [areaA], { name: "From September" });
    const id = await rider(a.id, areaA, { ticks: 0b1111 << 5 });
    await place(id, routeId);
    const found = (await transportStudents(a.id)).find((c) => c.id === id)!;
    expect(found.place).toMatchObject({ routeName: "From September", firstDay: "2027-09-01" });
  });
});

describe("R3: a child's transport", () => {
  it("has the place with its number, the parent to call and what happened", async () => {
    const busId = await addBus([a.id], { number: "Bus 8" });
    const routeId = await addRoute(a.id, busId, [areaA], { name: "Corniche" });
    const first = await rider(a.id, areaA);
    const id = await rider(a.id, areaA);
    await place(first, routeId);
    await place(id, routeId);
    const [{ studentId }] = await db().select({ studentId: enrolment.studentId }).from(enrolment).where(eq(enrolment.id, id)); // prettier-ignore
    const familyId = await familyOf(studentId);
    await db()
      .insert(guardian)
      .values([
        { familyId, relation: "mother", fullName: "Mother Example", mobile: "+971500000002" },
        { familyId, relation: "father", fullName: "Father Example", mobile: "+971500000001", whatsapp: "+971500000003" }, // prettier-ignore
      ]);

    const found = (await studentTransport(id))!;
    expect(found.uses).toBe(true);
    expect(found.place).toMatchObject({ routeName: "Corniche", busNumber: "Bus 8", areaName: "Baniyas", number: 2, of: 2 }); // prettier-ignore
    expect(found.parent).toEqual({ name: "Father Example", mobile: "+971500000001", whatsapp: "+971500000003" });
    expect(found.activity).toMatchObject([{ summary: "Placed on the Corniche route", reason: null }]);
    expect(found.activity[0]!.by).toBeTruthy();
    expect(await studentTransport(crypto.randomUUID())).toBeNull();
  });

  it("gives the number that can be called: the mother's when the father has none, else the form's own", async () => {
    const id = await rider(a.id, areaA);
    const [{ studentId }] = await db().select({ studentId: enrolment.studentId }).from(enrolment).where(eq(enrolment.id, id)); // prettier-ignore
    await db().update(student).set({ mobile: "+971500000009" }).where(eq(student.id, studentId));
    expect(await studentTransport(id)).toMatchObject({
      uses: true,
      place: null,
      parent: { name: null, mobile: "+971500000009" },
      activity: [],
    });
    await db()
      .insert(guardian)
      .values({ familyId: await familyOf(studentId), relation: "father", fullName: "Father Example" });
    expect((await studentTransport(id))!.parent).toMatchObject({ name: "Father Example", mobile: "+971500000009" });
    await db().insert(guardian).values({ familyId: await familyOf(studentId), relation: "mother", fullName: "Mother Example", mobile: "+971500000002" }); // prettier-ignore
    expect((await studentTransport(id))!.parent).toMatchObject({ name: "Mother Example", mobile: "+971500000002" });
  });
});
