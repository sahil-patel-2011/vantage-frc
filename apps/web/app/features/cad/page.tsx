import type { Metadata } from "next";
import { MarketingRouteActions, SiteFooter, SiteHeader } from "../../../components/marketing/site-header";
import { marketingPageMetadata } from "../../../lib/marketing/seo";
import { ProductFigure } from "../../../components/marketing/product-capture";

export const metadata: Metadata = marketingPageMetadata({
  title: "CAD agent — Vantage",
  description:
    "Describe a part, and Vantage proposes each CAD step in Onshape or Fusion 360. Nothing changes until someone on your team approves it.",
  path: "/features/cad",
});

const steps = [
  {
    title: "Describe the part",
    copy: "Say what it has to do, what it attaches to and any limits. You check the short brief before anything is drawn.",
  },
  {
    title: "Connect once",
    copy: "Connect an Onshape account or configure the local Fusion connector. Select a document and check the connection before starting a job.",
  },
  {
    title: "Approve each step",
    copy: "Vantage proposes one change at a time and waits. You approve it, change it, or stop.",
  },
] as const;

export default function CadFeaturePage() {
  return (
    <div className="marketing-site marketing-lux">
      <SiteHeader />
      <main className="route-page">
        <header className="lux-route-hero has-visual">
          <p className="lux-kicker">CAD agent</p>
          <h1>CAD starts with a brief.</h1>
          <p>
            Confirm a design brief, connect Onshape or a local Fusion installation, and select your document.
            CAD editing stays in those specialist tools. Nothing changes in your CAD until a person on your team approves the step.
          </p>
          <MarketingRouteActions
            companion={{ href: "/features", label: "All features", variant: "secondary" }}
          />
          <div className="lux-route-hero-visual"><ProductFigure screen="build" caption="Build · the FRCDesign setup guide inside Vantage." /></div>
        </header>

        <section className="lux-showcase">
          <div className="lux-content">
            <header className="lux-section-head">
              <h2>Describe. Connect. Approve.</h2>
              <p>It lives in the Build area of Vantage, under CAD.</p>
            </header>
            <ul className="lux-feature-grid">
              {steps.map((step) => (
                <li key={step.title}>
                  <strong>{step.title}</strong>
                  <span>{step.copy}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="technical-note lux-content">
          <h2>Your team still engineers the robot.</h2>
          <p>Check fit, loads, materials, game rules and safety yourselves. The AI helps draw; it does not sign off.</p>
        </section>

        <section className="lux-pricing">
          <div>
            <h2>Related.</h2>
            <p>
              <a href="/features/strategy">Strategy & Ask AI</a> · <a href="/features/code">Code Coach</a> ·{" "}
              <a href="/pricing">Cost</a>
            </p>
          </div>
          <MarketingRouteActions
            className="pricing-preview-actions"
            guestLabel="Join the waitlist"
            companion={{ href: "/workflow", label: "How it works", variant: "secondary" }}
          />
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
