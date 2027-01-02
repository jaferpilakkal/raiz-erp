import "./setup";
import { randomUUID } from "node:crypto";
import { and, eq, gt, inArray, isNull, max, sql } from "drizzle-orm";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { seenOf, stamp } from "@/lib/books/seen";
import { today } from "@/lib/db/applications";
import { db } from "@/lib/db/client";
import { endingPapers } from "@/lib/db/hr/needs";
import { personInstitution, staffInstitution } from "@/lib/db/hr/scope";
import { filesIn, filesOf, hrLists, salariesOf, samePeople, sectionOf, staffList, staffRecord } from "@/lib/db/hr/staff"; // prettier-ignore
import {
  actingClassTeacher,
  changeLog,
  division,
  staffAccess,
  staffEmployment,
  staffLeave,
  staffMember,
  staffWarning,
  userProfile,
} from "@/lib/db/schema";
import { classesOn } from "@/lib/db/teachers/classes";
import { withActor } from "@/lib/db/with-actor";
import { daysAfter } from "@/lib/hr/days";
import {
  addStaffInput,
  addWarningInput,
  samePeopleInput,
  staffFilters,
  startEmploymentInput,
} from "@/lib/validators/hr";
import type { FilesOf } from "@/lib/hr/labels";
import { endLeavers, startEmployment } from "@/lib/workflows/hr/leaving";
import { saveHrLists } from "@/lib/workflows/hr/lists";
import { addStaff, saveSalary, saveStaffFiles, saveStaffSection } from "@/lib/workflows/hr/staff";
import { addWarning } from "@/lib/workflows/hr/warnings";
import { cleanBooks, SUPER, testBooks, yearAt, type TestBooks } from "./books";
import { code, OFFICER } from "./forms";
import {
  addFile,
  cleanStaff,
  dropLogins,
  employ,
  iban,
  insertStaff,
  listItem,
  personOf,
  teacherAt,
  testStaff,
} from "./staff";

// M18 task 2: Add staff, the profile's sections and the short lists (H2, H3, H4, H13). Storage is a map.
const store = vi.hoisted(() => new Map<string, Buffer>());
vi.mock("@/lib/auth/supabase", () => ({
  supabaseAdmin: () => ({
    storage: {
      from: (bucket: string) => ({
        upload: async (path: string, bytes: Buffer) => {
          store.set(`${bucket}/${path}`, Buffer.from(bytes));
          return { error: null };
        },
        download: async (path: string) => {
          const bytes = store.get(`${bucket}/${path}`);
          return bytes ? { data: new Blob([new Uint8Array(bytes)]), error: null } : { data: null, error: new Error() };
        },
        remove: async (paths: string[]) => {
          for (const p of paths) store.delete(`${bucket}/${p}`);
          return { error: null };
        },
      }),
    },
  }),
}));

