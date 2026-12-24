"use server";

// What a signed-in family does. The family comes from the session and the child from a year checked against its scope,
// never from the form; instead of authorize(), `requireFamily`.
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireFamily } from "@/lib/auth/family";
import { familyYear, isOpen } from "@/lib/db/family/children";
import { familyCirculars } from "@/lib/db/family/reads";
import { familyTransport } from "@/lib/db/family/transport";
import { askChangeInput } from "@/lib/validators/families";
import { notComingInput, readAnswer } from "@/lib/validators/reregistration";
import { askLeaveInput } from "@/lib/validators/teachers";
import { pinInput } from "@/lib/validators/transport-places";
import { askTransportInput } from "@/lib/validators/transport-requests";
import { readFamilyCircular } from "@/lib/workflows/family/reads";
import { askChange, takeBackChange } from "@/lib/workflows/family/requests";
import { notComing, reRegister } from "@/lib/workflows/reregistration";
import { chosenFile } from "@/lib/workflows/teachers/files";
import { askLeave, takeBackRequest } from "@/lib/workflows/teachers/requests";
import { placePin } from "@/lib/workflows/transport/pin";
import { askTransport, takeBackTransport } from "@/lib/workflows/transport/requests";
import type { ActionResult } from "./auth";

const refuse = (code: string, message: string) => ({ ok: false, error: { code, message } }) as const;

/** "Ask for a change" on a child's page: the family's contacts, or that child's health. */
export async function askChangeAction(
  enrolmentId: string,
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  const user = await requireFamily();
  const year = await familyYear(user, enrolmentId);
  if (!year) return refuse("not_found", "This child is not available to you.");
  const parsed = askChangeInput.safeParse({
    familyId: user.familyId,
    about: form.get("about"),
    studentId: year.studentId,
    ask: form.get("ask"),
  });
  if (!parsed.success) return refuse("invalid", parsed.error.issues[0]!.message);
  if (!isOpen(year)) return refuse("left", "No change can be asked for a child who has left.");
  const result = await askChange(user.userId, parsed.data);
  if (!result.ok) return result;
  revalidatePath("/family", "layout");
  return { ok: true, message: "Sent to the office." };
}

export async function takeBackChangeAction(requestId: string): Promise<ActionResult> {
  const user = await requireFamily();
  const id = z.uuid().safeParse(requestId);
  if (!id.success) return refuse("not_found", "This request is not available to you.");
  const result = await takeBackChange(user.userId, { familyId: user.familyId, requestId: id.data });
  if (!result.ok) return result;
  revalidatePath("/family", "layout");
  return { ok: true, message: "Taken back." };
}

/**
 * Leave, transport and what goes with them: the signed-in family, and one of its children's years they are at school in.
 * The workflows called with it check no right themselves.
 */
async function atSchool(enrolmentId: unknown) {
  const user = await requireFamily();
  const year = typeof enrolmentId === "string" ? await familyYear(user, enrolmentId) : null;
  if (!year) return refuse("not_found", "This child is not available to you.");
  if (!year.live) return refuse("left", "Nothing can be asked for a child who has left.");
  return { ok: true, user, year } as const;
}

const NO_REQUEST = refuse("not_found", "This request is not available to you.");

/** What a parent's ask answers: every page of theirs reads it again. */
function sent(result: ActionResult, message: string): ActionResult {
  if (!result.ok) return result;
  revalidatePath("/family", "layout");
  return { ok: true, message };
}

/** "Ask for leave" (P6), with the doctor's note beside it. */
export async function askLeaveAction(_prev: ActionResult | undefined, form: FormData): Promise<ActionResult> {
  const at = await atSchool(form.get("enrolmentId"));
  if (!at.ok) return at;
  const parsed = askLeaveInput.safeParse({
    enrolmentId: at.year.enrolmentId,
    length: form.get("length"),
    from: form.get("from") ?? "",
    to: form.get("to") ?? "",
    reason: form.get("reason"),
  });
  if (!parsed.success) return refuse("invalid", parsed.error.issues[0]!.message);
  const file = await chosenFile(form.get("file"));
  return sent(await askLeave(at.user.userId, parsed.data, file), "Sent to the class teacher.");
}

