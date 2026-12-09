import { expect, test } from "@playwright/test";

test("Sign-in still loads after the panel split", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/signin");
  await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
  await expect(page.locator("body")).not.toContainText("Application error");
  await expect(page.getByRole("tab")).toHaveCount(0);
  const signup = page.getByRole("link", { name: "Get started" });
  await expect(signup).toHaveAttribute("href", "/signup");
  await signup.click();
  const waitlist = page.getByRole("link", { name: /Join the team waitlist/ });
  await expect(waitlist).toBeVisible();
  await expect(waitlist).toHaveAccessibleName(/\S/);
  // Sign-in is deliberately minimal now — the logo and the form, no site nav.
  await expect(page.getByText("setup_required")).toHaveCount(0);
  await expect(page.getByText("DEPLOYMENT.md")).toHaveCount(0);
  await expect(page.getByText("Setup required")).toHaveCount(0);
  await waitlist.click();
  await expect(page).toHaveURL(/waitlist|#waitlist|\/$/);
  await expect(page.getByText("Setup required")).toHaveCount(0);
  await expect(page.getByTestId("waitlist-form").or(page.getByTestId("waitlist-unavailable"))).toBeVisible();
});

test("the site says Vantage is free and never shows a pricing tab", async ({ page }) => {
  await page.goto("/");
  const nav = page.getByRole("banner").or(page.locator("header")).first();
  // Vantage is free; personal AI connections are optional.
  await expect(nav.getByRole("link", { name: "Pricing", exact: true })).toHaveCount(0);
  // Said in the hero, and again with the detail in the trust section; the Cost page has the rest.
  await expect(page.locator(".mx-hero")).toContainText("Free for FRC teams.");
  await page.getByText("How much does it cost?", { exact: true }).click();
  await expect(page.locator("#faq")).toContainText("AI is optional");
});
