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
  await expect(page.getByRole("heading", { level: 2, name: "Nintendo Switch", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "Nintendo Switch 2 Edition", exact: true })).toBeVisible();

  const switch1 = page.getByRole("region", { name: "Nintendo Switch", exact: true });
  const revision = switch1.getByLabel("Revision you own");
  const oldest = await revision.locator("option", { hasText: "earlier print" }).last().getAttribute("value");
  await revision.selectOption(oldest!);
  await switch1.getByRole("button", { name: "Add to my carts" }).click();
  await expect(switch1.getByText("Added to your carts.")).toBeVisible();

  await page.goto("/collection");
  await expect(page.getByText("Newer revision available").first()).toBeVisible();
  await expect(page.getByText("Your cart has a newer revision.")).toBeVisible();
});

test("game-key cards are labelled in Browse and on the game page", async ({ page }) => {
  await page.goto("/games?q=bravely+default+flying+fairy");
  await expect(page.getByText("Key card", { exact: true }).first()).toBeVisible();
  await page.getByRole("link", { name: /Bravely Default: Flying Fairy HD Remaster/ }).first().click();
  await expect(page.getByText("Game-key card · download required").first()).toBeVisible();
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

test("every version shows box art and a cartridge, real or placeholder", async ({ page }) => {
  await page.goto("/games?q=animal+crossing+new+horizons&platform=switch1");
  await page.getByRole("link", { name: /^Animal Crossing: New Horizons/ }).first().click();
  for (const name of ["Nintendo Switch", "Nintendo Switch 2 Edition"]) {
    const figures = page.getByRole("region", { name, exact: true }).getByRole("figure");
    await expect(figures).toHaveCount(2);
    for (const f of await figures.all()) {
      await expect(f.locator("img").or(f.getByText("No image yet"))).toBeVisible();
    }
  }
  await expect(page.getByText("Box and cartridge images: GameTDB and IGDB.")).toBeVisible();
});

test("search suggests games as you type, forgiving typos", async ({ page }) => {
  await page.goto("/games");
  const box = page.getByRole("combobox", { name: "Search games" });
  await box.fill("animal crosing");
  const suggestion = page.getByRole("option", { name: /Animal Crossing: New Horizons/ });
  await expect(suggestion).toBeVisible();
  await expect(suggestion).toContainText("Switch · Switch 2 Edition");
  await box.press("ArrowDown");
  await box.press("Enter");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Animal Crossing: New Horizons");

  // Typing on after highlighting a suggestion drops the highlight: Enter searches what's typed.
  await page.goto("/games");
  const again = page.getByRole("combobox", { name: "Search games" });
  await again.pressSequentially("zelda");
  await expect(page.getByRole("option").first()).toBeVisible();
  await again.press("ArrowDown");
  await again.pressSequentially(" tears");
  await again.press("Enter");
  await expect(page).toHaveURL(/q=zelda\+tears/);

  await page.goto("/games");
  await page.getByRole("combobox", { name: "Search games" }).fill("zleda");
  await page.getByRole("combobox", { name: "Search games" }).press("Enter");
  await expect(page).toHaveURL(/q=zleda/);
  await expect(page.getByRole("link", { name: /The Legend of Zelda/ }).first()).toBeVisible();
});
