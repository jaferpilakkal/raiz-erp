// A staff record (H3, H4), a person with one employment (ADR-051): the only writer of staff_member, staff_employment,
// staff_salary and staff_file (with leaving.ts, which ends and starts employments). Every action has authorized the actor:
// in the employment's institution, or for what is the person's own in the one that employs them; a section's save runs
// behind its 🔒 switch (audit reason "unlock").
import { createHash, randomUUID } from "node:crypto";
import { and, asc, eq, gte, lte } from "drizzle-orm";
import { supabaseAdmin } from "@/lib/auth/supabase";
import { stamp } from "@/lib/books/seen";
import { db, type Tx } from "@/lib/db/client";
import { inClosedMonth } from "@/lib/db/hr/salaries";
import { beforeRaiz, filesIn, filesOf, itsPerson, matching, RECORD, salariesOf, sectionOf, type StaffRecord } from "@/lib/db/hr/staff"; // prettier-ignore
import {
  salaryLine,
  staffEmployment,
  staffFile,
  staffMember,
  staffSalary,
  staffSalaryAllowance,
} from "@/lib/db/schema";
import { formatMonth } from "@/lib/format";
import { FILE_LABEL, FILES_OF, type FilesOf, type StaffFileKind } from "@/lib/hr/labels";
import { processPhoto } from "@/lib/uploads/photo";
import type { AddStaffInput, SalaryInput, StaffFilesInput, StaffSave, StaffSection } from "@/lib/validators/hr";
import { PHOTO_ERROR } from "@/lib/workflows/applications";
import { done, fail, Refused, run, type BooksResult } from "@/lib/workflows/books/run";
import { dropParts, joinStaged, removeDocuments, storeDocuments, type Stored } from "@/lib/workflows/uploads";
import { allowanceNamed } from "./lists";
import { keepLogin } from "./login";

const BUCKET = "staff-files";
export const NOT_THERE = fail("not_found", "This person is not available to you.");
export const STAFF_REFUSALS: Record<string, string> = {
  staff_member_email: "That email is already on another staff record.",
  staff_file_emirates_id: "That Emirates ID is already on another staff record.",
  staff_employment_one: "This person is already employed in that time. One person has one employer at a time.",
  staff_employment_job_title_fk: "Choose a job title of this institution.",
  staff_employment_department_fk: "Choose a department of this institution.",
  staff_employment_left: "The joining date cannot be after the last working day.",
  staff_employment_wrong_list: "Choose the job title and the department from their lists.",
  staff_salary_wrong_list: "Choose an allowance of this institution.",
  staff_salary_allowance_allowance_id_hr_list_item_id_fk: "Choose an allowance of this institution.",
  salary_month_finalized:
    "That month is finalized: choose a later first month. What was paid too little comes as an arrear.",
};

/** The employment and its person, locked for the rest of the save; a bare name is nobody's record yet. */
export async function lockStaff(tx: Tx, id: string): Promise<(StaffRecord & { joinedOn: string }) | null> {
  const [m] = await tx
    .select(RECORD)
    .from(staffEmployment)
    .innerJoin(staffMember, itsPerson)
    .where(eq(staffEmployment.id, id))
    .for("update");
  return m?.joinedOn ? { ...m, joinedOn: m.joinedOn } : null;
}

/** Whose it is: a photo and the documents are stored under the person, before the save that names them opens. */
const personOf = async (id: string): Promise<string | undefined> =>
  (await db().select({ id: staffEmployment.staffId }).from(staffEmployment).where(eq(staffEmployment.id, id)))[0]?.id;

/** A finalized month they are in, from the month of `day` on. */
export async function paidSince(tx: Tx, employmentId: string, day: string): Promise<boolean> {
  const [line] = await tx
    .select({ id: salaryLine.id })
    .from(salaryLine)
    .where(and(eq(salaryLine.employmentId, employmentId), gte(salaryLine.month, firstDay(day))))
    .limit(1);
  return !!line;
}

export const firstDay = (month: string) => `${month.slice(0, 7)}-01`;

/** `inClosedMonth`, in words: nobody's salary can be put into a month the accountant has closed (DR-35). */
export const closedMonth = (month: string) =>
  fail("month_closed", `${formatMonth(month)} is closed in Accounts, and nobody was paid for it here. Choose a joining date in a later month.`); // prettier-ignore

