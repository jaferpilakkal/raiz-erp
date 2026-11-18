import jsQR from "jsqr";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { buildIdCard, buildOtCard, qrPng, type CardFacts } from "../cards";
import { renderCardsPdf } from "../pdf/cards";

// Wireframe screen 9 (fictional): Aisha, GRADE-7 · 7-A at Raiz Learning Centre.
const facts = (over: Partial<CardFacts> = {}): CardFacts => ({
  institutionName: "Raiz Learning Centre",
  yearLabel: "2027-2028",
  admissionNo: "RZ-2024-118",
  studentName: " Aisha Rahman ",
  photoPath: "students/s/photo-0123456789ab.jpg",
  gradeName: "GRADE-7",
  divisionName: "7-A",
  guardians: [
    { relation: "mother", fullName: "Mariam Rahman" },
    { relation: "father", fullName: "Khalid Rahman" },
  ],
  areaName: "Baniyas",
  ...over,
});

describe("ID card (requirements §4.9)", () => {
  it("prints institution · year, photo, name, admission no., grade · division, the QR and the return line", () => {
    expect(buildIdCard(facts())).toEqual({
      header: "Raiz Learning Centre · 2027–2028",
      photo: "students/s/photo-0123456789ab.jpg",
      rows: [
        { label: "Name", value: "Aisha Rahman" },
        { label: "Admission no.", value: "RZ-2024-118" },
        { label: "Grade · division", value: "GRADE-7 · 7-A" },
      ],
      qr: "RZ-2024-118",
      footer: "If found, return to the school office",
    });
  });

  it("keeps a null photo, which prints the placeholder", () => {
    expect(buildIdCard(facts({ photoPath: null })).photo).toBeNull();
  });
});

describe("OT card (requirements §4.9)", () => {
  it("shows exactly the five fields: student name, class, parent name, area and the QR", () => {
    const card = buildOtCard(facts());
    expect(card).toEqual({
      header: "Parent card · Raiz Learning Centre · 2027–2028",
      rows: [
        { label: "Student", value: "Aisha Rahman" },
        { label: "Class", value: "GRADE-7 · 7-A" },
        { label: "Parent", value: "Khalid Rahman" },
        { label: "Area", value: "Baniyas" },
      ],
      qr: "RZ-2024-118",
      footer: "Present at pickup",
    });
    expect("photo" in card).toBe(false);
  });

  it("names the father, else the mother, else nobody", () => {
    const parent = (g: CardFacts["guardians"]) => buildOtCard(facts({ guardians: g })).rows[2].value;
    expect(parent([{ relation: "mother", fullName: "Mariam Rahman" }])).toBe("Mariam Rahman");
    expect(parent([])).toBe("");
    expect(buildOtCard(facts({ areaName: null })).rows[3].value).toBe("");
  });
});

describe("QR (requirements §4.9: the admission number only)", () => {
  it.each(["RZ-2024-118", "RZ-2027-001"])("decodes to exactly %s", async (no) => {
    const { data, info } = await sharp(await qrPng(no))
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    expect(jsQR(new Uint8ClampedArray(data), info.width, info.height)?.data).toBe(no);
  });
});

describe("the print sheet: A4, 8 cards per page (requirements §4.9)", () => {
  const pages = (pdf: Buffer) => pdf.toString("latin1").match(/\/Type\s*\/Page\b/g)?.length ?? 0;
  it.each([
    [18, 3],
    [8, 1],
    [9, 2],
  ])(
    "%i cards → %i pages",
    async (n, expected) => {
      const qr = await qrPng("RZ-2024-118");
      const cards = Array.from({ length: n }, (_, i) => ({
        snap: buildIdCard(facts({ studentName: `Pupil ${i + 1}`, photoPath: null })),
        photo: null,
        qr,
      }));
      const pdf = await renderCardsPdf(cards, "ID cards 7-A");
      expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
      expect(pages(pdf)).toBe(expected);
    },
    // the first real PDF render loads react-pdf's layout engine: in full parallel runs it took over 5 s
    20_000,
  );
});
