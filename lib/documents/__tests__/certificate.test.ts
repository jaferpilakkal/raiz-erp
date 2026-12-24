import { describe, expect, it } from "vitest";
import { buildCertificate, certificateNumber, correctCertificate, type CertificateFacts } from "../certificate";
import { contentHash } from "../letter";
import { renderCertificatePdf } from "../pdf/certificate";

// The drawing's certificate (Y10, fictional): Meera Thomas leaves Raiz Learning Centre at the year's end.
const meera = (over: Partial<CertificateFacts> = {}): CertificateFacts => ({
  institution: { name: "Raiz Learning Centre", logoPath: "logo" },
  studentName: " Meera Thomas ",
  admissionNo: "RZ-2027-031",
  dob: "2020-02-04",
  nationality: "Indian",
  parent: "Anil Thomas",
  joinedOn: "2027-04-01",
  gradeName: "GRADE-2",
  divisionName: "A",
  years: "2027 to 2028",
  leftOn: "2028-03-31",
  reason: "Moving to another city",
  ...over,
});

describe("the leaving certificate (Y10)", () => {
  it("prints the drawn fields, in the drawn order and words", () => {
    expect(buildCertificate(meera(), "RLC-TC-0007")).toEqual({
      institution: { name: "Raiz Learning Centre", logo: "logo" },
      number: "RLC-TC-0007",
      date: "31 March 2028",
      rows: [
        { label: "Name", value: "Meera Thomas" },
        { label: "Admission number", value: "RZ-2027-031" },
        { label: "Date of birth", value: "4 February 2020" },
        { label: "Nationality", value: "Indian" },
        { label: "Parent", value: "Anil Thomas" },
        { label: "Joined", value: "1 April 2027" },
        { label: "Last class", value: "Grade 2 A, 2027 to 2028" },
        { label: "Left on", value: "31 March 2028" },
        { label: "Reason", value: "Moving to another city" },
      ],
    });
  });
  it("numbers with four digits, and more once they are used up (gap 22)", () => {
    expect([certificateNumber("RLC", 7), certificateNumber("RZG", 12345)]).toEqual(["RLC-TC-0007", "RZG-TC-12345"]);
  });
  it("a child without a class shows the grade alone, and what is not on record stays empty", () => {
    const { rows } = buildCertificate(meera({ divisionName: null, nationality: null, parent: null }), "RLC-TC-0007");
    expect(rows.filter((r) => ["Last class", "Nationality", "Parent"].includes(r.label)).map((r) => r.value)).toEqual([
      "",
      "",
      "Grade 2, 2027 to 2028",
    ]);
  });
  it("a correction moves who the child is and nothing else, and one that moves nothing has the same hash", () => {
    const was = buildCertificate(meera(), "RLC-TC-0007");
    // as jsonb gives it back: the keys in another order
    const { rows, number, date, institution } = was;
    const back = { rows: rows.map(({ label, value }) => ({ value, label })), number, date, institution: { logo: institution.logo, name: institution.name } }; // prettier-ignore
    expect(contentHash(back)).not.toBe(contentHash(was));
    expect(contentHash(correctCertificate(back, meera()))).toBe(contentHash(was));
    const now = correctCertificate(was, meera({ studentName: "Meera Anil Thomas", gradeName: "Renamed", reason: "x" }));
    expect(now).toEqual({ ...was, rows: [{ label: "Name", value: "Meera Anil Thomas" }, ...was.rows.slice(1)] });
  });
  it("draws one A4 page, a long reason too", async () => {
    const reason = "The family is moving to another city because of work, and the new school starts before the year ends. ".repeat(9); // prettier-ignore
    const pdf = await renderCertificatePdf(buildCertificate(meera({ reason }), "RLC-TC-0007"), null);
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdf.toString("latin1").match(/\/Type \/Page\b/g)).toHaveLength(1);
  });
});
