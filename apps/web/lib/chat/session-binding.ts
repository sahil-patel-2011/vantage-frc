const header = "x-vantage-chat-account";

/** Match the tab to the signed-in session. This header can refuse a write, never authorize one. */
export function chatWriteHeaders(userId: string | null | undefined): Record<string, string> {
  return userId ? { "content-type": "application/json", [header]: userId } : { "content-type": "application/json" };
}

export function changedChatAccount(request: Request, signedInUserId: string): Response | null {
  const expected = request.headers.get(header);
  return expected && expected !== signedInUserId
    ? Response.json({ code: "chat_account_changed", error: "The signed-in account changed. Your draft was not sent." },
      { status: 409, headers: { [header]: "changed", "cache-control": "no-store" } })
    : null;
}

export function isChangedChatAccount(response: Response): boolean {
  return response.status === 409 && response.headers.get(header) === "changed";
}
