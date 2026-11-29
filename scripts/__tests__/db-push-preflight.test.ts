import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

// scripts/ops/db-push-preflight.sh with a stub `psql` that answers the two questions it asks (docs/plans/M9.md § M9b).
const SCRIPT = resolve(__dirname, "../ops/db-push-preflight.sh");
const REF = "ajuktuguejaucjmuqvfw"; // "Raiz ERP Production", the workflow's PROD_REF
const STAGING_REF = "stagingstagingstagin";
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
    TARGET: "",
    CONFIRM: REF,
    PROD_REF: REF,
    SUPABASE_DB_URL: URL,
    STAGING_PROJECT_REF: "",
    STAGING_DB_URL: "",
    GITHUB_ENV: "",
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

  it("production is the default target and writes its ref and URL for the later steps", () => {
    const file = join(dir, "env");
    expect(run({ GITHUB_ENV: file })).toMatchObject({ code: 0 });
    expect(readFileSync(file, "utf8")).toBe(`PROJECT_REF=${REF}\nDB_URL=${URL}\n`);
    expect(run({ TARGET: "production" })).toMatchObject({ code: 0 });
  });

  describe("target staging", () => {
    const sUrl = URL.replace(REF, STAGING_REF);
    const staging = { TARGET: "staging", STAGING_PROJECT_REF: STAGING_REF, STAGING_DB_URL: sUrl, CONFIRM: STAGING_REF };

    it("passes with its own ref, secret and typed ref, and hands those on", () => {
      const file = join(dir, "env");
      expect(run({ ...staging, GITHUB_ENV: file })).toMatchObject({ code: 0 });
      expect(readFileSync(file, "utf8")).toBe(`PROJECT_REF=${STAGING_REF}\nDB_URL=${sUrl}\n`);
    });

    it.each([
      ["staging not made yet (no variable)", { STAGING_PROJECT_REF: "", CONFIRM: REF }, "staging does not exist yet"],
      ["no staging secret", { STAGING_DB_URL: "" }, "STAGING_DB_URL secret is not set"],
      ["the production ref typed", { CONFIRM: REF }, "type the project ref"],
      ["the production URL as the staging secret", { STAGING_DB_URL: URL }, "STAGING_DB_URL secret is not for"],
      ["another branch", { GITHUB_REF: "refs/heads/feature" }, "main only"],
    ])("refuses %s", (_, over, why) => {
      const r = run({ ...staging, ...over });
      expect(r.code).toBe(1);
      expect(r.out).toContain(why);
    });

    it.each(["ajuktuguejaucjmuqvfw", "rnnndjssawuvvqotqgte", "cbtmudxrfhymrbzdzpag"])(
      "refuses %s as the staging project (production or off-limits)",
      (ref) => {
        const r = run({
          ...staging,
          STAGING_PROJECT_REF: ref,
          CONFIRM: ref,
          STAGING_DB_URL: `postgresql://postgres.${ref}:pw@h/postgres`,
        });
        expect(r.code).toBe(1);
        expect(r.out).toContain("not staging");
      },
    );

    it("never falls back to production", () => {
      expect(run({ TARGET: "staging", STAGING_PROJECT_REF: "", STAGING_DB_URL: "" }).code).toBe(1);
    });
  });

  it("refuses an unknown target", () => {
    expect(run({ TARGET: "prod" })).toMatchObject({ code: 1 });
  });

  it.each([
    ["another branch", { GITHUB_REF: "refs/heads/feature" }, "main only"],
    ["a wrong confirm", { CONFIRM: "ajuktuguejaucjmuqvfx" }, "type the project ref"],
    ["no confirm", { CONFIRM: "" }, "type the project ref"],
    ["another project's URL", { SUPABASE_DB_URL: URL.replace(REF, "zzzzzzzzzzzzzzzzzzzz") }, "not for project"],
    ["a first push into a database with tables", { HISTORY: "f", TABLES: "3" }, "nothing pushed"],
  ])("refuses %s", (_, over, why) => {
    const r = run(over);
    expect(r.code).toBe(1);
    expect(r.out).toContain(why);
    expect(r.out).not.toContain(":pw@"); // never prints the secret
  });
});
