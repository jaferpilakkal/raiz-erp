// `pnpm branch <name>`: a new branch cut from the latest origin/main, never from a stale local main.
import { execFileSync } from "node:child_process";

const name = process.argv[2];
if (!name) {
  console.error("Usage: pnpm branch <branch-name>");
  process.exit(1);
}
execFileSync("git", ["fetch", "origin", "main"], { stdio: "inherit" });
execFileSync("git", ["switch", "-c", name, "--no-track", "origin/main"], { stdio: "inherit" });
