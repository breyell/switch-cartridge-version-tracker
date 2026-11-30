import { expect, test } from "@playwright/test";

test("sign up, own an old revision, see that a newer one exists", async ({ page }) => {
  await page.goto("/signup");
  await page.getByLabel("Name").fill("Smoke Test");
  await page.getByLabel("Email").fill(`smoke-${Date.now()}@example.com`);
  await page.getByLabel("Password").fill("correct-horse-1");
  const create = page.getByRole("button", { name: "Create account" });
  await expect(create).toBeEnabled({ timeout: 20_000 }); // Turnstile test key passes automatically
  await create.click();
  await expect(page).toHaveURL(/\/collection/);

  await page.goto("/games?q=animal+crossing+new+horizons&platform=switch1");
  await page.getByRole("link", { name: /^Animal Crossing: New Horizons/ }).first().click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Animal Crossing: New Horizons");

  const revision = page.getByLabel("Revision you own");
  const oldest = await revision.locator("option", { hasText: "earlier print" }).last().getAttribute("value");
  await revision.selectOption(oldest!);
  await page.getByRole("button", { name: "Add to my carts" }).click();
  await expect(page.getByText("Added to your carts.")).toBeVisible();

  await page.goto("/collection");
  await expect(page.getByText("Newer revision available").first()).toBeVisible();
  await expect(page.getByText("Your cart has a newer revision.")).toBeVisible();
});

test("public pages render for signed-out visitors", async ({ page }) => {
  for (const path of ["/", "/games", "/changes", "/about"]) {
    const res = await page.goto(path);
    expect(res?.status(), path).toBe(200);
    await expect(page.getByText("Nintendo Revised community spreadsheet")).toBeVisible();
  }
  await page.goto("/collection");
  await expect(page).toHaveURL(/\/login/);
});
