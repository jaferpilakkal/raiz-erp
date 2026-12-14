"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { bell } from "@/lib/db/bell";
import { readBellTo } from "@/lib/workflows/bell";

/** Opens the page an item is about and marks it read. Only the user's own items are looked through, so a made-up key opens nothing. */
export async function openBellItemAction(key: string): Promise<void> {
  const user = await requireUser();
  const wanted = z.string().safeParse(key);
  const item = wanted.success && (await bell(user)).find((i) => i.key === wanted.data);
  if (item) await readBellTo(user.id, item.at);
  revalidatePath("/", "layout"); // the count, and an item somebody else has done meanwhile
  if (item) redirect(item.href);
}
