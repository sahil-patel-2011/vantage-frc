import { expect, it } from "vitest";
import { changedChatAccount, chatWriteHeaders, isChangedChatAccount } from "./session-binding";

it("refuses a stale tab before it creates, sends to or deletes a chat as the new signed-in account", () => {
  for (const method of ["POST", "DELETE"]) {
    const request = new Request("https://vantage.example/api/agent", { method, headers: chatWriteHeaders("scout-one") });
    expect(changedChatAccount(request, "scout-one")).toBeNull();
    const refused = changedChatAccount(request, "scout-two");
    expect(refused?.status).toBe(409);
    expect(isChangedChatAccount(refused!)).toBe(true);
    expect(isChangedChatAccount(new Response(null, {status:409}))).toBe(false);
  }
  // Existing integrations without the optional binding still use ordinary session auth and RLS.
  expect(changedChatAccount(new Request("https://vantage.example/api/agent"), "scout-one")).toBeNull();
});
