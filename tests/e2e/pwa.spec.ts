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

// an installed app opens on the logo, which goes on to its first page (ADR-062)
for (const [start, end] of [
  ["/", /\/login$/],
  ["/family/open", /\/family\/sign-in$/],
] as const) {
  test(`the app that starts at ${start} opens on the logo and goes on`, async ({ page, request }) => {
    const opening = await request.get(start);
    expect(opening.status()).toBe(200);
    expect(await opening.text()).toContain('alt="Raiz is opening"');
    await page.goto(start);
    await expect(page).toHaveURL(end);
  });
}

test("an iPhone finds the logo at the size of its screen", async ({ page, request }) => {
  await page.goto("/login");
  const links = page.locator('link[rel="apple-touch-startup-image"]');
  expect(await links.count()).toBeGreaterThan(10);
  const image = await request.get((await links.first().getAttribute("href"))!);
  expect(image.headers()["content-type"]).toBe("image/png");
  expect((await request.get("/opening/1x1.png")).status()).toBe(404);
});

test("a phone's browser says how to install the app; a wide screen does not", async ({ page }) => {
  for (const path of ["/login", "/family/sign-in"]) {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(path);
    const install = page.getByRole("button", { name: "Install the app" });
    await expect(install).toBeHidden();
    await page.setViewportSize({ width: 375, height: 812 });
    await install.click();
    await expect(page.getByRole("heading", { name: "iPhone" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Android" })).toBeVisible();
    await page.getByRole("button", { name: "Close install steps" }).click();
    await expect(page.getByRole("heading", { name: "Android" })).toBeHidden();
  }
});
