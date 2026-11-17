import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { MAX_PHOTO_BYTES, processPhoto } from "../photo";

const png = (w = 1200, h = 900) =>
  sharp({ create: { width: w, height: h, channels: 3, background: "#456" } })
    .png()
    .toBuffer();

describe("processPhoto", () => {
  it("re-encodes a PNG to a JPEG no wider than 800px", async () => {
    const r = await processPhoto(await png());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const meta = await sharp(r.jpeg).metadata();
    expect(meta.format).toBe("jpeg");
    expect(Math.max(meta.width!, meta.height!)).toBeLessThanOrEqual(800);
  });

  it("strips EXIF metadata (location, camera)", async () => {
    const withExif = await sharp({ create: { width: 100, height: 100, channels: 3, background: "#fff" } })
      .jpeg()
      .withExif({ IFD0: { Copyright: "secret-owner" } })
      .toBuffer();
    expect((await sharp(withExif).metadata()).exif).toBeDefined();
    const r = await processPhoto(withExif);
    expect(r.ok && (await sharp(r.jpeg).metadata()).exif).toBeFalsy();
  });

  it("accepts JPEG and WebP", async () => {
    const jpg = await sharp({ create: { width: 50, height: 50, channels: 3, background: "#fff" } })
      .jpeg()
      .toBuffer();
    const webp = await sharp({ create: { width: 50, height: 50, channels: 3, background: "#fff" } })
      .webp()
      .toBuffer();
    expect((await processPhoto(jpg)).ok).toBe(true);
    expect((await processPhoto(webp)).ok).toBe(true);
  });

  it("refuses files over 2 MB without decoding them", async () => {
    const r = await processPhoto(Buffer.alloc(MAX_PHOTO_BYTES + 1, 0xff));
    expect(r).toEqual({ ok: false, reason: "too_large" });
  });

  it("refuses non-images by content, whatever the file name or type said", async () => {
    expect(
      await processPhoto(Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>")),
    ).toEqual({ ok: false, reason: "not_an_image" });
    expect(await processPhoto(Buffer.from("%PDF-1.7 fake"))).toEqual({ ok: false, reason: "not_an_image" });
    expect(await processPhoto(Buffer.from("GIF89a....."))).toEqual({ ok: false, reason: "not_an_image" });
    expect(await processPhoto(Buffer.alloc(0))).toEqual({ ok: false, reason: "not_an_image" });
  });

  it("refuses well-formed images sharp could decode but the allow-list excludes (SVG, GIF, TIFF)", async () => {
    const tiny = () => sharp({ create: { width: 4, height: 4, channels: 3, background: "#f00" } });
    const svg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>',
    );
    for (const b of [svg, await tiny().gif().toBuffer(), await tiny().tiff().toBuffer()]) {
      expect(await sharp(b).metadata()).toBeTruthy(); // sharp itself would accept it: only the sniff stops it
      expect(await processPhoto(b)).toEqual({ ok: false, reason: "not_an_image" });
    }
  });

  it("refuses a file that starts like an image but is corrupt", async () => {
    const bad = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from("garbage")]);
    expect(await processPhoto(bad)).toEqual({ ok: false, reason: "not_an_image" });
  });

  it("refuses a decompression bomb (absurd pixel count) cheaply", async () => {
    const huge = await sharp({ create: { width: 9000, height: 9000, channels: 3, background: "#000" } })
      .png({ compressionLevel: 9 })
      .toBuffer();
    expect(huge.length).toBeLessThan(MAX_PHOTO_BYTES); // flat colour compresses to almost nothing
    expect(await processPhoto(huge)).toEqual({ ok: false, reason: "not_an_image" });
  }, 30_000); // building the 81-megapixel fixture takes seconds on a busy machine; the refusal itself is immediate
});
