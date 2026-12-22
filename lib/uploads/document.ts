import { PDFDocument } from "pdf-lib";
import sharp from "sharp";
import { MAX_PART_BYTES } from "@/lib/validators/documents";
import { sniff } from "./photo";

// The form's documents (owner, 7 Dec 2026, ADR-038): each part a photo or a PDF of 2 MB at most, checked by its bytes
// as it is chosen; a document's one or two parts are joined into one PDF when the form or a staff save stores it.

export type Part = { kind: "jpg" | "pdf"; bytes: Buffer };
export type PartResult = { ok: true; part: Part } | { ok: false; reason: PartRefusal };
export type PartRefusal = "too_large" | "not_a_document" | "locked" | "not_stored";

export const PART_ERROR: Record<PartRefusal, string> = {
  too_large: "The file is larger than 2 MB. Choose a smaller one.",
  not_a_document: "The file must be a photo (JPEG, PNG or WebP) or a PDF.",
  locked: "This PDF is locked with a password. Send one without a password.",
  not_stored: "We could not keep the file. Please choose it again.",
};

const MAX_PIXELS = 40_000_000; // a phone camera's photo, not a decompression bomb
const isPdf = (b: Buffer) => b.length > 5 && b.toString("latin1", 0, 5) === "%PDF-";

/**
 * One part as chosen: a PDF is kept as sent once pdf-lib reads it (not encrypted, at least one page); a photo is
 * re-encoded to a JPEG of 2000 px at most (EXIF and location dropped, the camera's orientation applied).
 */
export async function processPart(input: Buffer): Promise<PartResult> {
  if (input.length > MAX_PART_BYTES) return { ok: false, reason: "too_large" };
  if (isPdf(input)) {
    try {
      // pdf-lib's EncryptedPDFError fails instanceof (ES5 classes), so read the flag instead
      const doc = await PDFDocument.load(input, { updateMetadata: false, ignoreEncryption: true });
      if (doc.isEncrypted) return { ok: false, reason: "locked" };
      if (!doc.getPageCount()) return { ok: false, reason: "not_a_document" };
      return { ok: true, part: { kind: "pdf", bytes: input } };
    } catch {
      return { ok: false, reason: "not_a_document" };
    }
  }
  if (!sniff(input)) return { ok: false, reason: "not_a_document" }; // by magic bytes: never SVG, TIFF or the name
  try {
    const jpeg = await sharp(input, { limitInputPixels: MAX_PIXELS, failOn: "error" })
      .rotate()
      .resize(2000, 2000, { fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 80 })
      .toBuffer();
    return jpeg.length > MAX_PART_BYTES
      ? { ok: false, reason: "too_large" }
      : { ok: true, part: { kind: "jpg", bytes: jpeg } };
  } catch {
    return { ok: false, reason: "not_a_document" };
  }
}

const NAMED: Record<string, (b: Buffer) => boolean> = {
  pdf: isPdf,
  jpg: (b) => b.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])),
  png: (b) => b.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47])),
};
/** A file sent with its name (a remark's): PDF, JPG or PNG, its bytes what the name says, then hardened as a part. */
export async function processNamed(name: string, bytes: Buffer): Promise<PartResult> {
  const lower = name.slice(name.lastIndexOf(".") + 1).toLowerCase();
  const ext = lower === "jpeg" ? "jpg" : lower;
  // only the list's own names: "photo.constructor" must not find Object's
  const is = Object.hasOwn(NAMED, ext) ? NAMED[ext] : undefined;
  return is?.(bytes) ? processPart(bytes) : { ok: false, reason: "not_a_document" };
}

const A4_WIDTH = 595; // points
/** A document's parts, in order, as one PDF: a PDF's pages copied, a photo on a page of its own, A4 wide. */
export async function joinParts(parts: Part[]): Promise<Buffer> {
  const out = await PDFDocument.create();
  for (const p of parts) {
    if (p.kind === "pdf") {
      const src = await PDFDocument.load(p.bytes, { updateMetadata: false });
      for (const page of await out.copyPages(src, src.getPageIndices())) out.addPage(page);
    } else {
      const img = await out.embedJpg(p.bytes);
      const { width, height } = img.scale(A4_WIDTH / img.width);
      out.addPage([width, height]).drawImage(img, { x: 0, y: 0, width, height });
    }
  }
  return Buffer.from(await out.save());
}
