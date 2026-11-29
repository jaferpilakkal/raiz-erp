import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { isProductionDeploy, type StatusEvent } from "../smoke-trigger";

// The production filter of .github/workflows/smoke.yml (Codex, PR #27): Vercel's "Vercel" status, success, on main.
const SCRIPT = resolve(__dirname, "../smoke-trigger.ts");
const WORKFLOW = readFileSync(resolve(__dirname, "../../.github/workflows/smoke.yml"), "utf8");
const production: StatusEvent = { context: "Vercel", state: "success", branches: [{ name: "main" }] };

describe("smoke test trigger", () => {
  it("a finished production deploy runs the check", () => {
    expect(isProductionDeploy(production)).toBe(true);
    expect(isProductionDeploy({ ...production, branches: [{ name: "claude/x" }, { name: "main" }] })).toBe(true);
  });

  it.each<[string, StatusEvent]>([
    ["a preview on a PR branch", { ...production, branches: [{ name: "claude/smoke-trigger" }] }],
    ["a deploy still running", { ...production, state: "pending" }],
    ["a failed deploy", { ...production, state: "failure" }],
    ["an errored deploy", { ...production, state: "error" }],
    ["another service's status", { ...production, context: "ci/check" }],
    ["a status with no branches", { context: "Vercel", state: "success" }],
  ])("%s does not", (_, event) => {
    expect(isProductionDeploy(event)).toBe(false);
  });

  it("run as the workflow runs it: prints true for production and for a manual run, false for a preview", () => {
    const dir = mkdtempSync(join(tmpdir(), "smoke-"));
    try {
      const run = (name: string, event: StatusEvent) => {
        writeFileSync(join(dir, "event.json"), JSON.stringify(event));
        const env = { ...process.env, GITHUB_EVENT_NAME: name, GITHUB_EVENT_PATH: join(dir, "event.json") };
        return spawnSync(process.execPath, [SCRIPT], { env, encoding: "utf8" }).stdout.trim();
      };
      expect(run("status", production)).toBe("true");
      expect(run("status", { ...production, branches: [{ name: "claude/x" }] })).toBe("false");
      expect(run("workflow_dispatch", {})).toBe("true");
      const env = { ...process.env, GITHUB_EVENT_NAME: "status", GITHUB_EVENT_PATH: join(dir, "missing.json") };
      expect(spawnSync(process.execPath, [SCRIPT], { env }).status).not.toBe(0); // the workflow step fails, not skips
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("the workflow asks the script and checks the site only on its yes", () => {
    expect(WORKFLOW).toContain("node scripts/smoke-trigger.ts");
    expect(WORKFLOW).toMatch(/name: Public pages return 200\s+if: steps\.gate\.outputs\.run == 'true'/);
  });

  it("the workflow also checks fee collection: sign-in page for the page, 401 (never a 500) for the CSV routes", () => {
    expect(WORKFLOW).toMatch(
      /name: Fee collection answers a signed-out visitor\s+if: steps\.gate\.outputs\.run == 'true'/,
    );
    expect(WORKFLOW).toContain("$PROD_URL/fee-collection");
    expect(WORKFLOW).toContain('"200 "*/login*');
    expect(WORKFLOW).toContain("/api/fee-collection/export /api/fee-collection/payments/export");
    expect(WORKFLOW).toContain('[ "$code" = 401 ]');
    expect(WORKFLOW).not.toMatch(/secrets\./); // no credentials
  });

  it("those routes exist and refuse a signed-out visitor with 401 before anything else", () => {
    for (const path of ["app/api/fee-collection/export", "app/api/fee-collection/payments/export"]) {
      const route = readFileSync(resolve(__dirname, "../..", path, "route.ts"), "utf8");
      expect(route).toMatch(
        /const user = await getUser\(\);\s+if \(!user\) return new NextResponse\(null, \{ status: 401 \}\)/,
      );
    }
    const layout = readFileSync(resolve(__dirname, "../../app/(staff)/layout.tsx"), "utf8");
    expect(layout).toContain("requireUser()"); // which redirects to /login
  });
});
