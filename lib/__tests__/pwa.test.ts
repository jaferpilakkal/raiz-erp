// The installable app: two manifests, so that a parent's icon never opens on the staff sign-in
import { readFileSync } from "node:fs";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import manifest from "@/app/manifest";
import { openingPage } from "@/lib/opening";

const family = JSON.parse(readFileSync("public/family.webmanifest", "utf8"));
const size = async (path: string) => {
  const { width, height } = await sharp(path).metadata();
  return `${width}x${height}`;
};

describe.each([
  ["staff", manifest(), "/", "/"],
  ["family", family, "/family", "/family/open"],
])("the %s manifest", (_, m, home, start) => {
  it("installs as its own window, opening on its own logo", () => {
    expect(m).toMatchObject({ display: "standalone", start_url: start, scope: home });
    expect(m.name && m.short_name).toBeTruthy();
  });

  it("names icons that exist at the size it says, with the two an install needs", async () => {
    for (const icon of m.icons) expect(await size(`public${icon.src}`)).toBe(icon.sizes);
    expect(m.icons.map((i: { sizes: string }) => i.sizes)).toEqual(expect.arrayContaining(["192x192", "512x512"]));
  });
});

it("has the iPhone's home screen icon", async () => {
  expect(await size("app/apple-icon.png")).toBe("180x180");
  expect(await size("app/icon.png")).toBe("256x256");
});

it("opens on a page that needs nothing from the network, with a ring that fills in 5 seconds", async () => {
  const page = await (await openingPage("/portals")).text();
  expect(page).toContain('content="0;url=/portals"');
  expect(page).toContain("animation:fill 5s linear infinite");
  expect(page).not.toMatch(/(src|href)\s*=\s*["'](?!data:)/);
});
