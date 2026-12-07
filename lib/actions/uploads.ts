"use server";

import { getUser } from "@/lib/auth";
import { clientIp } from "@/lib/auth/client-ip";
import { UPLOAD_LIMIT } from "@/lib/applications/form-limit";
import { rateLimit } from "@/lib/db/rate-limit";
import { PART_ERROR } from "@/lib/uploads/document";
import { MAX_PART_BYTES } from "@/lib/validators/documents";
import { stagePart } from "@/lib/workflows/uploads";

export type UploadResult = { ok: true; token: string } | { ok: false; message: string };

/**
 * One document file as it is chosen (ADR-038): the parent's form, manual entry and the staff Documents sections. No
 * login for the parent, so a connection's files are limited; signed-in staff are not (one office, one address).
 * The token only names a staged part: each save still authorizes its own record.
 */
export async function uploadPartAction(form: FormData): Promise<UploadResult> {
  const file = form instanceof FormData ? form.get("file") : null;
  if (!(file instanceof File) || !file.size) return { ok: false, message: "Choose a file." };
  if (file.size > MAX_PART_BYTES) return { ok: false, message: PART_ERROR.too_large };
  if (
    !(await getUser()) &&
    !(await rateLimit("upload", await clientIp(), UPLOAD_LIMIT.max, UPLOAD_LIMIT.windowSeconds))
  )
    return { ok: false, message: "Too many files from your connection. Please wait a few minutes and try again." };
  const r = await stagePart(Buffer.from(await file.arrayBuffer()));
  return r.ok ? r : { ok: false, message: r.message };
}
