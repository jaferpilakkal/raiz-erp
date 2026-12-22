import { asc, inArray } from "drizzle-orm";
import type { Tx } from "@/lib/db/client";
import { bus } from "@/lib/db/schema";

/** In id order, so two saves over the same buses cannot deadlock (decision 8). */
export const lockBuses = (tx: Tx, ids: string[]) =>
  tx.select({ id: bus.id }).from(bus).where(inArray(bus.id, ids)).orderBy(asc(bus.id)).for("no key update");
