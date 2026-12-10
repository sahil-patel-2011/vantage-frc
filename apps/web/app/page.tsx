import type { Metadata } from "next";
import { WaitlistSection } from "../components/marketing/waitlist-section";
import { MarketingHeroActions, SiteFooter, SiteHeader } from "../components/marketing/site-header";
import { FAQ } from "../components/marketing/faq";
import { DashboardDemo } from "../components/marketing/dashboard-demo";
import { WorkspaceTour } from "../components/marketing/workspace-tour";
import { ScoutingComparison } from "../components/marketing/scouting-comparison";
import { marketingPageMetadata, organizationSoftwareJsonLd } from "../lib/marketing/seo";
import "./field-guide.css";

export const revalidate = 86_400;

export const metadata: Metadata = marketingPageMetadata({
  title: "Vantage — your FRC team, connected",
  description:
    "A workspace for FIRST Robotics Competition teams. Plan build nights, connect CAD and code, scout offline and turn match reports into strategy.",
  path: "/",
});

export default function Home() {
  const entityLd = organizationSoftwareJsonLd();
  return (
    <div className="marketing-site marketing-lux field-home">
      <SiteHeader />
      <main>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(entityLd) }} />

        <section className="mx-hero" aria-labelledby="mx-hero-title">
          <div className="mx-wrap">
            <div className="mx-hero-copy">
              <p className="field-kicker">For FIRST Robotics Competition teams</p>
              <h1 className="mx-display" id="mx-hero-title">
                <span>From the shop</span> <span>to the field.</span>
              </h1>
            </div>
            <div className="field-intro-actions">
              <p className="mx-lead">Pick a scouting station, check the alliance matchup and hand the drive team a plan. The same dashboard keeps the shop schedule and pit tasks in reach.</p>
              <MarketingHeroActions />
              <p className="field-access-note">Free for FRC teams. No credit card needed.</p>
            </div>
            <DashboardDemo />
          </div>
        </section>

        <WorkspaceTour />
        <ScoutingComparison />
        <section className="field-privacy" id="trust" aria-labelledby="trust-title"><div className="mx-wrap">
          <div><p className="field-kicker">Team records</p><h2 className="mx-h2" id="trust-title">You choose what leaves the pit.</h2></div>
          <div><p>New teams start with private scouting. Team leaders can share structured observations with a partner or the wider scouting network. Scout names and free-text notes stay out of those reports.</p>
            <a className="mx-link" href="/privacy">How your data is used</a></div>
        </div></section>
        <FAQ />
        <WaitlistSection />
      </main>
      <SiteFooter />
    </div>
  );
}
