"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireFamily } from "@/lib/auth/family";
import { familyBell } from "@/lib/db/family/bell";
import { readFamilyBellTo } from "@/lib/workflows/family/bell";

/** Opens the page an item is about and marks it read. Only the family's own items are looked through. */
export async function openFamilyBellItemAction(key: string): Promise<void> {
  const user = await requireFamily();
  const wanted = z.string().safeParse(key);
  const item = wanted.success && (await familyBell(user)).find((i) => i.key === wanted.data);
  if (item) await readFamilyBellTo(user.userId, user.familyId, item.at);
  revalidatePath("/family", "layout");
  if (item) redirect(item.href);
}
