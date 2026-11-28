import { describe, expect, it } from "vitest";
import { scan, verdict } from "../autopilot-watchdog.mjs";

// Lines as a session transcript (JSONL) holds them: the take's output sits inside a tool result.
const took = (holder: string) =>
  `{"type":"user","message":{"content":[{"type":"tool_result","content":"take: holder=${holder} until=2026-11-27T12:00:00Z branch=\\n"}]}}\n`;
const turn = `{"type":"assistant","message":{"content":[{"type":"text","text":"Waiting for e2e."}]}}\n`;
const now = Date.parse("2026-11-27T11:00:00Z");
const lease = (holder: string, until = "2026-11-27T12:00:00Z") => ({ holder, until, branch: "claude/x" });

describe("autopilot watchdog", () => {
  it("wakes a run that took the live lease and has not moved for the idle span", () => {
    const t = took("pc-20261127T0914Z") + turn;
    expect(verdict(scan(t), scan(t), lease("pc-20261127T0914Z"), now)).toMatch(/idle for 15 minutes/);
  });

  it("lets a session rest that moved on, released, lost the lease or never took one", () => {
    const t = took("pc-20261127T0914Z") + turn;
    expect(verdict(scan(t), scan(t + turn), lease("pc-20261127T0914Z"), now)).toBeNull(); // a newer turn
    expect(verdict(scan(t), scan(t), lease("pc-20261127T0914Z", "2026-11-27T10:59:00Z"), now)).toBeNull(); // released
    expect(verdict(scan(t), scan(t), lease("pc-20261127T1014Z"), now)).toBeNull(); // another run holds it
    expect(verdict(scan(t), scan(t), null, now)).toBeNull();
    const owner = took("owner-20261127T1100Z") + turn; // the owner's sessions are never woken
    expect(scan(owner).taken.size).toBe(0);
  });

  it("reads only successful takes, not a refused one", () => {
    const refused = `{"content":"held: holder=pc-20261127T0314Z until=2026-11-27T08:21:00Z branch=claude/m12"}\n`;
    expect([...scan(refused + took("cloud-20261127T0935Z")).taken]).toEqual(["cloud-20261127T0935Z"]);
  });

  it("counts a lease won by a supervisor's takeover as taken", () => {
    const t = took("pc-20261128T1511Z").replace("take: ", "takeover: ");
    expect([...scan(t).taken]).toEqual(["pc-20261128T1511Z"]);
  });
});
