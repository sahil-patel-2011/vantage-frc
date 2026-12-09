import { describe, expect, it } from "vitest";
import { destinationKey, duplicateNextActions } from "./next-action-duplicates";

const BASE = "https://vantage.test/dossier?orgId=team-1";

describe("next actions never repeat a link the page already shows", () => {
  it("treats a destination as the same place with or without the team id", () => {
    expect(destinationKey("/strategy?orgId=team-1&tab=picks", BASE)).toBe(destinationKey("/strategy?tab=picks", BASE));
    expect(destinationKey("/competition/?tab=scouting", BASE)).toBe(destinationKey("/competition?tab=scouting&orgId=team-1", BASE));
  });

  it("keeps different tabs and different in-page targets apart", () => {
    expect(destinationKey("/competition?tab=scouting", BASE)).not.toBe(destinationKey("/competition?tab=strategy", BASE));
    expect(destinationKey("#add", BASE)).not.toBe(destinationKey("#edit", BASE));
    // An in-page target is this page: it is not the same as the page itself.
    expect(destinationKey("#add", BASE)).toBe("https://vantage.test/dossier#add");
  });

  it("recognizes exact hub aliases, including the promoted pick desk, without hiding other contexts", () => {
    const offered = ["/competition?tab=picks&orgId=team-1", "/competition?tab=scouting", "/team?tab=todos"];
    expect(duplicateNextActions([
      "/strategy?tab=picks", "/scouting?orgId=team-1", "/work", "/scouting?orgId=team-2",
      "/scouting?eventKey=2027practice", "/scouting?matchKey=qm3", "/scouting#report", "/strategy",
    ], offered, BASE)).toEqual([true, true, true, false, false, false, false, false]);
    expect(duplicateNextActions(["/todos", "/tasks/one?orgId=team-1"], ["/team?tab=todos", "/tasks/one"], BASE, false))
      .toEqual([false, false]);
    expect(duplicateNextActions(["/competition?tab=scouting", "/competition?orgId=a&tab=scouting"],
      ["/competition?orgId=b&tab=scouting"], "https://vantage.test/dashboard")).toEqual([false, false]);
  });

  it("never substitutes a scoped task for a global, external or file action", () => {
    const paths = ["/admin?orgId=team-1", "/workspace?next=%2Fteam&orgId=team-1",
      "https://other.test/team?orgId=team-1", "/api/scouting/export?orgId=team-1", "/forms/report.pdf"];
    expect(duplicateNextActions(paths, ["/admin", "/workspace?next=%2Fteam", ...paths.slice(2)], BASE)).toEqual(paths.map(() => false));
  });

  it("marks the actions the related links already offer and keeps the rest", () => {
    const actions = ["/dossier?orgId=team-1", "/competition?tab=strategy&orgId=team-1", "/team/data?orgId=team-1"];
    const related = ["/intel?orgId=team-1", "/competition?orgId=team-1&tab=strategy"];
    expect(duplicateNextActions(actions, related, BASE)).toEqual([false, true, false]);
  });

  it("marks a second next action to the same place", () => {
    expect(duplicateNextActions(["#add", "#add", "/hours"], [], BASE)).toEqual([false, true, false]);
  });

  it("never hides something it cannot read as a destination", () => {
    expect(duplicateNextActions(["mailto:coach@example.test", "javascript:void(0)"], ["mailto:coach@example.test"], BASE)).toEqual([false, false]);
  });
});
