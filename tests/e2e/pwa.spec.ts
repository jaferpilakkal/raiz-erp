import { expect, test } from "@playwright/test";

// which app a phone installs from each page: a parent's must open on the parents' pages, not on the staff sign-in
for (const [path, manifest] of [
  ["/login", "/manifest.webmanifest"],
  ["/family/sign-in", "/family.webmanifest"],
]) {
  test(`${path} offers ${manifest}`, async ({ page, request }) => {
    await page.goto(path);
    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href", manifest);
    expect((await request.get(manifest)).ok()).toBe(true);
  });
}
