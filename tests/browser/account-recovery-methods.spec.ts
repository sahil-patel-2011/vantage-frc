import { expect, test } from "@playwright/test";

test("manual review and recovery email each have one form and keep the sign-in return path", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const nextPath = "/dashboard?tab=tasks";
  const requests: string[] = [];
  await page.route("**/api/recovery", async route => {
    requests.push(route.request().postDataJSON().action);
    await route.fulfill({ json: { ok: true } });
  });
  await page.goto(`/account-recovery?next=${encodeURIComponent(nextPath)}`);
  const card = page.locator("section[aria-labelledby='recovery-title']");
  const signIn = card.getByRole("link", { name: "Back to sign in", exact: true });
  const switchToEmail = card.getByRole("button", { name: /use your recovery email/i });
  await card.getByLabel("First name", { exact: true }).fill("Scout");
  await switchToEmail.click();
  await expect(card.getByRole("heading", { name: "Use your recovery email", level: 1 })).toBeVisible();
  await expect(card.locator("form")).toHaveCount(1);
  await expect(card.getByRole("button", { name: "Send request" })).toHaveCount(0);
  await expect(card.getByRole("button", { name: "Back to sign in", exact: true })).toHaveCount(0);
  await expect(signIn).toHaveAttribute("href", `/signin?next=${encodeURIComponent(nextPath)}`);

  await card.getByRole("textbox", { name: "Recovery email", exact: true }).fill("scout@example.test");
  await card.getByRole("button", { name: "Send a code", exact: true }).click();
  await expect(card.getByRole("button", { name: "Send a new code" })).toBeVisible();
  await expect(card.locator("form")).toHaveCount(1);
  await card.getByRole("button", { name: "Back to manual recovery" }).click();
  await expect(switchToEmail).toBeFocused();
  await expect(card.getByLabel("First name", { exact: true })).toHaveValue("Scout");
  await expect(card.getByRole("button", { name: "Send request" })).toBeVisible();
  await expect(card.locator("form")).toHaveCount(1);
  await expect(signIn).toHaveCount(1);
  expect(requests).toEqual(["send"]);
});
