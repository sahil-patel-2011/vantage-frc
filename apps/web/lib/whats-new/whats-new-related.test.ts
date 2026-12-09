import { describe, expect, it } from "vitest";
import {
  enabledReleaseFlags,
  formatReleaseAudience,
  formatReleasePublishedAt,
  whatsNewNextActions,
  whatsNewRelatedLinks,
} from "./whats-new-related";

describe("whatsNewRelatedLinks", () => {
  it("includes Support and Pricing by default focus strip", () => {
    const links = whatsNewRelatedLinks({ include: ["support", "pricing", "inbox", "preferences"] });
    expect(links.map((l) => l.id)).toEqual(["support", "pricing", "inbox", "preferences"]);
    expect(links.find((l) => l.id === "support")?.href).toBe("/support");
    expect(links.find((l) => l.id === "pricing")?.href).toBe("/pricing");
  });

  it("can omit the active surface", () => {
    const links = whatsNewRelatedLinks({ active: "inbox" });
    expect(links.some((l) => l.id === "inbox")).toBe(false);
    expect(links.some((l) => l.id === "support")).toBe(true);
  });
});

describe("whatsNewNextActions", () => {
  it("keeps empty feed empty — never DEMO release history", () => {
    const actions = whatsNewNextActions({ releaseCount: 0 });
    expect(actions).toEqual([]);
  });

  it("jumps to the first unread note, without repeating account links or reloading the feed", () => {
    const actions = whatsNewNextActions({ releaseCount: 3, unreadCount: 2, firstUnreadSlug: "pit update" });
    expect(actions).toHaveLength(1);
    expect(actions[0]).toMatchObject({ label: "Review 2 unread releases", href: "#pit%20update" });
    expect(whatsNewNextActions({ releaseCount: 3, unreadCount: 0 })).toEqual([]);
    expect(whatsNewNextActions({ releaseCount: 3, unreadCount: 1 })).toEqual([]);
  });
});

describe("release Soft-UI formatters", () => {
  it("formats audience and published dates without inventing placeholders", () => {
    expect(formatReleaseAudience("paid")).toBe("Paid plans");
    expect(formatReleasePublishedAt(null)).toBeNull();
    expect(formatReleasePublishedAt("not-a-date")).toBeNull();
    expect(formatReleasePublishedAt("2026-07-18T12:00:00.000Z")).toMatch(/2026/);
  });

  it("lists only true feature flags", () => {
    expect(enabledReleaseFlags({ advanced_strategy: true, strategy_engine_v2: false })).toEqual([
      "advanced_strategy",
    ]);
    expect(enabledReleaseFlags(null)).toEqual([]);
  });
});
