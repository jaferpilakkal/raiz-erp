"use server";

import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { authorize, type Action } from "@/lib/authz";
import { divisionInstitution } from "@/lib/db/divisions";
import { institutionOf } from "@/lib/db/review";
import { unlockRecord } from "@/lib/db/schema";
import { collectionScope } from "@/lib/db/collection";
import { db } from "@/lib/db/client";
import { enrolment } from "@/lib/db/schema";
import { enrolmentScope } from "@/lib/db/students";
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
  { scope: ((id: string) => Promise<string | null>) | null; sections: Record<string, Action> }
> = {
  // screen 5 (saveSectionAction, savePhotoAction, saveConfirmAction, after approval correctAction) and its Fees tab
  // (saveFeesAction, saveDiscountAction)
  application: {
    scope: institutionOf,
    sections: {
      photo: details,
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
  // screen 12 (saveRecordAction, savePhotoAction, moveDivisionAction) and F2 (feeLinesAction, discountAction)
  enrolment: {
    scope: async (id) => (await enrolmentScope(id))?.institutionId ?? null,
    sections: {
      photo: student,
      student,
      father: student,
      mother: student,
      school: student,
      division: "enrolment.allocate",
      fee_lines: "fee.adjust", // F2 (feeLinesAction)
      discounts: "fee.adjust", // F2 (discountAction)
    },
  },
  // screen 8 (saveDivisionAction)
  division: { scope: divisionInstitution, sections: { division: "division.manage" } },
  // the masters pages (lib/actions/masters.ts)
  masters: {
    scope: null,
    sections: {
      institution: "masters.manage",
      receipts: "masters.manage", // screen 10's Receipts box (saveReceiptSettingsAction)
      programs: "masters.manage",
      grades: "masters.manage",
      years: "masters.manage",
      staff_members: "masters.manage",
      staff_access: "staffAccess.manage",
      fees: "masters.manage",
      fee_type: "masters.manage",
      transport: "masters.manage",
    },
  },
};

const FEE_SECTIONS = new Set(["fee_lines", "discounts"]);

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
  const institutionId = rule.scope && u.recordId ? await rule.scope(u.recordId) : null;
  if (rule.scope && !institutionId) return NOT_FOUND;
  if (!authorize(user, action, institutionId ? { institutionId } : undefined).ok) return NOT_FOUND;
  if (u.record === "enrolment" && FEE_SECTIONS.has(u.section)) {
    // F2's switches follow the saves' own scope (decision 12): an officer only while no division is given
    const scope = collectionScope(user);
    const [row] = scope
      ? await db()
          .select({ id: enrolment.id })
          .from(enrolment)
          .where(and(scope, eq(enrolment.id, u.recordId!)))
      : [];
    if (!row) return NOT_FOUND;
  }
  return recordUnlock(user.id, u);
}
