import { describe, expect, it } from "vitest";
import { moreToolIsOpen, placeNavigation } from "./place-navigation";

describe("placeNavigation", () => {
  it("gives each place its sections and the rest of its tools, never the same link twice", () => {
    for (const id of ["competition", "team", "build", "business"] as const) {
      const nav = placeNavigation(id, () => true);
      expect(nav, id).not.toBeNull();
      const sectionHrefs = new Set(nav!.sections.map((section) => section.href));
      const moreHrefs = nav!.more.flatMap((group) => group.tools.map((tool) => tool.href));
      expect(nav!.sections.length, id).toBeGreaterThanOrEqual(2);
      expect(moreHrefs.filter((href) => sectionHrefs.has(href)), id).toEqual([]);
      expect(new Set(moreHrefs).size, id).toBe(moreHrefs.length);
    }
  });

  it("names the navigation after the place", () => {
    expect(placeNavigation("competition", () => true)?.label).toBe("Competition");
  });

  it("drops a section row of one, and everything the person may not open", () => {
    const onlyScout = placeNavigation("competition", (href) => href === "/competition?tab=scouting");
    expect(onlyScout?.sections ?? []).toEqual([]);
    expect(placeNavigation("competition", () => false)).toBeNull();
  });
});

describe("moreToolIsOpen", () => {
  it("matches the tool's path and query, ignoring the team id", () => {
    expect(moreToolIsOpen("/competition", "?tab=teams&orgId=x", "/competition?tab=teams")).toBe(true);
    expect(moreToolIsOpen("/competition", "?tab=picks", "/competition?tab=teams")).toBe(false);
    expect(moreToolIsOpen("/team", "?tab=teams", "/competition?tab=teams")).toBe(false);
  });
});
