import { notFound } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { authorize } from "@/lib/authz";
import { getReview, institutionOf } from "@/lib/db/review";

/** Screen 5's gate: a malformed, unknown or out-of-scope id is a plain 404, the same for all three. */
export async function loadReview(id: string) {
  const user = await requireUser();
  if (!z.uuid().safeParse(id).success) notFound();
  const institutionId = await institutionOf(id);
  if (!institutionId || !authorize(user, "application.review", { institutionId }).ok) notFound();
  const review = await getReview(id);
  if (!review) notFound();
  return { user, review };
}