/** A salary line with its allowances, those of 0 left out. */
export async function writeSalary(
  tx: Tx,
  { id, institutionId }: { id: string; institutionId: string },
  month: string,
  { basic, allowance, newAllowance, newAllowanceAmount }: Pick<AddStaffInput, "basic" | "allowance" | "newAllowance" | "newAllowanceAmount">, // prettier-ignore
) {
  const amounts = new Map(Object.entries(allowance));
  if (newAllowance) {
    const added = await allowanceNamed(tx, institutionId, newAllowance);
    if (amounts.get(added)) throw new Refused("twice", `${newAllowance} is already there: change its amount instead.`);
    amounts.set(added, newAllowanceAmount!);
  }
  const [salary] = await tx
    .insert(staffSalary)
    .values({ employmentId: id, fromMonth: firstDay(month), basic })
    .onConflictDoUpdate({ target: [staffSalary.employmentId, staffSalary.fromMonth], set: { basic } })
    .returning({ id: staffSalary.id });
  await tx.delete(staffSalaryAllowance).where(eq(staffSalaryAllowance.salaryId, salary.id));
  const rows = [...amounts].filter(([, amount]) => amount).map(([allowanceId, amount]) => ({ salaryId: salary.id, allowanceId, amount })); // prettier-ignore
  if (rows.length) await tx.insert(staffSalaryAllowance).values(rows);
}

type Doc<K = StaffFileKind> = Stored & { kind: K };
/**
 * The chosen files, each document's parts joined into one PDF named from its content, stored before the save opens.
 * `folder`: the person's, or the employment's while it is being started, so a refused start can only remove its own.
 */
export async function storeFiles<K extends StaffFileKind | "warning">(
  folder: string,
  doc: Partial<Record<K, string[]>>,
  keep: string[] = [],
) {
  const docs: Doc<K>[] = [];
  for (const kind of Object.keys(doc) as K[]) {
    const tokens = doc[kind];
    if (!tokens?.length) continue;
    const pdf = await joinStaged(tokens);
    if (!pdf)
      return fail(
        "invalid",
        `${kind === "warning" ? "File" : FILE_LABEL[kind as StaffFileKind]}: choose the file again.`,
      );
    const hash = createHash("sha256").update(pdf).digest("hex").slice(0, 12);
    docs.push({ kind, tokens, pdf, path: `staff/${folder}/${kind}-${hash}.pdf` });
  }
  if (!(await storeDocuments(docs, keep, BUCKET)))
    return fail("document_not_stored", "We could not store the documents. Please try again.");
  return { ok: true as const, docs };
}
export const dropFiles = (docs: Stored[], keep: string[] = []) =>
  removeDocuments(docs.map((d) => d.path).filter((p) => !keep.includes(p)), BUCKET); // prettier-ignore

/** A person's photo, re-encoded as a student's is, under a name made from its content. */
async function storePhoto(staffId: string, bytes: Buffer) {
  const r = await processPhoto(bytes);
  if (!r.ok) return fail(r.reason, PHOTO_ERROR[r.reason]);
  const path = `staff/${staffId}/photo-${createHash("sha256").update(r.jpeg).digest("hex").slice(0, 12)}.jpg`;
  const { error } = await supabaseAdmin()
    .storage.from("photos")
    .upload(path, r.jpeg, { contentType: "image/jpeg", upsert: true });
  return error
    ? fail("photo_not_stored", "We could not store the photo. Please try again.")
    : { ok: true as const, path };
}

/** The files of one part of the record, whatever else came with the form. */
export const filesPart = (doc: StaffFilesInput["doc"], part: FilesOf): StaffFilesInput["doc"] =>
  Object.fromEntries(FILES_OF[part].map((kind) => [kind, doc[kind]]));

