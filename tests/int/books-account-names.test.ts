import "./setup";
import { readdirSync, readFileSync } from "node:fs";
import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/lib/db/client";

// The accounts an institution already has take the new words (the owner, 2 Jan 2027).
const DIR = "supabase/migrations";
const migration = readFileSync(`${DIR}/${readdirSync(DIR).find((f) => f.endsWith("_accounts_names.sql"))}`, "utf8");

describe("the migration of the account names", () => {
  it("renames the built-in accounts, but never onto a name the institution already uses", async () => {
    const back = new Error("roll back");
    await expect(
      db().transaction(async (tx) => {
        await tx.execute(sql`update book_account set name = 'To check' where key = 'to_check'`);
        await tx.execute(sql`update book_account set name = 'Bills owed' where key = 'bills'`);
        // one institution has given another account the new name
        await tx.execute(sql`update book_account set name = 'Bills payable' where key = 'prepaid'
          and institution_id = (select min(id::text)::uuid from institution)`);
        await tx.execute(sql.raw(migration));
        const rows = await tx.execute<{ key: string; name: string; first: boolean }>(
          sql`select key, name, institution_id = (select min(id::text)::uuid from institution) as first
              from book_account where key in ('to_check', 'bills')`,
        );
        for (const r of rows)
          expect(r.name).toBe(r.key === "to_check" ? "Unmatched" : r.first ? "Bills owed" : "Bills payable");
        expect(rows.length).toBe(4);
        throw back;
      }),
    ).rejects.toBe(back);
  });
});
