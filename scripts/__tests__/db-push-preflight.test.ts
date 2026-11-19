import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

// scripts/ops/db-push-preflight.sh with a stub `psql` that answers the two questions it asks (docs/plans/M9.md § M9b).
const SCRIPT = resolve(__dirname, "../ops/db-push-preflight.sh");
const REF = "abcdefghijklmnopqrst";
const URL = `postgresql://postgres.${REF}:pw@aws-0-ap-south-1.pooler.supabase.com:5432/postgres`;

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "preflight-"));
  // history: "t" or "f"; tables: the count in public
  writeFileSync(
    join(dir, "psql"),
    '#!/usr/bin/env bash\ncase "$*" in *schema_migrations*) echo "$HISTORY";; *pg_tables*) echo "$TABLES";; esac\n',
  );
  chmodSync(join(dir, "psql"), 0o755);
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const run = (over: Record<string, string>) => {
  const env = {
    ...process.env,
    PATH: `${dir}${delimiter}${process.env.PATH}`,
    GITHUB_REF: "refs/heads/main",
    CONFIRM: REF,
    PROJECT_REF: REF,
    DB_URL: URL,
    HISTORY: "t",
    TABLES: "25",
    ...over,
  };
  const r = spawnSync("bash", [SCRIPT], { env, encoding: "utf8" });
  return { code: r.status, out: r.stdout + r.stderr };
};

// each case starts bash, which on Windows under a full parallel run can take longer than the 5 s default
describe("db-push preflight", { timeout: 20_000 }, () => {
  it("passes on main with the typed ref, the project's URL and a migrated database", () => {
    expect(run({})).toMatchObject({ code: 0 });
  });

  it("passes a first push into an empty database", () => {
    expect(run({ HISTORY: "f", TABLES: "0" })).toMatchObject({ code: 0 });
  });

  it.each([
    ["another branch", { GITHUB_REF: "refs/heads/feature" }, "main only"],
    ["a wrong confirm", { CONFIRM: "ajuktuguejaucjmuqvfx" }, "type the project ref"],
    ["no confirm", { CONFIRM: "" }, "type the project ref"],
    ["another project's URL", { DB_URL: URL.replace(REF, "zzzzzzzzzzzzzzzzzzzz") }, "not for project"],
    ["a first push into a database with tables", { HISTORY: "f", TABLES: "3" }, "nothing pushed"],
  ])("refuses %s", (_, over, why) => {
    const r = run(over);
    expect(r.code).toBe(1);
    expect(r.out).toContain(why);
    expect(r.out).not.toContain(":pw@"); // never prints the secret
  });
});