export async function takeBackLeaveAction(enrolmentId: string, requestId: string): Promise<ActionResult> {
  const at = await atSchool(enrolmentId);
  if (!at.ok) return at;
  if (!z.uuid().safeParse(requestId).success) return NO_REQUEST;
  const of = { requestId, enrolmentId: at.year.enrolmentId };
  return sent(await takeBackRequest(at.user.userId, of), "Taken back.");
}

/** "Ask for a change" of transport (P7): to skip, the months ticked; to start or stop, those of the month chosen. */
export async function askTransportAction(
  enrolmentId: string,
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  const at = await atSchool(enrolmentId);
  if (!at.ok) return at;
  const kind = form.get("kind");
  const parsed = askTransportInput.safeParse({
    enrolmentId: at.year.enrolmentId,
    kind,
    months: kind === "skip" ? form.getAll("month").reduce<number>((m, b) => m | (1 << Number(b)), 0) : form.get("months"), // prettier-ignore
    areaId: form.get("areaId"),
    pickupPoint: form.get("pickupPoint"),
    note: form.get("note") ?? "",
  });
  if (!parsed.success) return refuse("invalid", parsed.error.issues[0]!.message);
  return sent(await askTransport(at.user.userId, parsed.data), "Sent to the transport coordinator.");
}

export async function takeBackTransportAction(enrolmentId: string, requestId: string): Promise<ActionResult> {
  const at = await atSchool(enrolmentId);
  if (!at.ok) return at;
  if (!z.uuid().safeParse(requestId).success) return NO_REQUEST;
  const of = { requestId, enrolmentId: at.year.enrolmentId };
  return sent(await takeBackTransport(at.user.userId, of), "Taken back.");
}

/** "Move the pin" (P7). The coordinator verifies what was placed. */
export async function placePinAction(
  enrolmentId: string,
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  const at = await atSchool(enrolmentId);
  if (!at.ok) return at;
  const parsed = pinInput.safeParse({
    enrolmentId: at.year.enrolmentId,
    lat: form.get("lat"),
    lng: form.get("lng"),
  });
  if (!parsed.success) return refuse("invalid", "Click the map to place the pin.");
  // the page's own rule: only for a child who rides, or has asked to
  if (!(await familyTransport(at.year)).canPin) return refuse("not_riding", "This child does not use the bus.");
  return sent(await placePin(at.user.userId, parsed.data), "Pin saved. The school verifies it.");
}

/** Opening a circular (P8): "New" goes for the family. Only one they may read, of a child at school. */
export async function readFamilyCircularAction(circularId: string): Promise<ActionResult> {
  const user = await requireFamily();
  if (!(await familyCirculars(user)).some((c) => c.id === circularId))
    return refuse("not_found", "This circular is not available to you.");
  await readFamilyCircular(user.userId, user.familyId, circularId);
  revalidatePath("/family", "layout");
  return { ok: true };
}

/** "Re-register" (Y4): the page as the parent leaves it, changed or not. */
export async function reRegisterAction(
  enrolmentId: string,
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  const at = await atSchool(enrolmentId);
  if (!at.ok) return at;
  const read = readAnswer(form, at.year.enrolmentId);
  if (!read.ok) return read;
  const photo = read.photo && Buffer.from(await read.photo.arrayBuffer());
  const { emiratesId } = read;
  return sent(await reRegister({ userId: at.user.userId }, read.input, { photo, emiratesId }), "Sent to the school.");
}

/** "Not coming back" (Y3), with the reason. */
export async function notComingAction(
  enrolmentId: string,
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  const at = await atSchool(enrolmentId);
  if (!at.ok) return at;
  const parsed = notComingInput.safeParse({ enrolmentId: at.year.enrolmentId, reason: form.get("reason") });
  if (!parsed.success) return refuse("invalid", parsed.error.issues[0]!.message);
  return sent(await notComing({ userId: at.user.userId }, parsed.data), "Sent to the school.");
}
