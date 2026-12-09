import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PRODUCT_HUBS } from "../../nav/hubs";

const APP = join(__dirname, "../../../app");
const SCAN = join(APP, "vantage-scan");
// Public code entry deliberately uses the focused invitation shell, not a
// product workspace overlay. Its layout is covered by team-join-code.spec.ts.
// The account-check recovery page (access-unavailable) reuses that same shell
// (join-team.css) outside any product workspace. The outage console (status/outage) is
// opened while the database is down and brings its own small stylesheet, no product shell.
// Account recovery (account-recovery) is a signed-out page in the sign-in card, like sign-in.
// brand serves PNGs (home-screen icon, email logo): image routes, no page to style.
const SKIP = new Set(["win-kit", "lovat-kit", "agent-kit", "api", "vantage-scan", ".well-known", "join-team", "signup", "access-unavailable", "status", "account-recovery", "brand"]);

describe("vantage scan hub overlays", () => {
  const hubs = readdirSync(APP).filter((name) => {
    if (SKIP.has(name)) return false;
    try {
      return statSync(join(APP, name)).isDirectory();
    } catch {
      return false;
    }
  });

  it("covers every product route directory with a scoped overlay", () => {
    const missing = hubs.filter((hub) => !existsSync(join(SCAN, `${hub}.css`)));
    expect(missing, missing.join(", ")).toEqual([]);
  });

  it("does not overlay leftover kits", () => {
    expect(existsSync(join(SCAN, "win-kit.css"))).toBe(false);
    expect(existsSync(join(SCAN, "lovat-kit.css"))).toBe(false);
    expect(existsSync(join(SCAN, "agent-kit.css"))).toBe(false);
  });

  it("scopes hub rules and keeps empty honest", () => {
    const dashboard = readFileSync(join(SCAN, "dashboard.css"), "utf8");
    expect(dashboard).toContain(".scan-hub--dashboard");
    expect(dashboard).toContain("Empty stays empty");
    expect(dashboard).not.toContain("Choose tools");
    const scouting = readFileSync(join(SCAN, "scouting.css"), "utf8");
    expect(scouting).toContain("THIS MATCH");
    const team = readFileSync(join(SCAN, "team.css"), "utf8");
    expect(team).toContain(".product-hub--team");
  });

  it("only targets hub classes a page actually renders", () => {
    // ProductHubShell renders product-hub--<id> / scan-hub--<id> for PRODUCT_HUBS; the
    // dashboard and onboarding pages set scan-hub--dashboard / scan-hub--onboarding.
    const rendered = new Set([...PRODUCT_HUBS.map((hub) => hub.id), "dashboard", "onboarding"]);
    const stray: string[] = [];
    for (const name of readdirSync(SCAN).filter((file) => file.endsWith(".css"))) {
      const css = readFileSync(join(SCAN, name), "utf8");
      for (const match of css.matchAll(/\.(?:product-hub|scan-hub)--([a-z0-9-]+)/g)) {
        if (!rendered.has(match[1])) stray.push(`${name}: ${match[0]}`);
      }
    }
    expect(stray, stray.slice(0, 10).join("\n")).toEqual([]);
  });

  it("barrels every overlay from hubs.css without leftover kits", () => {
    const barrel = readFileSync(join(SCAN, "hubs.css"), "utf8");
    expect(barrel).toContain('@import "./dashboard.css"');
    expect(barrel).toContain('@import "./scouting.css"');
    expect(barrel).toContain('@import "./cad.css"');
    expect(barrel).toContain('@import "./files.css"');
    expect(barrel).not.toContain("win-kit");
    expect(barrel).not.toContain("lovat-kit");
  });
});
