import { expect, test } from "@playwright/test";

test("without a connection the open page says so, and another page shows the no-internet page", async ({
  page,
  context,
}) => {
  await page.goto("/login");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller)
      await new Promise((r) => navigator.serviceWorker.addEventListener("controllerchange", r, { once: true }));
  });

  await context.setOffline(true);
  await expect(page.getByText("Nothing can be sent or saved until it is back.")).toBeVisible();
  await page.goto("/forgot-password");
  await expect(page.getByRole("heading", { name: "No internet connection" })).toBeVisible();

  await context.setOffline(false);
  await expect(page.getByRole("heading", { name: "No internet connection" })).toBeHidden();
  await expect(page).toHaveURL(/\/forgot-password/);
});
