import "./setup";
import { readFileSync } from "node:fs";
import { sql } from "drizzle-orm";
import { expect, it } from "vitest";
import { db } from "@/lib/db/client";

// ADR-065: run twice and taken back, so this database never visits the live site (a job starts only once it is committed)
it("the visits that keep the live site awake are scheduled once, however often the file runs", async () => {
  const file = sql.raw(readFileSync("scripts/ops/keep-awake.sql", "utf8"));
  let jobs: unknown;
  await expect(
    db().transaction(async (tx) => {
      await tx.execute(file);
      await tx.execute(file);
      jobs = [...(await tx.execute(sql`select jobname, schedule from cron.job where active order by jobname`))];
      throw new Error("taken back");
    }),
  ).rejects.toThrow("taken back");
  expect(jobs).toEqual([
    { jobname: "keep-awake", schedule: "*/4 * * * *" },
    { jobname: "keep-awake-history", schedule: "30 0 * * *" },
  ]);
});
