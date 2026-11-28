// The autopilot's watchdog (docs/workflow.md §11): an async Stop hook (`asyncRewake` in .claude/settings.json) that
// wakes a run left idle while it holds the lease. On 27 Nov 2026 two runs ended a turn with nothing left to wake them
// (a skill's "final reply"; a wait loop that could not end because the PC has no `jq`) and sat on the lease, so the
// next runs stood still. Exit 2 wakes the session with the message on stderr; anything else lets it rest.
import { readFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { format, live, readLease } from "./lease.mjs";

export const IDLE_MINUTES = 15;

/** The runner holders this session took (`take: holder=…` or `takeover: holder=…`) and its assistant turns. */
export function scan(transcript) {
  const taken = new Set([...transcript.matchAll(/take(?:over)?: holder=((?:pc|cloud)-\S+?) /g)].map((m) => m[1]));
  return { taken, turns: transcript.split('"type":"assistant"').length - 1 };
}

/** The wake-up message, or null when the session moved on, never held the lease, or no longer holds it. */
export function verdict(before, after, lease, now = Date.now()) {
  if (after.turns !== before.turns || !live(lease, now) || !after.taken.has(lease.holder)) return null;
  return [
    `Autopilot watchdog: this run has been idle for ${IDLE_MINUTES} minutes while it holds the lease`,
    `(${format(lease)}) and nothing woke it. Check what you were waiting for directly (for CI: gh pr checks <n>), not`,
    "through the task that waits for it: a background wait whose command fails (jq: command not found) loops for",
    "ever. Then carry on with docs/workflow.md §11. If a task you started is still alive and progressing (read its",
    "output), wait for it again. If only the owner can unblock you, tell them on WhatsApp (§11 Problems), record it in",
    "docs/status.md, release the lease and end the run.",
  ].join(" ");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { transcript_path: path, cwd } = JSON.parse(readFileSync(0, "utf8"));
    const before = scan(readFileSync(path, "utf8"));
    if (before.taken.size > 0) {
      await sleep(IDLE_MINUTES * 60_000);
      const after = scan(readFileSync(path, "utf8"));
      const why = after.turns === before.turns && verdict(before, after, readLease(cwd || process.cwd()).lease);
      if (why) {
        process.stderr.write(why);
        process.exit(2);
      }
    }
  } catch {
    // A broken watchdog must never trap a session: the lease still expires by itself.
  }
}
