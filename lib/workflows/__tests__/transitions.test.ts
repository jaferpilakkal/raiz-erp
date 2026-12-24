import { describe, expect, it } from "vitest";
import {
  APPLICATION_MOVES,
  canMove,
  choosableFrom,
  ENROLMENT_MOVES,
  fromsOf,
  OPEN_STATUSES,
  statusChoices,
  STUDENT_MOVES,
} from "@/lib/workflows/transitions";

// Written out independently of the module, from docs/data-model.md §4 and requirements §3.
const ALLOWED = {
  application: [
    "submitted>needs_info",
    "submitted>approved",
    "submitted>rejected",
    "needs_info>submitted",
    "needs_info>approved",
    "needs_info>rejected",
  ],
  enrolment: [
    "approved>enrolled",
    "approved>withdrawn",
    "approved>completed", // the night the year ends (stage 5, gap 16), never a status choice
    "enrolled>approved", // a grade correction only (ADR-023), never a status choice
    "enrolled>completed",
    "enrolled>withdrawn",
    "withdrawn>approved", // back in the same year (C3)
  ],
  student: ["active>withdrawn", "active>alumni", "withdrawn>active", "alumni>active"],
};
const MACHINES = { application: APPLICATION_MOVES, enrolment: ENROLMENT_MOVES, student: STUDENT_MOVES };

describe("state machines (data-model §4), every pair", () => {
  for (const [name, moves] of Object.entries(MACHINES)) {
    const states = Object.keys(moves) as (keyof typeof moves)[];
    for (const from of states)
      for (const to of states) {
        const allowed = ALLOWED[name as keyof typeof ALLOWED].includes(`${String(from)}>${String(to)}`);
        it(`${name}: ${String(from)} → ${String(to)} is ${allowed ? "allowed" : "refused"}`, () => {
          expect(canMove(moves as Record<string, readonly string[]>, String(from), String(to))).toBe(allowed);
        });
      }
  }

  it("covers every status of each enum", () => {
    expect(Object.keys(APPLICATION_MOVES).sort()).toEqual(["approved", "needs_info", "rejected", "submitted"]);
    expect(Object.keys(ENROLMENT_MOVES).sort()).toEqual(["approved", "completed", "enrolled", "withdrawn"]);
    expect(Object.keys(STUDENT_MOVES).sort()).toEqual(["active", "alumni", "withdrawn"]);
  });

  it("fromsOf gives the WHERE clause of a status update", () => {
    expect(fromsOf(APPLICATION_MOVES, "needs_info")).toEqual(["submitted"]);
    expect(fromsOf(APPLICATION_MOVES, "submitted")).toEqual(["needs_info"]);
    expect(fromsOf(APPLICATION_MOVES, "rejected").sort()).toEqual(["needs_info", "submitted"]);
    expect(fromsOf(ENROLMENT_MOVES, "enrolled")).toEqual(["approved"]);
    expect(fromsOf(ENROLMENT_MOVES, "approved").sort()).toEqual(["enrolled", "withdrawn"]);
  });

  it("open forms are the ones that can still be decided", () => {
    expect([...OPEN_STATUSES].sort()).toEqual(fromsOf(APPLICATION_MOVES, "approved").sort());
  });
});

describe("Change status (screen 12)", () => {
  it("offers only the moves a person makes: never Enrolled (allocation), Approved only to a child who left (C3)", () => {
    expect(statusChoices("approved")).toEqual(["withdrawn"]);
    expect(statusChoices("enrolled")).toEqual(["completed", "withdrawn"]);
    expect(statusChoices("completed")).toEqual([]);
    expect(statusChoices("withdrawn")).toEqual(["approved"]);
    // and the server takes no other: a child without a class is completed by the year's end alone
    expect(choosableFrom("completed")).toEqual(["enrolled"]);
    expect(choosableFrom("withdrawn").sort()).toEqual(["approved", "enrolled"]);
    expect(choosableFrom("approved")).toEqual(["withdrawn"]);
  });
});
