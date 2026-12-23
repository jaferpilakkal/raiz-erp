"use server";

import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { authorize, may, type Action, type AuthUser } from "@/lib/authz";
import { divisionInstitution } from "@/lib/db/divisions";
import { personInstitution, staffInstitution } from "@/lib/db/hr/scope";
import { institutionOf } from "@/lib/db/review";
import { unlockRecord } from "@/lib/db/schema";
import { inCollectionScope } from "@/lib/db/collection";
import { childrenOf, holdersOf } from "@/lib/db/families";
import { enrolmentScope, familyChildren, officeHolds } from "@/lib/db/students";
import { circularInstitution } from "@/lib/db/teachers/circulars";
import { busInstitutionFor, routeInstitution } from "@/lib/db/transport/scope";
import { FAMILY_ELSEWHERE, HEALTH_LEFT, HELD_ELSEWHERE } from "@/lib/validators/students";
import { recordUnlock } from "@/lib/workflows/unlock";
import type { ActionResult } from "./auth";

type UnlockRecord = (typeof unlockRecord.enumValues)[number];

const details = "application.unlock.details";
const student = "student.unlock.details";
/**
 * Each lock switch's section, with the permission its own Save action checks and the institution its record belongs to
 * (null: masters, which are not institution-scoped). A section missing here cannot be unlocked.
 */
const SECTIONS: Record<
  UnlockRecord,
  {
    scope: ((id: string, section: string, user: AuthUser) => Promise<string | null>) | null;
    sections: Record<string, Action>;
  }
> = {
  // screen 5 (saveSectionAction, savePhotoAction, saveDocumentsAction, saveConfirmAction, after approval correctAction)
  // and its Fees tab (saveFeesAction, saveDiscountAction)
  application: {
    scope: institutionOf,
    sections: {
      photo: details,
      documents: details,
      student: details,
      father: details,
      mother: details,
      school: details,
      confirm: "application.review",
      correct: "application.correct",
      fees: "feePlan.unlock",
      discount: "discount.unlock",
    },
  },
  // screen 12 (saveRecordAction, savePhotoAction, saveDocumentsAction, moveDivisionAction), F2 (feeLinesAction,
  // discountAction) and R3 (savePlaceAction)
  enrolment: {
    scope: async (id) => (await enrolmentScope(id))?.institutionId ?? null,
    sections: {
      photo: student,
      documents: student,
      student,
      father: student,
      mother: student,
      school: student,
      health: "student.health",
      division: "enrolment.allocate",
      fee_lines: "fee.adjust", // F2 (feeLinesAction)
      discounts: "fee.adjust", // F2 (discountAction)
      transport: "transport.manage", // R3 (savePlaceAction)
    },
  },
  // screen 8 (saveDivisionAction)
  division: { scope: divisionInstitution, sections: { division: "division.manage" } },
  // Accounts, Setup (lib/actions/books.ts); the record is the institution
  books: {
    scope: async (id) => id,
    sections: {
      opening: "accounts.manage",
      money_accounts: "accounts.manage",
      directors: "accounts.manage",
      categories: "accounts.use",
      income_categories: "accounts.use",
      supplier: "accounts.use", // a supplier's or customer's name on their book
    },
  },
  // a staff profile (H3, lib/actions/hr.ts): what is the person's own is their present employer's to correct
  staff: {
    scope: (id, section) =>
      ["person", "bank", "documents"].includes(section) ? personInstitution(id) : staffInstitution(id),
    sections: {
      person: "hr.manage",
      job: "hr.manage",
      salary: "hr.manage",
      bank: "hr.manage",
      documents: "hr.manage",
      work_documents: "hr.manage", // the visa and the work permit of this employment
      warnings: "hr.manage",
      login: "staff.manage", // saveStaffLoginAction: whoever gives roles today
    },
  },
  // HR, Setup (H13); the record is the institution
  hr: { scope: async (id) => id, sections: { holidays: "hr.manage", lists: "hr.manage", bank_file: "hr.manage" } },
  // T5 (saveCircularAction)
  circular: { scope: circularInstitution, sections: { circular: "circular.post" } },
  // R6 and R7 (lib/actions/transport.ts, lib/actions/bus-routes.ts); a shared bus is either institution's to change
  bus: {
    scope: (id, _section, user) => busInstitutionFor(user, id),
    sections: {
      driver: "transport.manage",
      supervisor: "transport.manage",
      bus: "transport.manage",
      trip_times: "transport.manage",
      order: "transport.manage", // the list's pick-up order (saveOrderAction)
    },
  },
  bus_route: { scope: (id) => routeInstitution(id), sections: { route: "transport.manage" } },
  // a family's login email (lib/actions/families.ts); the record is the family, checked where the office holds it
  family: {
    scope: async (id, _section, user) => (await holdersOf(user, await childrenOf(id)))[0] ?? null,
    sections: { login: "family.manage" },
  },
  // the masters pages (lib/actions/masters.ts)
  masters: {
    scope: null,
    sections: {
      institution: "masters.manage",
      receipts: "institution.settings", // screen 10's Receipts box (saveReceiptSettingsAction)
      programs: "masters.manage",
      next_grade: "masters.manage",
      areas: "masters.manage",
      years: "masters.manage",
      staff_members: "institution.settings",
      staff_access: "staff.manage", // the save checks each institution it writes; the switch asks for any
      fees: "institution.settings",
      fee_type: "institution.settings",
      transport: "institution.settings",
    },
  },
};

