import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ENV_KEYS } from "../../lib/env";

// Names that are not app variables: a GitHub secret and Supabase CLI config references.
const EXTERNAL = new Set([
  "SUPABASE_DB_URL",
  "SUPABASE_AUTH_EXTERNAL_APPLE_SECRET",
  "SUPABASE_AUTH_SMS_TWILIO_AUTH_TOKEN",
]);
// The GitHub secret keeps its old name, but only workflows and docs may mention it: code, scripts and tests read
// SUPABASE_SECRET_KEY (a script still reading the old name broke the backup in PR 17's first draft).
const GITHUB_SECRET = { name: "SUPABASE_SERVICE_ROLE_KEY", where: /^(\.github\/workflows\/|docs\/)/ };
// History and plans keep the names they were written with.
const SKIP = /^(docs\/(journal|handoff)\.md|docs\/plans\/|\.claude\/|scripts\/__tests__\/env-names\.test\.ts)/;

const files = execSync("git ls-files", { encoding: "utf8" })
  .split("\n")
  .filter((f) => f && !SKIP.test(f));

describe("environment variable names", () => {
  it("every SUPABASE_* name in the repo is an app variable or a known external name", () => {
    const stray: string[] = [];
    for (const f of files) {
      let text: string;
      try {
        text = readFileSync(f, "utf8");
      } catch {
        continue;
      }
      for (const name of new Set(text.match(/\bSUPABASE_[A-Z_]+\b/g) ?? [])) {
        const okSecret = name === GITHUB_SECRET.name && GITHUB_SECRET.where.test(f);
        if (!ENV_KEYS.includes(name) && !EXTERNAL.has(name) && !okSecret) stray.push(`${f}: ${name}`);
      }
    }
    expect(stray).toEqual([]);
  });

  it("the go-live runbook lists every variable the app reads", () => {
    const runbook = readFileSync("docs/runbooks/go-live.md", "utf8");
    expect(ENV_KEYS.filter((k) => !runbook.includes(`\`${k}\``))).toEqual([]);
  });
});
