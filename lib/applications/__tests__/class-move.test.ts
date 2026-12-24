import { describe, expect, it } from "vitest";
import { cameFrom, countMoves, type MovingChild } from "../class-move";

// Y7: a class of Grade 2 goes to one of Grade 3.
const G2 = { gradeId: "g2", grade: "GRADE-2" };
const G3 = { gradeId: "g3", grade: "GRADE-3" };
const child = (over: Partial<MovingChild> = {}): MovingChild => ({
  ...G2,
  next: G3,
  answer: null,
  waits: false,
  ...over,
});
const placed = (at: { gradeId: string; grade: string }, divisionId: string | null = null) => ({
  answer: "re_register" as const,
  place: { ...at, divisionId },
});
const lines = (children: MovingChild[], to = G3) => countMoves(children, to).map((l) => [l.label, l.count]);

describe("Move a whole class (Y7)", () => {
  it("counts every child once, those who move first", () => {
    const children = [
      child({ answer: "not_coming_back" }),
      child({ next: G2 }),
      ...Array.from({ length: 3 }, () => child()),
      child({ answer: "re_register", waits: true }),
      child({ answer: "re_register" }),
      child(placed(G3, "a class")),
      ...Array.from({ length: 17 }, () => child(placed(G3))),
    ];
    expect(lines(children)).toEqual([
      ["Approved for Grade 3: they move now", 17],
      ["Has a class already", 1],
      ["Answered, not approved yet", 1],
      ["Form rejected", 1],
      ["Not answered yet", 3],
      ["Stays in Grade 2", 1],
      ["Not coming back", 1],
    ]);
  });

  it("moves only those who stay into a class of the same grade", () => {
    const stays = child({ next: G2, ...placed(G2) });
    // the last one was marked to stay, and the office approved them for the next grade
    expect(lines([stays, child(placed(G3)), child(), child({ next: G2, ...placed(G3) })], G2)).toEqual([
      ["Approved for Grade 2: they move now", 1],
      ["Goes to Grade 3", 3],
    ]);
  });

  it("says so when nobody moves yet, and when a child finishes or has no next grade", () => {
    expect(lines([child({ next: null }), child({ next: undefined })])).toEqual([
      ["Approved for Grade 3: they move now", 0],
      ["Finishes", 1],
      ["Next grade not set", 1],
    ]);
  });
});

describe("From (Y7)", () => {
  const from = (division: string | null, stays = false) => ({ grade: "GRADE-1", division, stays });
  it("names the classes, the largest first, and who stays", () => {
    expect(cameFrom([from("B"), from("A"), from("A"), { grade: "GRADE-2", division: "A", stays: true }])).toBe(
      "Grade 1 A, Grade 1 B, and 1 who stays",
    );
    expect(cameFrom([from("A", true), from("B", true)])).toBe("2 who stay");
    expect(cameFrom([from(null)])).toBe("Grade 1");
    expect(cameFrom([])).toBeNull();
  });
});
