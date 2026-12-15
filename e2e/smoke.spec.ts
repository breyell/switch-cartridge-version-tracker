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

test("every version shows box art (real or placeholder), and a cartridge only when there's a photo", async ({ page }) => {
  await page.goto("/games?q=animal+crossing+new+horizons&platform=switch1");
  await page.getByRole("link", { name: /^Animal Crossing: New Horizons/ }).first().click();
  for (const name of ["Nintendo Switch", "Nintendo Switch 2 Edition"]) {
    const section = page.getByRole("region", { name, exact: true });
    const box = section.getByRole("figure").first();
    // A photo, or the drawn placeholder (an svg whose label says "no image yet").
    await expect(box.getByRole("img").first()).toBeVisible();
    // A cartridge figure, when there is one, always holds a photo: no placeholder is drawn.
    await expect(section.getByRole("img", { name: /cartridge: no image yet/ })).toHaveCount(0);
    for (const cart of await section.getByRole("img", { name: /cartridge$/ }).all()) await expect(cart).toBeVisible();
  }
  await expect(page.getByText("Box and cartridge images: GameTDB, My Nintendo Store and the LaunchBox Games Database.")).toBeVisible();
});

test("search suggests games as you type, forgiving typos", async ({ page }) => {
  await page.goto("/games");
  const box = page.getByRole("combobox", { name: "Search games" });
  await box.fill("animal crosing");
  const suggestion = page.getByRole("option", { name: /Animal Crossing: New Horizons/ });
  await expect(suggestion).toBeVisible();
  await expect(suggestion).toContainText("Switch 2 Edition · Switch");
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

test("homepage Quick check stage works on desktop and mobile", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "What’s on your cart?" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "Recently reported" })).toBeVisible();

  // Revision guide dialog opens, toggles Switch / Switch 2, and closes.
  await page.getByRole("button", { name: "Where do I find my revision?" }).click();
  const dialog = page.getByRole("dialog", { name: "Where to find your revision" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Switch 2 (2 digits)" }).click();
  await expect(dialog.getByText("last 2 digits")).toBeVisible();
  await dialog.getByRole("button", { name: "Got it" }).click();
  await expect(dialog).toBeHidden();

  // Autocomplete works in the hero search bar without clipping.
  const search = page.getByRole("combobox", { name: "Search games" });
  await search.fill("animal crosing");
  const option = page.getByRole("option", { name: /Animal Crossing: New Horizons/ });
  await expect(option).toBeVisible();
  const box = await option.boundingBox();
  expect(box && box.height > 20).toBeTruthy();

  // No horizontal overflow on desktop or mobile.
  const desktopOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  expect(desktopOverflow).toBe(false);

  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "What’s on your cart?" })).toBeVisible();
  const mobileOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  expect(mobileOverflow).toBe(false);
});