let a: TestBooks;
let b: TestBooks;
let jpeg: Buffer;
beforeAll(async () => {
  [a, b] = [await testBooks("HSA", null), await testBooks("HSB", null)];
  jpeg = await sharp({ create: { width: 40, height: 40, channels: 3, background: "#456" } })
    .jpeg()
    .toBuffer();
});
const logins: string[] = [];
const BOSS = { id: SUPER, isActive: true, superAdmin: true, grants: [], institutionIds: [] };
afterAll(async () => {
  await db()
    .delete(staffAccess)
    .where(inArray(staffAccess.institutionId, [a.id, b.id]));
  await dropLogins(logins);
  await db().transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`); // neither is ever deleted
    await tx.delete(actingClassTeacher).where(inArray(actingClassTeacher.institutionId, [a.id, b.id]));
    await tx.delete(division).where(inArray(division.institutionId, [a.id, b.id]));
  });
  await cleanStaff([a.id, b.id]);
  await cleanBooks([a.id, b.id]);
});

const TODAY = "2027-10-25";
const staged = () => {
  const token = `${randomUUID()}.jpg`;
  store.set(`uploads/parts/${token}`, jpeg);
  return token;
};
const filesStored = () => [...store.keys()].filter((k) => k.startsWith("staff-files/"));
/** H4's form for an institution. */
const form = async (institutionId: string, over: object = {}) =>
  addStaffInput.parse({
    institutionId,
    fullName: "Khadija Example",
    dob: "1996-06-09",
    gender: "female",
    nationality: "Indian",
    mobile: "50 000 0002",
    anyway: "on", // these people share a name and a phone on purpose
    emergencyMobile: "50 000 0003",
    jobTitleId: await listItem(institutionId, "job_title", "Office assistant"),
    departmentId: await listItem(institutionId, "department", "Office"),
    joinedOn: "2027-10-18",
    basic: "2200",
    allowance: {
      [await listItem(institutionId, "allowance", "Housing")]: "900",
      [await listItem(institutionId, "allowance", "Transport")]: "400",
    },
    bank: "Example Bank",
    iban: iban(501),
    ...over,
  });
const added = async (over: object = {}, photo: Buffer | null = null) => {
  const r = await addStaff(OFFICER, await form(a.id, over), photo);
  if (!r.ok) throw new Error(r.error.message);
  return (await staffRecord(r.id!))!;
};

describe("Add a staff member", () => {
  it("keeps the record, the salary from the month of joining, the documents and the photo", async () => {
    const r = await added(
      { doc: { visa: `${staged()} ${staged()}` }, emiratesId: "784 1996 0000000 1", expiresOn: { visa: "2027-11-09" } },
      jpeg,
    );
    expect(r.member).toMatchObject({ fullName: "Khadija Example", joinedOn: "2027-10-18", userId: null });
    expect(r.member.photoPath).toMatch(new RegExp(`^staff/${r.member.staffId}/photo-`));
    expect(r.salaries).toMatchObject([{ month: "2027-10", basic: 2200, total: 3500 }]);
    expect(r.files).toMatchObject([
      { kind: "emirates_id", number: "784-1996-0000000-1", expiresOn: null, path: null },
      { kind: "visa", number: null, expiresOn: "2027-11-09" },
    ]);
    expect(filesStored()).toContain(`staff-files/${r.files[1].path}`);
    expect([...store.keys()].filter((k) => k.startsWith("uploads/"))).toEqual([]); // the parts are gone
  });
  it("refuses an email that is another person's, and keeps none of its files", async () => {
    await added({ email: "khadija@example.com" });
    const before = filesStored();
    const again = await addStaff(OFFICER, await form(a.id, { email: "KHADIJA@example.com", doc: { visa: staged() } }), null); // prettier-ignore
    expect(code(again)).toBe("staff_member_email");
    expect(filesStored()).toEqual(before);
  });
  it("refuses another institution's job title, and a photo that is none", async () => {
    const foreign = await form(b.id);
    expect(code(await addStaff(OFFICER, { ...foreign, institutionId: a.id }, null))).toMatch(/_fk$|wrong_list/);
    expect(code(await addStaff(OFFICER, await form(a.id), Buffer.from("not a photo")))).toBe("not_an_image");
  });
  it("a new allowance joins the list once, also when it was switched off", async () => {
    const first = await added({ newAllowance: "Phone", newAllowanceAmount: "100" });
    const phone = await listItem(a.id, "allowance", "Phone");
    expect(first.salaries[0].allowances[phone]).toBe(100);
    const second = await added({ newAllowance: "phone", newAllowanceAmount: "50" });
    expect(second.salaries[0].allowances[phone]).toBe(50);
    expect((await hrLists(a.id)).filter((l) => l.name.toLowerCase() === "phone")).toHaveLength(1);
  });
});

const NO_EARLIER = { earlierInstitution: null, earlierFrom: null, earlierTo: null };

describe("the profile's sections", () => {
  const section = async (id: string, s: "person" | "job" | "bank") => sectionOf((await staffRecord(id))!.member, s);
  it("a save changes its own columns, is in the log as an unlock, and refuses a page opened before another's save", async () => {
    const id = await testStaff(a.id);
    const seen = stamp(await section(id, "bank"));
    const save = (bank: string) => saveStaffSection(OFFICER, id, "bank", { bank, iban: iban(777), seen });
    expect(code(await save("First Bank"))).toBe("ok");
    expect(code(await save("Second Bank"))).toBe("stale");
    const [log] = await db()
      .select()
      .from(changeLog)
      .where(eq(changeLog.rowId, await personOf(id)))
      .orderBy(changeLog.id)
      .offset(1);
    expect(log).toMatchObject({ actorUserId: OFFICER, reason: "unlock", changedColumns: ["bank", "iban"] });
  });
  it("joining earlier than was written brings the first salary along", async () => {
    const id = await testStaff(a.id); // joined 15 January 2025
    const { jobTitleId, departmentId } = (await staffRecord(id))!.member;
    const job = async (joinedOn: string) =>
      saveStaffSection(OFFICER, id, "job", {
        jobTitleId: jobTitleId!,
        departmentId: departmentId!,
        joinedOn,
        contractType: "full_time",
        probationEnds: null,
        contractEnds: null,
        ministryNo: "00000000000001",
        ...NO_EARLIER,
        seen: stamp(await section(id, "job")),
      });
    expect(code(await job("2024-12-20"))).toBe("ok");
    expect((await salariesOf(id)).map((s) => s.month)).toEqual(["2024-12"]);
    expect(code(await job("2025-02-01"))).toBe("ok"); // later: the line from December still covers it
    expect((await salariesOf(id)).map((s) => s.month)).toEqual(["2024-12"]);
  });
  it("a raise starts from its month, the same month again replaces it, none before joining", async () => {
    const id = await testStaff(a.id); // 2,200 + housing 900
    const housing = await listItem(a.id, "allowance", "Housing");
    const raise = async (fromMonth: string, basic: number, amount: number) =>
      saveSalary(OFFICER, id, {
        fromMonth,
        basic,
        allowance: { [housing]: amount },
        newAllowance: null,
        newAllowanceAmount: null,
        seen: stamp(await salariesOf(id)),
      });
    expect(code(await raise("2028-01", 3700, 1000))).toBe("ok");
    expect((await salariesOf(id)).map((s) => [s.month, s.total])).toEqual([
      ["2028-01", 4700],
      ["2025-01", 3100],
    ]);
    expect(code(await raise("2028-01", 3700, 0))).toBe("ok");
    expect((await salariesOf(id))[0]).toMatchObject({ total: 3700, allowances: {} });
    expect(code(await raise("2024-12", 1, 0))).toBe("before_joining");
  });
  it("a document is renewed, and one left with nothing is none", async () => {
    const id = await testStaff(a.id);
    const save = async (part: FilesOf, over: object) =>
      saveStaffFiles(OFFICER, id, part, {
        doc: {},
        emiratesId: null,
        expiresOn: {},
        seen: stamp(filesIn(await filesOf(id), part)),
        ...over,
      });
    // each part writes its own kinds and leaves the other's alone, whatever came with the form
    expect(code(await save("employment", { expiresOn: { visa: "2027-11-09", passport: "2031-05-11" } }))).toBe("ok");
    expect((await filesOf(id)).map((f) => f.kind)).toEqual(["visa"]);
    expect(code(await save("person", { doc: { passport: [staged()], visa: [staged()] } }))).toBe("ok");
    const [passport, visa] = await filesOf(id);
    expect([passport.kind, visa.kind, visa.path]).toEqual(["passport", "visa", null]);
    expect(code(await save("person", { expiresOn: { passport: "2031-05-11" } }))).toBe("ok");
    expect(await filesOf(id)).toEqual([{ ...passport, expiresOn: "2031-05-11" }, visa]);
    expect(code(await save("employment", {}))).toBe("ok");
    expect((await filesOf(id)).map((f) => f.kind)).toEqual(["passport"]);
    expect(code(await save("person", { seen: "old" }))).toBe("stale");
    expect(code(await saveStaffFiles(OFFICER, randomUUID(), "person", { doc: {}, emiratesId: null, expiresOn: {}, seen: "" }))).toBe("not_found"); // prettier-ignore
  });
});

describe("what is the person's and what the employment's (DR-82)", () => {
  it("a visa of an earlier employment is not shown; the passport goes along, and its end is told to who employs", async () => {
    const now = await testStaff(a.id, { fullName: "Moved Example", joinedOn: "2026-09-01" });
    const before = await withActor(SUPER, "test", async (tx) => {
      const ended = { joinedOn: "2022-01-03", lastDay: "2026-08-31", leavingReason: "resigned" as const };
      const id = await employ(tx, await personOf(now, tx), b.id, { ...ended, isActive: false });
      await addFile(tx, id, { kind: "visa", expiresOn: "2027-11-01" });
      await addFile(tx, now, { kind: "passport", expiresOn: "2027-11-02" });
      return id;
    });
    const kinds = async (id: string) => (await staffRecord(id))!.files.map((f) => f.kind).sort();
    expect([await kinds(now), await kinds(before)]).toEqual([["passport"], ["passport", "visa"]]);
    const told = async (institutionId: string) =>
      (await endingPapers(institutionId, TODAY)).filter((e) => e.name === "Moved Example");
    expect([await told(a.id), await told(b.id)]).toEqual([
      [{ employmentId: now, name: "Moved Example", paper: "passport", on: "2027-11-02" }],
      [],
    ]);
    // the new employer's visa is a document of its own
    const visa = { doc: {}, emiratesId: null, expiresOn: { visa: "2029-01-01" }, seen: stamp([]) };
    expect(code(await saveStaffFiles(OFFICER, now, "employment", visa))).toBe("ok");
    const visaOf = async (id: string) => (await filesOf(id)).find((f) => f.kind === "visa")?.expiresOn;
    expect([await visaOf(now), await visaOf(before)]).toEqual(["2029-01-01", "2027-11-01"]);
  });
  it("an Emirates ID that is on another record is refused in words", async () => {
    await added({ emiratesId: "784 1990 7654321 1" });
    const again = await addStaff(OFFICER, await form(b.id, { emiratesId: "784 1990 7654321 1" }), null);
    expect(again).toMatchObject({
      ok: false,
      error: { message: "That Emirates ID is already on another staff record." },
    });
  });
});

describe("one person, at one institution and then the other (H3, H4, B1)", () => {
  const ID = "784-1991-1234567-1";
  it("somebody with the same name, Emirates ID, email or phone is pointed out, by what is the same", async () => {
    const id = await testStaff(a.id, { fullName: "Hamza  Sameson", email: "hamza.same@example.com", mobile: "+971509990001", joinedOn: "2026-09-01" }); // prettier-ignore
    await withActor(SUPER, "test", (tx) => addFile(tx, id, { kind: "emirates_id", number: ID }));
    const staffId = await personOf(id);
    const of = (typed: object, here = a.id) =>
      samePeople(BOSS, samePeopleInput.parse({ institutionId: here, ...typed }));
    const here = { id: staffId, name: "Hamza  Sameson", href: `/hr/staff/${id}` };
    expect(await of({ name: " hamza sameson " })).toMatchObject([{ ...here, same: ["name"] }]);
    expect(await of({ emiratesId: "784 1991 1234567 1" })).toMatchObject([{ ...here, same: ["Emirates ID"] }]);
    expect(await of({ email: "Hamza.Same@example.com" })).toMatchObject([{ ...here, same: ["email"] }]);
    expect(await of({ phone: "050 999 0001" })).toMatchObject([{ ...here, same: ["phone"] }]);
    expect(await of({ name: "Hamza Sameson", phone: "50 999 0001" })).toMatchObject([{ same: ["name", "phone"] }]);
    // part of a name is not the same name, and what is half typed matches nobody
    expect(await of({ name: "Hamza", emiratesId: "784-1991", email: "", phone: "50 999" })).toEqual([]);
    // of the other institution's person: where, as Find told, and no link until they have left
    const there = await of({ name: "Hamza Sameson" }, b.id);
    expect(there).toMatchObject([{ href: null, where: expect.stringContaining("employed by") }]);
    expect(Object.keys(there[0]).sort()).toEqual(["href", "id", "name", "same", "where"]);
    await withActor(SUPER, "test", (tx) =>
      tx.update(staffEmployment).set({ lastDay: "2026-09-30", leavingReason: "resigned", isActive: false }).where(eq(staffEmployment.id, id)),
    ); // prettier-ignore
    expect(await of({ name: "Hamza Sameson" }, b.id)).toMatchObject([
      { href: `/hr/staff/new?institution=${b.id}&person=${staffId}`, where: expect.stringContaining("left") },
    ]);
    expect(await of({ name: "Hamza Sameson" })).toMatchObject([{ href: `/hr/staff/${id}` }]);
    const nobody = { ...BOSS, superAdmin: false };
    expect(await samePeople(nobody, { institutionId: a.id, name: "Hamza Sameson" })).toEqual([]);
  });

  it("a same name is saved only with Save anyway; an Emirates ID in use is refused as ever", async () => {
    await added({ fullName: "Twin Sameson", emiratesId: "784 1993 7654321 1", iban: iban(502) });
    const over = { fullName: "twin sameson", mobile: "50 999 0002", email: "", anyway: undefined };
    const refused = await addStaff(OFFICER, await form(b.id, over), null);
    expect(code(refused)).toBe("same_person");
    expect(await samePeople(BOSS, { institutionId: a.id, name: "Twin Sameson" })).toHaveLength(1); // not saved
    const inUse = await addStaff(OFFICER, await form(b.id, { ...over, emiratesId: "784 1993 7654321 1" }), null);
    expect(inUse).toMatchObject({ error: { message: "That Emirates ID is already on another staff record." } });
    expect(code(await addStaff(OFFICER, await form(b.id, { ...over, anyway: "on" }), null))).toBe("ok");
  });
  it("the person's part is the HR's that employs them now; an employment stays its own institution's", async () => {
    const before = await testStaff(a.id, { fullName: "Huda Example", joinedOn: "2021-01-03" });
    expect(await personInstitution(before)).toBe(a.id);
    const now = await withActor(SUPER, "test", async (tx) => {
      await tx.update(staffEmployment).set({ lastDay: "2021-12-31", leavingReason: "moved", isActive: false }).where(eq(staffEmployment.id, before)); // prettier-ignore
      return employ(tx, await personOf(before, tx), b.id, { joinedOn: "2022-01-01" });
    });
    expect([await personInstitution(before), await personInstitution(now)]).toEqual([b.id, b.id]);
    expect([await staffInstitution(before), await staffInstitution(now)]).toEqual([a.id, b.id]);
    expect(await personInstitution(randomUUID())).toBeNull();
  });

  it("an earlier employment from before Raiz is its dates alone, given again when they were wrong", async () => {
    const id = await testStaff(a.id, { fullName: "Omar Earlier" }); // joined 15 January 2025, and was here in 2020
    const m = async () => (await staffRecord(id))!;
    const save = async (earlierFrom: string, earlierTo: string) => {
      const { jobTitleId, departmentId, joinedOn, contractType, probationEnds, contractEnds, ministryNo } = (await m()).member; // prettier-ignore
      const job = { jobTitleId: jobTitleId!, departmentId: departmentId!, joinedOn: joinedOn!, contractType, probationEnds, contractEnds, ministryNo }; // prettier-ignore
      const seen = stamp(sectionOf((await m()).member, "job"));
      return code(await saveStaffSection(OFFICER, id, "job", { ...job, earlierInstitution: b.id, earlierFrom, earlierTo, seen })); // prettier-ignore
    };
    expect(await save("2020-06-01", "2025-01-14")).toBe("staff_employment_one"); // they were here then
    expect(await save("2023-09-10", "2025-01-14")).toBe("ok");
    expect(await save("2023-09-01", "2025-01-14")).toBe("ok");
    const { employments } = await m();
    expect(employments.map((e) => [e.institutionId, e.joinedOn, e.reason, e.beforeRaiz])).toEqual([
      [a.id, "2025-01-15", null, false],
      [b.id, "2023-09-01", "moved", true],
      [a.id, "2020-01-06", "contract_ended", false],
    ]);
    const there = await staffList(b.id, staffFilters.parse({ status: "inactive" }), TODAY);
    expect(there.map((r) => r.name)).not.toContain("Omar Earlier"); // nothing of it is in Raiz to open
  });
});

it("a second warning with the same file, refused, leaves the first one's file where it is", async () => {
  const id = await testStaff(a.id); // joined 15 January 2025
  const add = async (givenOn: string) =>
    code(await addWarning(OFFICER, addWarningInput.parse({ employmentId: id, givenOn, reason: "Late again", doc: { warning: [staged()] } }))); // prettier-ignore
  expect(await add("2026-01-15")).toBe("ok");
  const [{ path }] = await db().select().from(staffWarning).where(eq(staffWarning.employmentId, id));
  expect(filesStored()).toContain(`staff-files/${path}`);
  expect(await add("2025-01-01")).toBe("before_joining");
  expect(filesStored()).toContain(`staff-files/${path}`);
});

it("an employment started twice with the same file keeps the saved one's file (Codex on #296)", async () => {
  const id = await testStaff(a.id, { joinedOn: "2025-01-15", lastDay: "2025-06-30", leavingReason: "resigned" });
  const person = await personOf(id);
  const item = (kind: "job_title" | "department" | "allowance", name: string) => listItem(b.id, kind, name);
  const start = async () =>
    startEmployment(
      OFFICER,
      person,
      startEmploymentInput.parse({
        institutionId: b.id,
        jobTitleId: await item("job_title", "Office assistant"),
        departmentId: await item("department", "Office"),
        joinedOn: "2025-09-01",
        basic: "2600",
        allowance: { [await item("allowance", "Housing")]: "1000", [await item("allowance", "Transport")]: "0" },
        doc: { visa: staged() },
      }),
    );
  const first = await start();
  expect(code(first)).toBe("ok");
  const [visa] = (await staffRecord((first as { id: string }).id))!.files;
  const before = filesStored();
  expect(before).toContain(`staff-files/${visa.path}`);
  expect(code(await start())).toBe("employed");
  expect(filesStored()).toEqual(before); // the refused one took its own file away, and only that
});

it("the list shows who works here on the day, whoever left under Inactive, and never a bare name", async () => {
  const here = await testStaff(b.id, { fullName: "Noor Example", lastDay: TODAY, leavingReason: "resigned" });
  const left = await testStaff(b.id, { fullName: "Ibrahim Example", lastDay: "2027-10-15", leavingReason: "resigned" });
  const bare = await withActor(SUPER, "test", (tx) => insertStaff(tx, { institutionId: b.id, fullName: "Ms Example" }));
  const mine = [bare, here, left]; // others of this file work at b too
  const ids = async (f: object) =>
    (await staffList(b.id, staffFilters.parse(f), TODAY)).map((r) => r.id).filter((id) => mine.includes(id));
  expect(await ids({})).toEqual([here]);
  expect(await ids({ status: "inactive" })).toContain(left); // and what each of them had here before
  expect(await ids({ status: "inactive" })).not.toContain(here);
  expect(await ids({ department: await listItem(b.id, "department", "Academic") })).toEqual([]);
  expect(await ids({ jobTitle: await listItem(b.id, "job_title", "Office assistant") })).toEqual([here]);
});

it("the short lists: renamed, switched off, added; not over somebody else's change", async () => {
  const lists = await hrLists(b.id);
  const all = { institutionId: b.id, name: Object.fromEntries(lists.map((l) => [l.id, l.name])) };
  const on = (but?: string) => Object.fromEntries(lists.filter((l) => l.id !== but).map((l) => [l.id, "on" as const]));
  const pe = lists.find((l) => l.name === "Teacher, PE")!.id;
  const save = (over: object) =>
    saveHrLists(OFFICER, { ...all, active: on(pe), newName: { job_title: "Nurse" }, seen: seenOf(lists), ...over });
  expect(code(await save({ newName: { department: "office" } }))).toBe("hr_list_item_name");
  expect(code(await save({}))).toBe("ok");
  const after = await hrLists(b.id);
  expect(after.find((l) => l.id === pe)?.isActive).toBe(false);
  expect(after.filter((l) => l.kind === "job_title").at(-1)?.name).toBe("Nurse");
  expect(code(await save({}))).toBe("stale");
});

it("the daily run ends a leaver's role, class and acting place once, the day after the last one (DR-56)", async () => {
  const [last, after] = [today(), daysAfter(today(), 1)];
  const year = await yearAt(a.id, { label: "Now", startDate: daysAfter(last, -100), endDate: daysAfter(last, 200) });
  // a complete record (a leaving needs one) with a login that holds the Teacher role
  const leaver = {
    person: await personOf(await testStaff(a.id, { fullName: "Leaving Example" })),
    userId: randomUUID(),
  };
  await db().execute(
    sql`insert into auth.users (id, email, aud, role) values (${leaver.userId}, ${`${leaver.userId}@example.test`}, 'authenticated', 'authenticated')`,
  );
  await withActor(SUPER, "test", async (tx) => {
    await tx.insert(userProfile).values({ userId: leaver.userId, fullName: "Leaving Example" });
    await tx.update(staffMember).set({ userId: leaver.userId }).where(eq(staffMember.id, leaver.person));
    await tx.insert(staffAccess).values({ userId: leaver.userId, institutionId: a.id, role: "teacher" });
  });
  const away = await teacherAt("Away Example", a.id);
  logins.push(leaver.userId, away.userId);
  const classOf = async (name: string, teacher: string) => {
    const [made] = await withActor(SUPER, "test", (tx) =>
      tx.execute<{ id: string }>(sql`
        insert into division (institution_id, academic_year_id, program_id, grade_id, name, capacity, class_teacher_id, class_teacher_since)
        select ${a.id}, ${year}, program_id, id, ${name}, 20, ${teacher}, ${last} from grade
        where institution_id = ${a.id} and name = 'GRADE-7' returning id`),
    );
    return made!.id;
  };
  const [own, acted] = [await classOf("Own", leaver.person), await classOf("Acted", away.person)];
  const now = (person: string) => and(eq(staffEmployment.staffId, person), isNull(staffEmployment.lastDay));
  const [theirs] = await db().select().from(staffEmployment).where(now(away.person));
  await withActor(SUPER, "test", async (tx) => {
    const [leave] = await tx
      .insert(staffLeave)
      .values({ employmentId: theirs.id, fromDate: last, toDate: daysAfter(last, 10), longLeave: true })
      .returning({ id: staffLeave.id });
    await tx
      .insert(actingClassTeacher)
      .values({ institutionId: a.id, divisionId: acted, leaveId: leave.id, staffId: leaver.person, namedBy: SUPER });
    await tx.update(staffEmployment).set({ lastDay: last, leavingReason: "resigned" }).where(now(leaver.person));
  });
  const state = async (day: string) => {
    const classes = await classesOn(a.id, day);
    return {
      roles: (await db().select().from(staffAccess).where(eq(staffAccess.userId, leaver.userId))).map((r) => r.role),
      classes: [own, acted].map((id) => [classes.get(id)!.teacher, classes.get(id)!.coordinator]),
      acting: (await db().select().from(actingClassTeacher).where(eq(actingClassTeacher.divisionId, acted))).map(
        (r) => !r.endedAt,
      ),
    };
  };
  const logged = async () =>
    (
      await db()
        .select({ id: max(changeLog.id) })
        .from(changeLog)
    )[0].id ?? 0;
  const since = async (id: number) =>
    (await db().select({ table: changeLog.tableName }).from(changeLog).where(gt(changeLog.id, id)))
      .map((r) => r.table)
      .sort();

  let mark = await logged();
  await endLeavers(last); // it is still their last day
  expect(await since(mark)).toEqual([]);
  expect(await state(last)).toEqual({
    roles: ["teacher"],
    classes: [
      [leaver.person, false],
      [leaver.person, false],
    ],
    acting: [true],
  });
  mark = await logged();
  await endLeavers(after);
  expect(await since(mark)).toEqual(["acting_class_teacher", "division", "staff_access", "staff_employment"]);
  mark = await logged();
  await endLeavers(after);
  expect(await since(mark)).toEqual([]);
  expect(await state(after)).toEqual({
    roles: [],
    classes: [
      [null, true],
      [null, true],
    ],
    acting: [false],
  });
});
