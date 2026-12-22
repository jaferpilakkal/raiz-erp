import { PDFDocument } from "pdf-lib";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { joinParts, processNamed, processPart } from "../document";

const photo = (w: number, h: number) =>
  sharp({ create: { width: w, height: h, channels: 3, background: { r: 200, g: 120, b: 40 } } });
const pdf = async (pages: number) => {
  const d = await PDFDocument.create();
  for (let i = 0; i < pages; i++) d.addPage([300, 400]);
  return Buffer.from(await d.save({ useObjectStreams: false }));
};
/** The same PDF with an /Encrypt entry in its trailer: what a password-locked file carries. */
const locked = async () =>
  Buffer.from(
    (await pdf(1)).toString("latin1").replace("trailer\n<<", "trailer\n<<\n/Encrypt << /Filter /Standard >>"),
    "latin1",
  );

describe("processPart: a document's part as chosen (owner, 7 Dec 2026, ADR-038)", () => {
  it("re-encodes a PNG or WebP photo to a JPEG of 2000 px at most", async () => {
    const r = await processPart(await photo(3000, 1500).webp().toBuffer());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.part.kind).toBe("jpg");
    const meta = await sharp(r.part.bytes).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(["jpeg", 2000, 1000]);
  });

  it("keeps a PDF as sent", async () => {
    const bytes = await pdf(2);
    expect(await processPart(bytes)).toEqual({ ok: true, part: { kind: "pdf", bytes } });
  });

  it("refuses a file over 2 MB, a password-locked PDF, a broken PDF and what is neither", async () => {
    expect(await processPart(Buffer.alloc(2 * 1024 * 1024 + 1))).toEqual({ ok: false, reason: "too_large" });
    expect(await processPart(await locked())).toEqual({ ok: false, reason: "locked" });
    expect(await processPart(Buffer.from("%PDF-1.7 nothing else"))).toEqual({ ok: false, reason: "not_a_document" });
    expect(
      await processPart(
        Buffer.from(
          "<svg xmlns='http://www.w3.org/2000/svg' width='20' height='20'><rect width='20' height='20'/></svg>",
        ),
      ),
    ).toEqual({
      ok: false,
      reason: "not_a_document",
    });
  });
});

describe("joinParts: one PDF per document", () => {
  it("a two-page PDF and a photo make three pages, the photo's page A4 wide", async () => {
    const front = await processPart(await pdf(2));
    const back = await processPart(await photo(1000, 500).jpeg().toBuffer());
    if (!front.ok || !back.ok) throw new Error("parts refused");
    const joined = await PDFDocument.load(await joinParts([front.part, back.part]));
    expect(joined.getPageCount()).toBe(3);
    expect(joined.getPage(2).getSize()).toEqual({ width: 595, height: 297.5 });
  });
});

describe("processNamed: a file that is what its name says", () => {
  it("takes a PDF, a JPG and a PNG by their own names, and refuses any other pairing", async () => {
    const png = await photo(20, 10).png().toBuffer();
    const jpg = await photo(20, 10).jpeg().toBuffer();
    const doc = await pdf(1);
    for (const [name, bytes, kind] of [
      ["a.pdf", doc, "pdf"],
      ["a.JPEG", jpg, "jpg"],
      ["a.png", png, "jpg"],
    ] as const)
      expect(await processNamed(name, bytes)).toMatchObject({ ok: true, part: { kind } });
    const webp = await photo(20, 10).webp().toBuffer();
    for (const [name, bytes] of [
      ["a.pdf", Buffer.from("plain text")],
      ["a.jpg", png],
      ["a.pdf", jpg],
      ["a.webp", webp],
      ["a.constructor", webp], // an object's own names are no file kinds
      ["a.__proto__", webp],
      ["a", doc],
    ] as const)
      // prettier-ignore
      expect(await processNamed(name, bytes)).toEqual({ ok: false, reason: "not_a_document" });
  });
});
