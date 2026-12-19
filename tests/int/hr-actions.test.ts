import "./setup";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { SessionUser } from "@/lib/auth";
import type { Role } from "@/lib/authz";
import { stamp } from "@/lib/books/seen";
import { sectionOf, staffRecord } from "@/lib/db/hr/staff";
import { cleanBooks, testBooks, type TestBooks } from "./books";
import { code, OFFICER } from "./forms";
import { cleanStaff, testStaff } from "./staff";
import { rolesFor } from "./users";

// The real actions and the file route with only the session stubbed: who may read and change a staff record (plan M18, decision 9).
const session = vi.hoisted(() => ({ user: null as unknown }));
vi.mock("@/lib/auth", () => ({ requireUser: async () => session.user, getUser: async () => session.user }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/documents/read", () => ({
  signedUrl: async (bucket: string, path: string | null) => path && `https://files.test/${bucket}/${path}`,
}));
const { saveStaffAction, saveHrListsAction, addLeaveAction, startAppraisalAction, addWarningAction } =
  await import("@/lib/actions/hr");
const { unlockAction } = await import("@/lib/actions/unlock");
const { GET } = await import("@/app/api/staff-files/[id]/[kind]/route");

const as = (role: Role, ...institutionIds: string[]) => {
  session.user = { id: OFFICER, ...rolesFor(role, institutionIds), isActive: true, institutionIds, fullName: "Test", email: null, employmentId: null } satisfies SessionUser; // prettier-ignore
};
let a: TestBooks;
let b: TestBooks;
let person: string;
beforeAll(async () => {
  [a, b] = [await testBooks("HAA", null), await testBooks("HAB", null)];
  person = await testStaff(a.id, { photoPath: `staff/${crypto.randomUUID()}/photo-1.jpg` });
});
afterAll(async () => {
  await cleanStaff([a.id, b.id]);
  await cleanBooks([a.id, b.id]);
});

const saveBank = async (id = person) => {
  const form = new FormData();
  form.set("bank", "Example Bank");
  form.set("iban", "AE070331234567890123456");
  form.set("seen", stamp(sectionOf((await staffRecord(person))!.member, "bank")));
  return code(await saveStaffAction(id, "bank", form));
};
const photo = async (id = person) =>
  (await GET(new Request("http://localhost"), { params: Promise.resolve({ id, kind: "photo" }) })).status;

it("a form that names two people is checked for the one it would be saved for", async () => {
  const theirs = await testStaff(b.id);
  as("hr", a.id);
  for (const action of [addLeaveAction, startAppraisalAction, addWarningAction]) {
    const form = new FormData();
    const fields = { reason: "Late", givenOn: "2026-01-12", length: "days", from: "2026-01", to: "2026-12" };
    for (const [k, v] of Object.entries(fields)) form.set(k, v);
    if (action === addLeaveAction) for (const k of ["from", "to"]) form.set(k, "2026-01-12");
    form.append("employmentId", person);
    form.append("employmentId", theirs);
    expect(code(await action(undefined, form)), action.name).toBe("not_found");
  }
});

describe("a staff record", () => {
  it.each<[string, () => void, string, boolean]>([
    ["HR of the institution", () => as("hr", a.id), "ok", true],
    ["the super admin", () => as("super_admin"), "ok", true],
    ["HR of the other institution", () => as("hr", b.id), "not_found", false],
    ["the institution admin, who reads", () => as("institution_admin", a.id), "not_found", true],
    ["the coordinator", () => as("academic_coordinator", a.id), "not_found", false],
    ["the accountant", () => as("accountant", a.id), "not_found", false],
    ["a teacher", () => as("teacher", a.id), "not_found", false],
  ])("%s", async (_, who, saves, reads) => {
    who();
    expect(await saveBank()).toBe(saves);
    expect(code(await unlockAction("staff", "salary", person))).toBe(saves);
    expect(code(await saveHrListsAction(a.id, new FormData()))).toBe(saves);
    expect(await photo()).toBe(reads ? 307 : 404);
  });
  it("a crafted id or section tells nothing", async () => {
    as("super_admin");
    expect(await saveBank("1 or 1=1")).toBe("not_found");
    expect(await saveBank(crypto.randomUUID())).toBe("not_found");
    expect(await photo("1 or 1=1")).toBe(404);
    expect(code(await saveStaffAction(person, "constructor" as "bank", new FormData()))).toBe("not_found");
    expect(code(await unlockAction("staff", "letter", person))).toBe("not_found");
  });
});
