import { expect, test } from "@playwright/test";

test("marketing navigation uses real routes and active tabs", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  // The homepage identifies the whole product without promising spreadsheet replacement.
  await expect(page.getByRole("heading", { name: "From the shop to the field." })).toBeVisible();
  const hero = page.locator(".mx-hero");
  await expect(hero.getByRole("link", { name: "Get started" })).toHaveAttribute("href", "/signup");
  await expect(page.getByRole("banner").getByRole("link", { name: "Sign in" })).toBeVisible();
  await expect(page.getByText("Setup required")).toHaveCount(0);
  await expect(page.getByText("AVAILABLE", { exact: true })).toHaveCount(0);

  await page.getByRole("navigation", { name: "Primary navigation" }).getByRole("link", { name: "Features" }).click();
  await expect(page).toHaveURL(/\/features$/);
  await expect(page.getByRole("link", { name: "Features", exact: true }).first()).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("heading", { name: "Everything your team runs on." })).toBeVisible();
  await expect(page.getByText("Setup required")).toHaveCount(0);

  await page.getByRole("navigation", { name: "Primary navigation" }).getByRole("link", { name: "How it works" }).click();
  await expect(page).toHaveURL(/\/workflow$/);
  await expect(page.getByRole("heading", { name: "One team. One event. Then the rest of the season." })).toBeVisible();

  await page.goto("/features/cad");
  await expect(page).toHaveURL(/\/features\/cad$/);
  await expect(page.getByRole("heading", { name: "CAD starts with a brief." })).toBeVisible();
  await expect(page.getByText("DEMO DATA")).toHaveCount(0);
});

test("marketing header keeps mobile navigation and footer routes discoverable", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("banner").getByRole("button", { name: "Menu", exact: true })).toBeVisible();
  await expect(page.getByRole("banner").getByRole("link", { name: "Sign in" })).toBeVisible();
  await page.getByRole("contentinfo").getByRole("link", { name: "How it works" }).click();
  await expect(page).toHaveURL(/\/workflow$/);
});
