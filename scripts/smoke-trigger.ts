// Is this GitHub event a finished production deploy? .github/workflows/smoke.yml asks before checking the live site.
// Usage: node scripts/smoke-trigger.ts  (reads $GITHUB_EVENT_NAME and $GITHUB_EVENT_PATH) → prints true | false
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export type StatusEvent = { context?: string; state?: string; branches?: { name?: string }[] };

/**
 * Vercel reports every deploy here as a commit status named "Vercel", not as a GitHub deployment. A success on a
 * commit that is on main is production (Auto-merge's merge commit); previews post the same status on PR commits, which
 * are not on main, and "pending", "failure" or "error" are not a finished deploy.
 */
export const isProductionDeploy = (e: StatusEvent) =>
  e.context === "Vercel" && e.state === "success" && (e.branches ?? []).some((b) => b.name === "main");

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const manual = process.env.GITHUB_EVENT_NAME === "workflow_dispatch"; // a person asked for the check: always run
  const event: StatusEvent = manual ? {} : JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH ?? "", "utf8"));
  console.log(manual || isProductionDeploy(event) ? "true" : "false");
}
