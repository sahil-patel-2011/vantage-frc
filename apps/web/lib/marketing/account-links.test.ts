import { describe, expect, it } from "vitest";
import {
  marketingDesktopWebLink,
  marketingFooterAccountLink,
  marketingShowsAdminLink,
  marketingHeaderLinks,
  marketingHeroLinks,
  marketingRoutePrimary,
} from "./account-links";

describe("marketing account links", () => {
  it("offers account creation only when the live signup gate is open, retaining member links", () => {
    expect(marketingHeaderLinks(false, true)).toEqual([{ href: "/signin", label: "Sign in" }, { href: "/signup", label: "Get started", primary: true }]);
    expect(marketingHeaderLinks(true, true)).toEqual([{ href: "/dashboard", label: "Open your team", primary: true }]);
  });
  it("sends a guest to sign in and the waitlist", () => {
    expect(marketingHeaderLinks(false).map((link) => link.label)).toEqual([
      "Sign in",
      "Join the waitlist",
    ]);
    expect(marketingHeaderLinks(false).find((link) => link.primary)?.href).toBe("/#waitlist");
    expect(marketingHeroLinks(false)).toEqual([
      { href: "/signup", label: "Get started", primary: true },
      { href: "#season", label: "Tour the workspace" },
    ]);
    expect(marketingHeroLinks(false).filter((link) => link.primary)).toHaveLength(1);
    expect(marketingFooterAccountLink(false)).toEqual({ href: "/signin", label: "Sign in" });
  });

  it("sends a signed-in member to the team home", () => {
    for (const links of [marketingHeaderLinks(true), marketingHeroLinks(true)]) {
      expect(links).toEqual([{ href: "/dashboard", label: "Open your team", primary: true }]);
    }
    expect(marketingFooterAccountLink(true)).toEqual({
      href: "/dashboard",
      label: "Open your team",
    });
    expect(marketingRoutePrimary(true)).toEqual({
      href: "/dashboard",
      label: "Open your team",
      primary: true,
    });
    expect(marketingDesktopWebLink(true).href).toBe("/dashboard");
  });

  it("keeps route and desktop guests on the waitlist and sign-in", () => {
    expect(marketingRoutePrimary(false, {href:"/#waitlist",label:"Request access"}, true)).toEqual({href:"/signup",label:"Get started",primary:true});
    expect(marketingRoutePrimary(false, {href:"/desktop",label:"Download"}, true).href).toBe("/desktop");
    expect(marketingRoutePrimary(false)).toEqual({
      href: "/#waitlist",
      label: "Join the waitlist",
      primary: true,
    });
    expect(marketingRoutePrimary(false, { label: "Join waitlist" }).label).toBe("Join waitlist");
    expect(marketingDesktopWebLink(false)).toEqual({
      href: "/signin",
      label: "Sign in on the web",
      primary: true,
    });
    expect(marketingShowsAdminLink("owner")).toBe(true);
    expect(marketingShowsAdminLink("admin")).toBe(true);
    expect(marketingShowsAdminLink("member")).toBe(false);
    expect(marketingShowsAdminLink(null)).toBe(false);
  });
});