/** Add a staff member (H4): the person, their employment, the salary it starts on and whatever documents came with it. */
export async function addStaff(
  actorId: string,
  input: AddStaffInput,
  photo: Buffer | null,
): Promise<BooksResult & { id?: string }> {
  const { doc, emiratesId, expiresOn, basic, allowance, newAllowance, newAllowanceAmount, ...columns } = input;
  const { institutionId, jobTitleId, departmentId, joinedOn, contractType, probationEnds, contractEnds, ministryNo, anyway, ...person } = columns; // prettier-ignore
  const job = { institutionId, jobTitleId, departmentId, joinedOn, contractType, probationEnds, contractEnds, ministryNo }; // prettier-ignore
  const [id, staffId] = [randomUUID(), randomUUID()];
  const stored = await storeFiles(staffId, doc);
  if (!stored.ok) return stored;
  // shortcut: a photo whose save then fails leaves an unused file, as a student's does; harmless
  const image = photo && (await storePhoto(staffId, photo));
  if (image && !image.ok) {
    await dropFiles(stored.docs);
    return image;
  }
  const saved = await run(
    actorId,
    "add_staff",
    async (tx) => {
      const closed = await inClosedMonth(tx, institutionId, joinedOn);
      if (closed) return closedMonth(closed);
      await tx.insert(staffMember).values({ id: staffId, ...person, photoPath: image?.path });
      await tx.insert(staffEmployment).values({ id, staffId, ...job });
      await writeSalary(tx, { id, institutionId }, joinedOn, {
        basic,
        allowance,
        newAllowance,
        newAllowanceAmount,
      });
      for (const part of ["person", "employment"] as const)
        await writeFiles(tx, { id, staffId }, part, { emiratesId, expiresOn }, stored.docs);
      // after the inserts, so that what must be unique is refused in its own words first; the throw takes them back
      const typed = { name: person.fullName, phone: person.mobile };
      if (!anyway && (await matching(tx, institutionId, typed, staffId)).length)
        throw new Refused("same_person", "Somebody has the same name or phone. Tick “Save anyway” for a new person.");
      return done;
    },
    STAFF_REFUSALS,
  ).catch(async (e) => {
    await dropFiles(stored.docs);
    throw e;
  });
  if (!saved.ok) {
    await dropFiles(stored.docs);
    return saved;
  }
  await dropParts(stored.docs);
  return { ...saved, id };
}

export const STALE = fail(
  "stale",
  "Someone else saved this since you opened it. Reload the page to see their changes.",
);

/** One section of the record: its own columns and nothing else. */
export async function saveStaffSection<S extends StaffSection>(
  actorId: string,
  id: string,
  section: S,
  input: StaffSave[S],
  photo: Buffer | null = null,
): Promise<BooksResult> {
  const staffId = await personOf(id);
  if (!staffId) return NOT_THERE;
  const image = photo && (await storePhoto(staffId, photo));
  if (image && !image.ok) return image;
  return run(
    actorId,
    "unlock",
    async (tx) => {
      const m = await lockStaff(tx, id);
      if (!m) return NOT_THERE;
      const { seen, ...columns } = input as StaffSave[StaffSection];
      if (seen !== stamp(sectionOf(m, section))) return STALE;
      if ("joinedOn" in columns) return (await saveJob(tx, m, columns)) ?? done;
      await tx
        .update(staffMember)
        .set({ ...columns, ...(image && { photoPath: image.path }) })
        .where(eq(staffMember.id, staffId));
      return ("fullName" in columns && m.userId && (await keepLogin(tx, actorId, m.userId, columns))) || done;
    },
    STAFF_REFUSALS,
  );
}

/** The job of one employment, and one from before Raiz beside it when its dates came too; the refusal, if any. */
async function saveJob(
  tx: Tx,
  m: StaffRecord & { joinedOn: string },
  { earlierInstitution, earlierFrom, earlierTo, ...columns }: Omit<StaffSave["job"], "seen">,
) {
  const { joinedOn } = columns;
  if (joinedOn !== m.joinedOn) {
    if (await paidSince(tx, m.id, joinedOn < m.joinedOn ? joinedOn : m.joinedOn))
      return fail("salary_finalized", "This joining date cannot be taken: a month with this person is finalized.");
    const closed = await inClosedMonth(tx, m.institutionId, joinedOn);
    if (closed) return closedMonth(closed);
  }
  await tx.update(staffEmployment).set(columns).where(eq(staffEmployment.id, m.id));
  // joined earlier than was written: the first salary starts with the person
  const [first] = await tx
    .select()
    .from(staffSalary)
    .where(eq(staffSalary.employmentId, m.id))
    .orderBy(asc(staffSalary.fromMonth))
    .limit(1);
  if (first && first.fromMonth > firstDay(joinedOn))
    await tx
      .update(staffSalary)
      .set({ fromMonth: firstDay(joinedOn) })
      .where(eq(staffSalary.id, first.id));
  if (!earlierInstitution || !earlierFrom || !earlierTo) return null;
  // given again for the same time, it replaces what was typed wrong
  await tx
    .delete(staffEmployment)
    .where(
      and(
        eq(staffEmployment.staffId, m.staffId),
        eq(staffEmployment.institutionId, earlierInstitution),
        beforeRaiz,
        lte(staffEmployment.joinedOn, earlierTo),
        gte(staffEmployment.lastDay, earlierFrom),
      ),
    );
  await tx.insert(staffEmployment).values({
    staffId: m.staffId,
    institutionId: earlierInstitution,
    joinedOn: earlierFrom,
    lastDay: earlierTo,
    leavingReason: earlierInstitution === m.institutionId ? "contract_ended" : "moved",
    isActive: false,
  });
  return null;
}

