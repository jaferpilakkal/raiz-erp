import jsQR from "jsqr";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { buildIdCard, buildOtCard, CARD_TEMPLATE, cardNumber, qrPng, qrText, type CardFacts } from "../cards";
import { renderCardsPdf } from "../pdf/cards";

// Wireframe screen 9 (fictional): Aisha, GRADE-7 · 7-A at Raiz Learning Centre.
const facts = (over: Partial<CardFacts> = {}): CardFacts => ({
  institutionName: "Raiz Learning Centre",
  institutionPhone: "+97125550102",
  yearLabel: "2027-2028",
  admissionNo: "RZ-2024-118",
  studentName: " Aisha Rahman ",
  photoPath: "students/s/photo-0123456789ab.jpg",
  gradeName: "GRADE-7",
  divisionName: "7-A",
  guardians: [
    { relation: "mother", fullName: "Mariam Rahman", mobile: "+971500000002" },
    { relation: "father", fullName: " Khalid Rahman ", mobile: "+971500000001" },
  ],
  areaName: "Baniyas",
  ...over,
});
// the QR of both cards (the owner, 8 Dec 2026): the father first, whatever order the rows come in; mobiles as shown
const QR = [
  "Name: Aisha Rahman",
  "Admission no.: RZ-2024-118",
  "Class: GRADE-7 · 7-A",
  "Father: Khalid Rahman",
  "Father's mobile: +971 50 000 0001",
  "Mother: Mariam Rahman",
  "Mother's mobile: +971 50 000 0002",
].join("\n");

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
      qr: QR,
      footer: "If found, return to the school office, +971 2 555 0102",
    });
  });

  it("has no number to call when Masters has none", () => {
    expect(buildIdCard(facts({ institutionPhone: null })).footer).toBe("If found, return to the school office");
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
      qr: QR,
      footer: "Present at pickup",
    });
    expect("photo" in card).toBe(false);
  });

  it("names the father, else the mother, else nobody", () => {
    const parent = (g: CardFacts["guardians"]) => buildOtCard(facts({ guardians: g })).rows[2].value;
    expect(parent([{ relation: "mother", fullName: "Mariam Rahman", mobile: null }])).toBe("Mariam Rahman");
    expect(parent([])).toBe("");
    expect(buildOtCard(facts({ areaName: null })).rows[3].value).toBe("");
  });
});

describe("QR (requirements §4.9: name, admission number, class, both parents and their mobiles)", () => {
  const read = async (png: ReturnType<typeof sharp>) => {
    const { data, info } = await png.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    return jsQR(new Uint8ClampedArray(data), info.width, info.height)?.data;
  };
  // the longest a card is likely to carry: 39-character names all round
  const long = qrText(
    facts({
      studentName: "Mohammed Abdulrahman Al Example Hashimi",
      guardians: [
        { relation: "father", fullName: "Abdulrahman Mohammed Al Example Hashimi", mobile: "+971500000001" },
        { relation: "mother", fullName: "Fatima Abdulrahman Al Example Mansoori", mobile: "+971500000002" },
      ],
    }),
  );

  it("gives the file its number alone, also on a card from before the QR had lines", () => {
    expect(cardNumber(buildIdCard(facts()))).toBe("RZ-2024-118");
    expect(cardNumber(buildOtCard(facts()))).toBe("RZ-2024-118");
    expect(cardNumber({ qr: "RZ-2024-118" })).toBe("RZ-2024-118");
  });

  it("leaves out a parent not on record, and a mobile not on record", () => {
    const lines = (g: CardFacts["guardians"]) =>
      qrText(facts({ guardians: g }))
        .split("\n")
        .slice(3);
    expect(lines([{ relation: "mother", fullName: "Mariam Rahman", mobile: " " }])).toEqual(["Mother: Mariam Rahman"]);
    expect(lines([{ relation: "father", fullName: "Khalid Rahman", mobile: null }])).toEqual(["Father: Khalid Rahman"]);
    expect(lines([])).toEqual([]);
  });

  it.each([QR, long])("the image reads back whole: %s", async (payload) => {
    expect(await read(sharp(await qrPng(payload)))).toBe(payload);
  });

  it("every module is 8 px wide, and the longest payload still reads at a card printer's 300 dpi", async () => {
    const png = await qrPng(long);
    const { width } = await sharp(png).metadata();
    expect(width! % 8).toBe(0);
    // 17 mm on the card at 300 dpi is 200 px across
    expect(await read(sharp(png).resize(200, 200))).toBe(long);
  });
});

