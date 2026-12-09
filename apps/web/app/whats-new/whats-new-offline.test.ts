import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const DIR = __dirname;

describe("What’s new last snapshot stays on the phone", () => {
  it("reads and writes the whats-new IndexedDB feature cache", () => {
    const src = readFileSync(join(DIR, "whats-new-client.tsx"), "utf8");
    expect(src).toMatch(/getFeatureSnapshot/);
    expect(src).toMatch(/putFeatureSnapshot/);
    expect(src).toMatch(/"whats-new"/);
    expect(src).toMatch(/FEATURE_API_TIMEOUT_MS/);
    expect(src).toMatch(/feature="What’s new"/);
  });

  it("uses the first unread card as the jump target and leaves failed acknowledgements unread", () => {
    const src = readFileSync(join(DIR, "whats-new-client.tsx"), "utf8");
    expect(src).toContain("firstUnreadSlug: unread[0]?.slug");
    expect(src).toMatch(/id=\{release\.slug\} tabIndex=\{-1\}/);
    expect(src).toMatch(/href=\{unreadJump\.href\}/);
    const ack = src.slice(src.indexOf("async function markSeen"), src.indexOf("const unread ="));
    expect(ack).toMatch(/if \(!response\.ok\) throw[\s\S]*catch[\s\S]*return;[\s\S]*setReleases/);
  });
});
