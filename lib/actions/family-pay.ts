"use server";

// "Continue to Nomod" (P5), from a family's login and from a payment link. The family comes from the session and the
// link from its token; the amounts are worked out again by the workflow, and the figure posted only has to match.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireFamily } from "@/lib/auth/family";
import { openLink } from "@/lib/db/online";
import { siteUrl } from "@/lib/env";
import { startPayment } from "@/lib/workflows/collection/online";
import type { ActionResult } from "./auth";

const refuse = (code: string, message: string): ActionResult => ({ ok: false, error: { code, message } });

const amount = z.coerce.number().int().positive().max(99_999_999);
const familyInput = z.object({ institutionId: z.uuid(), what: z.enum(["month", "all"]), amount });
const CHANGED = "The amount has changed. Look at it again.";

export async function payAction(_prev: ActionResult | undefined, form: FormData): Promise<ActionResult> {
  const family = await requireFamily();
  const parsed = familyInput.safeParse(Object.fromEntries(form));
  if (!parsed.success) return refuse("invalid", CHANGED);
  const site = siteUrl();
  const r = await startPayment({ family }, parsed.data, (id) => ({
    success: `${site}/family/pay/${id}`,
    failure: `${site}/family/fees?pay=failed`,
    cancelled: `${site}/family/fees?pay=cancelled`,
  }));
  if (!r.ok) {
    if (r.code === "changed") revalidatePath("/family", "layout"); // shows today's figures under the sentence
    return refuse(r.code, r.message);
  }
  redirect(r.url);
}

/** Public: the link's token is all the payer has, and all it can do is pay that one child's fees. */
export async function payByLinkAction(
  token: string,
  _prev: ActionResult | undefined,
  form: FormData,
): Promise<ActionResult> {
  const link = typeof token === "string" ? await openLink(token) : null;
  if (!link) return refuse("gone", "This link does not work any more.");
  const parsed = amount.safeParse(form.get("amount"));
  if (!parsed.success) return refuse("invalid", CHANGED);
  const site = siteUrl();
  // Nomod is never told the link: the payer comes back to the payment's own address
  const r = await startPayment(
    { link },
    { institutionId: link.institutionId, what: link.what, amount: parsed.data },
    (id) => {
      const page = `${site}/pay/done/${id}`;
      return { success: page, failure: `${page}?pay=failed`, cancelled: `${page}?pay=cancelled` };
    },
  );
  if (!r.ok) {
    if (r.code === "changed") revalidatePath(`/pay/${token}`);
    return refuse(r.code, r.message);
  }
  redirect(r.url);
}
