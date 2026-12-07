import sharp, { type Sharp } from "sharp";

export const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
const MAX_PIXELS = 25_000_000; // 5000 × 5000; a flat 9000 × 9000 PNG is tiny on disk but huge in memory
export type PhotoResult = { ok: true; jpeg: Buffer } | { ok: false; reason: "too_large" | "not_an_image" };

/** JPEG, PNG or WebP by magic bytes (never the file name or declared type). */
export function sniff(b: Buffer): boolean {
  const jpeg = b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  const png = b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const webp = b.length > 12 && b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP";
  return jpeg || png || webp;
}

/** Sniffs, then re-encodes through `out`. sharp drops EXIF/ICC by default, so location and camera data never reach storage. */
async function reencode(input: Buffer, out: (s: Sharp) => Sharp) {
  if (input.length > MAX_PHOTO_BYTES) return { ok: false, reason: "too_large" } as const;
  if (!sniff(input)) return { ok: false, reason: "not_an_image" } as const;
  try {
    const s = sharp(input, { limitInputPixels: MAX_PIXELS, failOn: "error" }).rotate(); // camera orientation first
    return { ok: true, data: await out(s).toBuffer() } as const;
  } catch {
    return { ok: false, reason: "not_an_image" } as const;
  }
}

/** A student photo: a JPEG ≤ 800 px. */
export async function processPhoto(input: Buffer): Promise<PhotoResult> {
  const r = await reencode(input, (s) =>
    s.resize(800, 800, { fit: "inside", withoutEnlargement: true }).jpeg({ quality: 82 }),
  );
  return r.ok ? { ok: true, jpeg: r.data } : r;
}

export type AssetResult = { ok: true; png: Buffer } | { ok: false; reason: "too_large" | "not_an_image" };
/**
 * An institution's logo or letterhead: a PNG ≤ 2000 px (PNG keeps a logo's transparency; SVG never passes the sniff).
 * A 256-colour palette keeps it small, so it fits the bucket's 2 MB limit like the upload did.
 */
export async function processAsset(input: Buffer): Promise<AssetResult> {
  const r = await reencode(input, (s) =>
    s.resize(2000, 2000, { fit: "inside", withoutEnlargement: true }).png({ palette: true, compressionLevel: 9 }),
  );
  if (r.ok && r.data.length > MAX_PHOTO_BYTES) return { ok: false, reason: "too_large" };
  return r.ok ? { ok: true, png: r.data } : r;
}
