import { describe, expect, it } from "vitest";
import { forText } from "../circulars";

const grades = (...names: string[]) => names.map((grade) => ({ grade, division: null }));

describe("whom a circular is for", () => {
  it("is everyone or all teachers when no grade or class is named", () => {
    expect(forText("parents", [])).toBe("Everyone");
    expect(forText("teachers", [])).toBe("All teachers");
  });

  it("says a run of three or more grades as from and to, else lists them", () => {
    expect(forText("parents", grades("GRADE-4"))).toBe("Grade 4");
    expect(forText("parents", grades("GRADE-1", "GRADE-2"))).toBe("Grades 1 and 2");
    expect(forText("parents", grades("GRADE-1", "GRADE-2", "GRADE-3", "GRADE-4", "GRADE-5"))).toBe("Grades 1 to 5");
    expect(forText("parents", grades("GRADE-1", "GRADE-3", "GRADE-5"))).toBe("Grades 1, 3 and 5");
    expect(forText("parents", grades("KG-1", "KG-2"))).toBe("KG 1 and KG 2");
    expect(forText("parents", grades("PRE-KG", "KG-1", "KG-2"))).toBe("Pre-KG, KG 1 and KG 2");
  });

  it("names classes, after any whole grades", () => {
    const classes = [
      { grade: "GRADE-2", division: "A" },
      { grade: "GRADE-3", division: "B" },
    ];
    expect(forText("parents", classes)).toBe("Grade 2 A, Grade 3 B");
    expect(forText("parents", [...grades("GRADE-1"), ...classes])).toBe("Grade 1, Grade 2 A, Grade 3 B");
  });
});
