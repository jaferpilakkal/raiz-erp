import { describe, expect, it } from "vitest";
import type { AuthUser } from "@/lib/authz";
import { classOn, type ClassInput } from "../classes";
import { appraisalNeeds, startOfDay, teacherNeeds, type ClassNeed } from "../needs";

const DAY = "2027-10-25";
const YEAR = { from: "2027-04-01", to: "2028-03-31" };
const since = startOfDay("2027-10-01");

const teacher = (personId: string, leave?: { long: boolean }) => ({
  personId,
  holdsRole: true,
  leaves: leave ? [{ id: "l1", from: DAY, to: DAY, half: false, longLeave: leave.long }] : [],
});
const room = (input: Partial<ClassInput> = {}, over: Partial<ClassNeed> = {}, day = DAY): ClassNeed => ({
  divisionId: "d",
  gradeId: "g",
  label: "Grade 4 A",
  on: classOn({ year: YEAR, classTeacher: teacher("p"), acting: [], ...input }, day),
  since,
  teacher: "Sara Example",
  waiting: 0,
  askedAt: null,
  ...over,
});
const lines = (c: ClassNeed) => teacherNeeds("i", [c]).map((n) => [n.tag, n.text]);
const asks = (waiting: number) => ({ waiting, askedAt: startOfDay("2027-10-20") });

describe("the coordinator's lines", () => {
  it("says nothing of a class whose teacher is there, requests or not", () => {
    expect(lines(room({}, asks(2)))).toEqual([]);
  });

  it("a class without a teacher: choose one, and answer what waits", () => {
    expect(lines(room({ classTeacher: null }))).toEqual([["No teacher", "Grade 4 A has no class teacher"]]);
    expect(lines(room({ classTeacher: null }, asks(1)))).toEqual([
      ["To answer", "Leave request for Grade 4 A, which has no class teacher"],
      ["No teacher", "Grade 4 A has no class teacher"],
    ]);
    const [, line] = teacherNeeds("i", [room({ classTeacher: null }, asks(1))]);
    expect(line).toMatchObject({ link: "Choose", href: "/divisions?institution=i&grade=g&division=d#division" });
  });

  it("a teacher away today: their requests, new on the day they are away", () => {
    const away = room({ classTeacher: teacher("p", { long: false }) }, { ...asks(2), since: startOfDay(DAY) });
    expect(lines(away)).toEqual([["To answer", "2 leave requests for Grade 4 A, whose teacher is away today"]]);
    expect(teacherNeeds("i", [away])[0]!.at).toEqual(startOfDay(DAY));
  });

  it("a long leave with nobody acting: name one", () => {
    const long = room({ classTeacher: teacher("p", { long: true }) }, asks(1));
    expect(lines(long)).toEqual([
      ["To answer", "Leave request for Grade 4 A, whose teacher is away today"],
      ["To name", "Sara Example is on long leave and nobody acts for Grade 4 A"],
    ]);
    expect(teacherNeeds("i", [long])[1]!.href).toBe("/dashboard/academics?acting=d");
  });

  it("nothing outside the school year, and nothing for a removed class", () => {
    expect(lines(room({ classTeacher: null }, asks(1), "2027-03-31"))).toEqual([]);
    expect(lines(room({ classTeacher: null }, asks(1), "2028-04-01"))).toEqual([]);
    expect(lines(room({}, { ...asks(1), on: undefined }))).toEqual([]);
  });
});

describe("the appraisals to fill in", () => {
  const coordinator: AuthUser = {
    id: "u",
    isActive: true,
    superAdmin: false,
    institutionIds: ["a", "b"],
    grants: ["a", "b"].map((institutionId) => ({ institutionId, role: "academic_coordinator" as const })),
  };
  const of = (name: string, at: string, note: string | null = null) => ({
    id: name,
    name,
    note,
    movedAt: since,
    institutionId: "b", // employed by the other institution
    held: [{ role: "teacher" as const, institutionId: at }],
  });

  it("is a teacher's where they teach, and says when it came back", () => {
    const rows = [of("Ahmed Example", "a"), of("Bilal Example", "b", "Look again")];
    expect(appraisalNeeds(coordinator, rows).map((n) => n.text)).toEqual([
      "Appraisal of Ahmed Example, started by HR",
      "Appraisal of Bilal Example came back to you",
    ]);
    expect(appraisalNeeds(coordinator, rows, "a").map((n) => n.href)).toEqual(["/hr/appraisals/Ahmed Example"]);
  });
});
