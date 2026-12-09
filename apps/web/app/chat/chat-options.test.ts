import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

it("keeps the chat settings dialog reachable once from composer options", () => {
  const source = readFileSync(join(__dirname, "chat-client.tsx"), "utf8");
  const header = source.match(/<header className="app-page-header ask-head">([\s\S]*?)<\/header>/)?.[1];
  const options = source.match(/<details className="ask-options">([\s\S]*?)<\/details>/)?.[1];
  expect(header).toContain("New chat");
  expect(header).toContain("Recent chats");
  expect(header).not.toContain("Chat settings");
  expect(options).toContain("Work on this in the background");
  expect(options).toMatch(/type="button"[^>]*aria-haspopup="dialog"[^>]*aria-expanded=\{contextOpen\}/);
  expect(options).toContain("setContextOpen(true)");
  expect(source.match(/setContextOpen\(true\)/g)).toHaveLength(1);
  expect(source).toMatch(/<ChatSettingsDialog\s+open=\{contextOpen\}/);
});