/** The masters sections whose record id is an institution: the switch is checked against that institution. */
const INSTITUTION_SECTIONS = new Set([
  "programs",
  "next_grade",
  "areas",
  "years",
  "receipts",
  "staff_members",
  "fees",
  "fee_type",
  "transport",
]);

const FEE_SECTIONS = new Set(["fee_lines", "discounts"]);
/** Screen 12's details only an office that holds them may change (`officeHolds`): the child's own, and the family's. */
const CHILD_SECTIONS = new Set(["photo", "documents", "student", "school", "health"]);
const FAMILY_SECTIONS = new Set(["father", "mother"]);

const unlockInput = z.object({
  record: z.enum(unlockRecord.enumValues),
  section: z.string().max(40),
  recordId: z.uuid().optional(),
  academicYearId: z.uuid().optional(),
});

// Unknown, malformed and out-of-scope ids get the same answer, so a crafted id tells the caller nothing.
const NOT_FOUND: ActionResult = {
  ok: false,
  error: { code: "not_found", message: "This section is not available to you, so it stays locked." },
};

/**
 * The lock switch turned on: validate → authorize with the permission and scope of the section's own Save → record
 * who unlocked → the section opens only on ok (requirements §4, screen 13).
 */
export async function unlockAction(
  record: UnlockRecord,
  section: string,
  recordId?: string,
  academicYearId?: string,
): Promise<ActionResult> {
  const parsed = unlockInput.safeParse({ record, section, recordId, academicYearId });
  if (!parsed.success) return NOT_FOUND;
  const u = parsed.data;
  const rule = SECTIONS[u.record];
  const action = Object.hasOwn(rule.sections, u.section) ? rule.sections[u.section] : undefined; // client data
  // a scoped record is named by its own id alone; only a masters fee section names a year
  if (!action || (rule.scope && (!u.recordId || u.academicYearId))) return NOT_FOUND;
  const user = await requireUser();
  const institutionId = rule.scope && u.recordId ? await rule.scope(u.recordId, u.section, user) : null;
  if (rule.scope && !institutionId) return NOT_FOUND;
  if (u.record === "masters" && INSTITUTION_SECTIONS.has(u.section)) {
    if (!u.recordId || !authorize(user, action, { institutionId: u.recordId }).ok) return NOT_FOUND;
  } else if (u.record === "masters" && action === "staff.manage") {
    if (!may(user, action)) return NOT_FOUND;
  } else if (!authorize(user, action, institutionId ? { institutionId } : undefined).ok) return NOT_FOUND;
  if (u.record === "enrolment" && u.section === "health") {
    if ((await enrolmentScope(u.recordId!))?.studentStatus !== "active")
      return { ok: false, error: { code: "not_allowed", message: HEALTH_LEFT } };
  }
  const ofFamily = FAMILY_SECTIONS.has(u.section);
  if (u.record === "enrolment" && (ofFamily || CHILD_SECTIONS.has(u.section))) {
    const { studentId, institutionId: at } = (await enrolmentScope(u.recordId!))!;
    const children = ofFamily ? await familyChildren(studentId) : [studentId];
    if (!(await officeHolds(children, at)))
      return { ok: false, error: { code: "not_allowed", message: ofFamily ? FAMILY_ELSEWHERE : HELD_ELSEWHERE } };
  }
  if (u.record === "enrolment" && FEE_SECTIONS.has(u.section)) {
    // F2's switches follow the saves' own scope (decision 12): the fee read scope, every enrolment from approval on (ADR-040)
    if (!(await inCollectionScope(user, u.recordId!))) return NOT_FOUND;
  }
  return recordUnlock(user.id, u);
}
