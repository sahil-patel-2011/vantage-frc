import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { HOME_FILM } from "../product-films";

const WEB = join(__dirname, "..", "..");

function src(rel: string) {
  return readFileSync(join(WEB, rel), "utf8");
}

describe("marketing chrome", () => {
  it("landing hero offers one primary CTA while sign-in stays in the navigation", () => {
    const page = src("app/page.tsx");
    expect(page).toMatch(/export const revalidate = 86_400/);
    // Slice the hero section, not the imports at the top of the file.
    const heroStart = page.indexOf('className="mx-hero"');
    const heroEnd = page.indexOf("<WorkspaceTour");
    expect(heroStart).toBeGreaterThan(-1);
    expect(heroEnd).toBeGreaterThan(heroStart);
    const hero = page.slice(heroStart, heroEnd);
    expect(hero).toMatch(/<MarketingHeroActions \/>/);
    expect(hero).not.toMatch(/mx-btn|button secondary/);
    expect(hero).not.toMatch(/Request access/);
    const actions = src("components/marketing/site-header.tsx");
    const links = src("lib/marketing/account-links.ts");
    expect(actions).toMatch(/MarketingHeroActions/);
    expect(links).toMatch(/Join the waitlist/);
    expect(links).toMatch(/Tour the workspace/);
    expect(links).toMatch(/Open your team/);
    expect(links).toMatch(/href: "\/dashboard"/);
  });

  it("tells the season once, in order, without fake metrics", () => {
    const page = src("app/page.tsx");
    const order = ["<DashboardDemo", "<WorkspaceTour", "<ScoutingComparison", 'id="trust"', "<FAQ", "<WaitlistSection"].map((tag) =>
      page.indexOf(tag),
    );
    expect(order.every((at) => at > -1)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    const sections = src("components/marketing/workspace-tour.tsx");
    for (const part of ["scout", "strategy", "picks", "plan", "build"]) expect(sections).toContain(`id:"${part}"`);
    for (const file of ["components/marketing/workspace-tour.tsx", "components/marketing/scouting-comparison.tsx"]) {
      const text = src(file);
      expect(text).not.toMatch(/\b\d{2,}%|\b\d{3,}\s+teams\b|trusted by|rated \d|\d\.\d stars/i);
    }
  });

  it("ships real locally captured media and independently sourced comparison copy", () => {
    const art = src("components/marketing/dashboard-demo.tsx");
    expect(art).toContain("Recorded in a practice workspace");
    expect(art).toContain("prefers-reduced-motion");
    expect(art).not.toContain("<iframe");
    for (const suffix of ["", "-phone"]) {
      for (const name of ["home","scout","forecast","picks","plan","build"]) {
        expect(readFileSync(join(WEB,`public/product-tour/${name}${suffix}.webp`)).subarray(8,12).toString()).toBe("WEBP");
      }
      const movie = readFileSync(join(WEB, "public", suffix ? HOME_FILM.phone : HOME_FILM.desktop));
      expect(movie.subarray(4,8).toString()).toBe("ftyp");
      expect(movie.length).toBeLessThan(750_000);
    }
    const comparison = src("components/marketing/scouting-comparison.tsx");
    expect(comparison).toContain("https://lovat.app/");
    expect(comparison).toContain("https://github.com/PWNAGERobotics/ScoutingPASS");
  });

  it("public previews disclose their purpose without invented data or inaccessible links", () => {
    for (const route of ["for-teams", "workflow", "features/strategy","features/cad"]) {
      const page=src(`app/${route}/page.tsx`);
      expect(page).toMatch(/<ProductFigure screen=/);
      expect(page).not.toContain('className="lux-route-hero-visual" aria-hidden="true"');
    }
  });

  it("describes current costs consistently in machine-readable offers", () => {
    const seo = src("lib/marketing/seo.ts");
    expect(seo).toContain("Vantage has no subscription charge");
    expect(seo).toContain("external provider charges are separate");
    expect(seo).not.toContain("Paid plans add Vantage-hosted AI");
  });

  it("pricing and for-teams keep one hero primary and point leftover to waitlist or sign-in", () => {
    const pricing = src("app/pricing/page.tsx");
    const forTeams = src("app/for-teams/page.tsx");
    expect(pricing).toMatch(/Join the waitlist/);
    expect(pricing).not.toMatch(/\/team\/ai-keys/);
    expect(pricing).not.toMatch(/Request access/);
    expect(forTeams).not.toMatch(/\bSame org\b/);
    expect(forTeams).not.toMatch(/Start free/);
    expect(forTeams).toMatch(/MarketingRouteActions/);
    expect(src("components/marketing/site-header.tsx")).toMatch(/Already invited\? Sign in/);
  });

  it("gives the phone menu one pinned action, a focus trap, Escape, a scrim and a scroll lock", () => {
    const header = src("components/marketing/site-header.tsx");
    expect(header).toMatch(/role="dialog"/);
    expect(header).toMatch(/aria-modal="true"/);
    expect(header).toMatch(/aria-expanded=\{menu\.open\}/);
    expect(header).toMatch(/event\.key === "Escape"/);
    expect(header).toMatch(/event\.key !== "Tab"/);
    expect(header).toMatch(/className="mx-menu-scrim"[^>]*onClick/);
    expect(header).toMatch(/root\.style\.overflow = "hidden"/);
    expect(header).toMatch(/buttonRef\.current\?\.focus/);
    const foot = header.slice(header.indexOf('className="mx-menu-foot"'), header.indexOf("export function SiteFooter"));
    expect(foot.match(/className="mx-btn"/g)).toHaveLength(1);
  });
});
