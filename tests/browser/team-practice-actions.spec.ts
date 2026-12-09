import { expect, test, type Page } from "@playwright/test";
import type { DriverSession } from "../../apps/web/lib/driver-practice";
import { signInFixture } from "./session";

const orgId = "11111111-1111-4111-8111-111111111111";
const userId = "22222222-2222-4222-8222-222222222222";
const session: DriverSession = {
  id: "session-1", title: "Drive practice", sessionDate: "2026-03-01", eventKey: null,
  driverUserId: null, driverName: null, location: "", goal: "", notes: "",
  attendanceEventId: "roll-1", attendanceEventTitle: "Sunday roll call", attendanceOccurredOn: "2026-03-01",
  buildTaskId: null, buildTaskTitle: null, createdAt: "", updatedAt: "", createdBy: userId,
  cycles: [{ id: "rep-1", sessionId: "session-1", action: "Score", seconds: 5, success: true, note: "", repIndex: 0, createdAt: "" }],
};

async function openPractice(page: Page, role: "scout" | "viewer", sessions: DriverSession[]) {
  const writes: Array<{ action: string; orgId: string; title: string }> = [];
  await page.route("**/api/me**", route => route.fulfill({ json: {
    authenticated: true, userId, orgId, role, memberships: [{ orgId, role }],
  } }));
  await page.route("**/api/practice**", route => {
    if (route.request().method() === "POST") {
      const body = route.request().postDataJSON();
      writes.push(body);
      if (body.action !== "create_session") return route.fulfill({ status: 400, json: { error: "Unexpected action" } });
      sessions = [{ ...session, title: body.title }];
      return route.fulfill({ json: { id: session.id } });
    }
    return route.fulfill({ json: {
      status: "ready", context: { orgId, orgName: "Drive team", teamNumber: 1, role, userId, eventKey: null },
      members: [], attendanceEvents: [], buildTasks: [], sessions,
    } });
  });
  await page.goto(`/team?tab=practice&orgId=${orgId}`);
  await expect(page.locator(".practice-page")).toBeVisible({timeout:25_000});
  return writes;
}

test.beforeEach(async ({ context }) => { await signInFixture(context); });

test("Practice has one first-session action; Cancel does not write and Enter submits once", async ({ page }) => {
  const writes = await openPractice(page, "scout", []);
  const practice = page.locator(".practice-page");
  const start = practice.getByRole("button", { name: "Start your first session" });
  await expect(start).toHaveCount(1);
  await expect(practice.getByRole("link", { name: "Start your first session" })).toHaveCount(0);
  await start.click();
  await expect(practice.getByRole("button", { name: "Cancel" })).toHaveCount(1);
  await expect(start).toHaveCount(0);
  await practice.getByRole("button", { name: "Cancel" }).click();
  expect(writes).toEqual([]);
  await start.click();
  const title = practice.getByLabel("Title", { exact: true });
  await title.fill("Saturday laps");
  await title.press("Enter");
  await expect(practice.getByRole("heading", { name: "Saturday laps" })).toBeVisible();
  expect(writes).toEqual([expect.objectContaining({ action: "create_session", orgId, title: "Saturday laps" })]);
  await expect(practice.getByRole("button", { name: "New session" })).toBeVisible();
});

test("view-only Practice keeps session results and the exact roll call without edit buttons", async ({ page }) => {
  const writes = await openPractice(page, "viewer", [session]);
  const practice = page.locator(".practice-page");
  await expect(practice.getByRole("heading", { name: session.title })).toBeVisible();
  await expect(practice.getByRole("link", { name: /Open roll call/ })).toHaveAttribute(
    "href", `/team?tab=attendance&orgId=${orgId}&eventId=roll-1&occurredOn=2026-03-01`,
  );
  await expect(practice.locator(".practice-cycles")).toContainText("Made");
  await expect(practice.getByRole("button", { name: /New session|Delete session|Delete rep|Log rep/ })).toHaveCount(0);
  expect(writes).toEqual([]);
});
