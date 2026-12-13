// Trial branch only, never merged: the wireframe's two months in the seeded institutions' books, for the pictures.
import "./setup";
import { sql } from "drizzle-orm";
import { it } from "vitest";
import { db } from "@/lib/db/client";
import { ADMIN } from "./books";
import { fictionalMonth } from "./fictional-month";
import { JUNIOR } from "./forms";

const RG = "11111111-1111-4111-8111-111111111111";
const RLC = "22222222-2222-4222-8222-222222222222";
it.runIf(process.env.PICTURES_TODAY)(
  "seeds the books for the pictures",
  async () => {
    await db().transaction(async (tx) => {
      await tx.execute(sql`set local session_replication_role = replica`);
      await tx.execute(sql`insert into institution_program (institution_id, program_id) values (${RG}, ${JUNIOR}) on conflict do nothing`); // prettier-ignore
      await tx.execute(sql`update institution set trn = coalesce(trn, '100000000000003')`);
    });
    await fictionalMonth(ADMIN, RLC, RG);
  },
  300_000,
);
