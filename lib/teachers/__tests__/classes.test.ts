import { describe, expect, it } from "vitest";
import { classOn, teacherStatus, type ClassInput, type ClassTeacher, type TeacherLeave } from "@/lib/teachers/classes";

const year = { from: "2027-04-01", to: "2028-03-31" };
const leave = (over: Partial<TeacherLeave> = {}): TeacherLeave => ({
  id: "leave",
  from: "2027-10-04",
  to: "2027-10-22",
  half: false,
  longLeave: false,
  ...over,
});
const long = leave({ longLeave: true });
const oneDay = leave({ from: "2027-10-04", to: "2027-10-04" });
const teacher = (personId: string, leaves: TeacherLeave[] = [], holdsRole = true): ClassTeacher => ({
  personId,
  leaves,
  holdsRole,
});
const division = (classTeacher: ClassTeacher | null, acting: ClassInput["acting"] = []): ClassInput => ({
  year,
  classTeacher,
  acting,
});
const actingFor = (who: ClassTeacher, leaveId = "leave") => [{ leaveId, teacher: who }];
const own = { open: true, teacher: "mariam", acting: false, coordinator: false, needsActing: false };
const nobody = { open: true, teacher: null, acting: false, coordinator: true, needsActing: false };
const noor = { ...own, teacher: "noor", acting: true };

describe("classOn", () => {
  it("is the class teacher's", () => {
    expect(classOn(division(teacher("mariam")), "2027-10-04")).toEqual(own);
  });

  it("is the acting teacher's while a long leave covers the day, and comes back the day after", () => {
    const d = division(teacher("mariam", [long]), actingFor(teacher("noor")));
    expect(classOn(d, "2027-10-03")).toEqual(own);
    expect(classOn(d, "2027-10-04")).toEqual(noor);
    expect(classOn(d, "2027-10-22")).toEqual(noor);
    expect(classOn(d, "2027-10-23")).toEqual(own);
  });

  it("has no teacher on a long leave with nobody named for it", () => {
    const d = division(teacher("mariam", [long]), actingFor(teacher("noor"), "another leave"));
    expect(classOn(d, "2027-10-04")).toEqual({ ...nobody, needsActing: true });
  });

  it("stays with a teacher away a full day, and the coordinator has it too", () => {
    expect(classOn(division(teacher("mariam", [oneDay])), "2027-10-04")).toEqual({ ...own, coordinator: true });
    expect(classOn(division(teacher("mariam", [oneDay])), "2027-10-05")).toEqual(own);
  });

  it("hands nothing over on a half day", () => {
    expect(classOn(division(teacher("mariam", [{ ...oneDay, half: true }])), "2027-10-04")).toEqual(own);
  });

  it("ignores a removed leave, and its acting place with it", () => {
    const d = division(teacher("mariam", [{ ...long, removed: true }]), actingFor(teacher("noor")));
    expect(classOn(d, "2027-10-04")).toEqual(own);
  });

  it("is still acted for by a teacher with a class of their own", () => {
    // Nothing in the input says so: the rule does not ask.
    const d = division(teacher("mariam", [long]), actingFor(teacher("noor")));
    expect(classOn(d, "2027-10-04")).toEqual(noor);
  });

  it("goes to the coordinator too when the acting teacher is away a full day", () => {
    const d = division(teacher("mariam", [long]), actingFor(teacher("noor", [{ ...oneDay, id: "noor's" }])));
    expect(classOn(d, "2027-10-04")).toEqual({ ...noor, coordinator: true });
  });

  it("is nobody's when the acting teacher lost the role", () => {
    const d = division(teacher("mariam", [long]), actingFor(teacher("noor", [], false)));
    expect(classOn(d, "2027-10-04")).toEqual({ ...nobody, needsActing: true });
  });

  it("is nobody's without a teacher, or with one who does not hold the role", () => {
    expect(classOn(division(null), "2027-10-04")).toEqual(nobody);
    expect(classOn(division(teacher("mariam", [], false)), "2027-10-04")).toEqual(nobody);
    const onLeave = division(teacher("mariam", [long], false), actingFor(teacher("noor")));
    expect(classOn(onLeave, "2027-10-04")).toEqual(nobody);
  });

  it("is open only on the days of its own school year", () => {
    const d = division(teacher("mariam"));
    const shut = { ...nobody, open: false, coordinator: false };
    expect(classOn(d, "2027-03-31")).toEqual(shut);
    expect(classOn(d, "2027-04-01")).toEqual(own);
    expect(classOn(d, "2028-03-31")).toEqual(own);
    expect(classOn(d, "2028-04-01")).toEqual(shut);
    expect(classOn(division(null), "2028-04-01")).toEqual(shut);
  });
});

describe("teacherStatus", () => {
  it("says On long leave from the first day to the last", () => {
    expect(teacherStatus([long], "2027-10-03")).toBe("Active");
    expect(teacherStatus([long], "2027-10-04")).toBe("On long leave");
    expect(teacherStatus([long], "2027-10-22")).toBe("On long leave");
    expect(teacherStatus([long], "2027-10-23")).toBe("Active");
  });

  it("says Away today on the day of a shorter leave, a half day too", () => {
    for (const l of [oneDay, { ...oneDay, half: true }]) {
      expect(teacherStatus([l], "2027-10-03")).toBe("Active");
      expect(teacherStatus([l], "2027-10-04")).toBe("Away today");
      expect(teacherStatus([l], "2027-10-05")).toBe("Active");
    }
  });

  it("puts the long leave first, and ignores a removed one", () => {
    expect(teacherStatus([oneDay, long], "2027-10-04")).toBe("On long leave");
    expect(teacherStatus([{ ...long, removed: true }], "2027-10-04")).toBe("Active");
  });
});