describe("the print: one card per 85.6 × 54 mm page (the owner, 8 Dec 2026; requirements §4.9)", () => {
  const pages = (pdf: Buffer) => pdf.toString("latin1").match(/\/Type\s*\/Page\b/g)?.length ?? 0;
  it.each([
    [1, 1],
    [3, 3],
    [9, 9],
  ])(
    "%i cards → %i pages, each the size of a card",
    async (n, expected) => {
      const qr = await qrPng("RZ-2024-118");
      const cards = Array.from({ length: n }, (_, i) => ({
        snap: buildIdCard(facts({ studentName: `Pupil ${i + 1}`, photoPath: null })),
        photo: null,
        qr,
        template: CARD_TEMPLATE,
      }));
      const pdf = await renderCardsPdf(cards, "ID cards 7-A");
      expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
      expect(pages(pdf)).toBe(expected);
      // every page is the card: 85.6 × 54 mm in points, no A4 sheet
      const boxes = [...pdf.toString("latin1").matchAll(/\/MediaBox\s*\[0 0 ([\d.]+) ([\d.]+)\]/g)];
      expect(boxes).toHaveLength(expected);
      for (const [, w, h] of boxes) {
        expect(Number(w)).toBeCloseTo((85.6 * 72) / 25.4, 1);
        expect(Number(h)).toBeCloseTo((54 * 72) / 25.4, 1);
      }
    },
    // the first real PDF render loads react-pdf's layout engine: in full parallel runs it took over 5 s
    20_000,
  );
});

// The "Register" redesign (1 Dec 2026) is card-3; card-1 and card-2 are on test cards only and print in it until the
// go-live wipe (plan doc-redesign §5).
describe("card templates", () => {
  const sheet = async (template: string, snaps = [buildIdCard(facts({ photoPath: null }))]) =>
    (
      await renderCardsPdf(
        await Promise.all(snaps.map(async (snap) => ({ snap, photo: null, qr: await qrPng(snap.qr), template }))),
        "x",
      )
    ).toString("latin1");
  const images = (pdf: string) => pdf.match(/\/Subtype\s*\/Image/g)?.length ?? 0;

  it("card-3 prints in Poppins with the white root mark in the band; the older ids print it too", async () => {
    expect(CARD_TEMPLATE).toBe("card-3");
    const doc = await sheet("card-3");
    expect(doc).toMatch(/\/BaseFont\s*\/[A-Z]{6}\+Poppins-SemiBold/);
    expect(images(doc)).toBeGreaterThan(1); // the QR and the mark (whose alpha adds a mask)
    for (const old of ["card-1", "card-2"]) expect(images(await sheet(old))).toBe(images(doc));
  }, 20_000);

  it("a 39-character name and an empty area keep each card on its one page", async () => {
    const long = facts({ studentName: "Mohammed Abdulrahman Al Example Hashimi", areaName: null });
    const doc = await sheet("card-3", [buildIdCard(long), buildOtCard(long)]);
    expect(doc.match(/\/Type\s*\/Page\b/g)).toHaveLength(2);
  }, 20_000);

  it("refuses a template it has no renderer for", async () => {
    await expect(sheet("card-0")).rejects.toThrow("No renderer for template card-0");
  });
});
