import { cache } from "react";
import type { ToneOf } from "@/lib/institutions";
import { db } from "./client";
import { institution } from "./schema";

/** Every institution's colour as Masters keeps it; read once for a page. */
export const institutionTones = cache(async (): Promise<ToneOf> =>
  Object.fromEntries(
    (await db().select({ name: institution.name, tone: institution.tone }).from(institution)).map((i) => [
      i.name,
      i.tone,
    ]),
  ),
);
