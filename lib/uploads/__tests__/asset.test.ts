import { randomBytes } from "node:crypto";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { MAX_PHOTO_BYTES, processAsset } from "../photo";

const img = (w: number, h: number, alpha = false) =>
  sharp({ create: { width: w, height: h, channels: alpha ? 4 : 3, background: { r: 1, g: 2, b: 3, alpha: 0 } } });

describe("processAsset: logo and letterhead (standards §1.5)", () => {
  it("re-encodes to a PNG no larger than 2000 px, keeping transparency", async () => {
    const r = await processAsset(await img(3000, 600, true).png().toBuffer());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const meta = await sharp(r.png).metadata();
    expect(meta.format).toBe("png");
    expect([meta.width, meta.height]).toEqual([2000, 400]);
    expect(meta.hasAlpha).toBe(true);
  });

  it("a photographic image just under 2 MB still fits the bucket's 2 MB limit after re-encoding", async () => {
    const noise = randomBytes(1200 * 800 * 3); // the worst case for compression: a plain PNG of it is about 2.8 MB
    const jpeg = await sharp(noise, { raw: { width: 1200, height: 800, channels: 3 } })
      .jpeg({ quality: 95 })
      .toBuffer();
    expect(jpeg.length).toBeLessThanOrEqual(MAX_PHOTO_BYTES);
    const r = await processAsset(jpeg);
    expect(r.ok && r.png.length).toBeLessThanOrEqual(MAX_PHOTO_BYTES);
    // about 15 s alone on the owner's PC; twice that when the machine is busy
  }, 60_000);

  it("strips metadata", async () => {
    const withExif = await img(80, 80)
      .jpeg()
      .withExif({ IFD0: { Copyright: "secret-owner" } })
      .toBuffer();
    const r = await processAsset(withExif);
    expect(r.ok && (await sharp(r.png).metadata()).exif).toBeFalsy();
  });

  it("refuses SVG, GIF, non-images and files over 2 MB", async () => {
    const svg = Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>");
    expect(await processAsset(svg)).toEqual({ ok: false, reason: "not_an_image" });
    expect(await processAsset(await img(10, 10).gif().toBuffer())).toEqual({ ok: false, reason: "not_an_image" });
    expect(await processAsset(Buffer.from("%PDF-1.7"))).toEqual({ ok: false, reason: "not_an_image" });
    expect(await processAsset(Buffer.alloc(MAX_PHOTO_BYTES + 1, 0xff))).toEqual({ ok: false, reason: "too_large" });
  });
});