/** A salary from a month on, on the profile or as an appraisal's raise; the refusal, if any. */
export async function addSalary(
  tx: Tx,
  m: { id: string; institutionId: string; joinedOn: string },
  input: Omit<SalaryInput, "seen">,
) {
  if (firstDay(input.fromMonth) < firstDay(m.joinedOn))
    return fail("before_joining", `The salary starts in ${formatMonth(m.joinedOn)} at the earliest, the month of joining.`); // prettier-ignore
  await writeSalary(tx, m, input.fromMonth, input);
  return null;
}

/** A raise, or any change (§3.3): a salary from a month on. The months before it keep theirs. */
export function saveSalary(actorId: string, id: string, input: SalaryInput): Promise<BooksResult> {
  return run(
    actorId,
    "unlock",
    async (tx) => {
      const m = await lockStaff(tx, id);
      if (!m) return NOT_THERE;
      const own = await salariesOf(id, tx);
      if (input.seen !== stamp(own)) return STALE;
      const fromMonth = own.length ? input.fromMonth : m.joinedOn.slice(0, 7); // the first one starts with the person
      return (await addSalary(tx, m, { ...input, fromMonth })) ?? done;
    },
    STAFF_REFUSALS,
  );
}

/** Each document of one part: its number, date and new file; one left with nothing is no document. */
export async function writeFiles(
  tx: Tx,
  m: { id: string; staffId: string },
  part: FilesOf,
  { emiratesId, expiresOn }: Pick<StaffFilesInput, "emiratesId" | "expiresOn">,
  docs: Doc[],
) {
  const own = await filesOf(m.id, tx);
  for (const kind of FILES_OF[part]) {
    const before = own.find((f) => f.kind === kind);
    const row = {
      number: kind === "emirates_id" ? emiratesId : null,
      expiresOn: kind === "spouse_emirates_id" ? null : (expiresOn[kind] ?? null),
      path: docs.find((d) => d.kind === kind)?.path ?? before?.path ?? null,
    };
    if (!row.number && !row.expiresOn && !row.path) {
      if (before) await tx.delete(staffFile).where(eq(staffFile.id, before.id));
    } else if (before) await tx.update(staffFile).set(row).where(eq(staffFile.id, before.id));
    // issued for one employer (DR-82): the next one does not see it
    else await tx.insert(staffFile).values({ staffId: m.staffId, employmentId: part === "employment" ? m.id : null, kind, ...row }); // prettier-ignore
  }
}

/** One part's documents behind their switch. A renewed file replaces what the record shows; the old one stays stored. */
export async function saveStaffFiles(
  actorId: string,
  id: string,
  part: FilesOf,
  input: StaffFilesInput,
): Promise<BooksResult> {
  const staffId = await personOf(id);
  if (!staffId) return NOT_THERE;
  const kept = (await filesOf(id)).flatMap((f) => f.path ?? []);
  const stored = await storeFiles(staffId, filesPart(input.doc, part), kept);
  if (!stored.ok) return stored;
  const saved = await run(
    actorId,
    "unlock",
    async (tx) => {
      if (!(await lockStaff(tx, id))) return NOT_THERE;
      if (input.seen !== stamp(filesIn(await filesOf(id, tx), part))) return STALE;
      await writeFiles(tx, { id, staffId }, part, input, stored.docs);
      return done;
    },
    STAFF_REFUSALS,
  ).catch(async (e) => {
    await dropFiles(stored.docs, kept);
    throw e;
  });
  if (saved.ok) await dropParts(stored.docs);
  else await dropFiles(stored.docs, kept);
  return saved;
}
