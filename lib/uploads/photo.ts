import sharp from "sharp";

export const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
const MAX_PIXELS = 25_000_000; // 5000 × 5000; a flat 9000 × 9000 PNG is tiny on disk but huge in memory
export type PhotoResult = { ok: true; jpeg: Buffer } | { ok: false; reason: "too_large" | "not_an_image" };

/** JPEG, PNG or WebP by magic bytes (never the file name or declared type). */
function sniff(b: Buffer): boolean {
  const jpeg = b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  const png = b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const webp = b.length > 12 && b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP";
  return jpeg || png || webp;
}

/** Re-encodes to a JPEG ≤ 800 px. sharp drops EXIF/ICC by default, so location and camera data never reach storage. */
export async function processPhoto(input: Buffer): Promise<PhotoResult> {
  if (input.length > MAX_PHOTO_BYTES) return { ok: false, reason: "too_large" };
  if (!sniff(input)) return { ok: false, reason: "not_an_image" };
  try {
    const jpeg = await sharp(input, { limitInputPixels: MAX_PIXELS, failOn: "error" })
      .rotate() // apply the camera orientation before the metadata is dropped
      .resize(800, 800, { fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 82 })
      .toBuffer();
    return { ok: true, jpeg };
  } catch {
    return { ok: false, reason: "not_an_image" };
  }
}
