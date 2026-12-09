"use client";

import { Button, EmptyState, PageHeader } from "../../components/ui";
import { OfflineBanner } from "../../components/offline-banner";
import { hubHref } from "../../lib/nav/hubs";
import { withOrgHref } from "../../lib/nav/product-nav";
import type { LoadFailureCopy } from "../../lib/ui/load-failure";
import { batteryCrumbs, type HubEmbed, type ReadyView } from "./batteries-model";
import { teamProseLabel } from "../../components/app-shell-model";

export function BatteryTools({ orgId, embed }: { orgId: string; embed: HubEmbed | null }) {
  return (
    <details className="batt-tools">
      <summary data-disclosure>Related tools</summary>
      <nav aria-label="Related battery tools">
        <a href={withOrgHref("/battery-rotation", orgId)}>Charge plan</a>
        <a href={withOrgHref("/pit", orgId)}>Robot status</a>
        <a href={hubHref(embed === "team" ? "/team" : "/build", "fmea", orgId)}>Failure log</a>
        <a href={withOrgHref("/battery-health-forecast", orgId)}>Battery health forecast</a>
        {!embed ? <>
          <a href={hubHref("/team", "practice", orgId)}>Practice</a>
          <a href={hubHref("/team", "messages", orgId)}>Chat</a>
          <a href={hubHref("/team", "knowledge", orgId)}>Playbook</a>
          <a href={hubHref("/build", "kickoff", orgId)}>Kickoff</a>
          <a href={hubHref("/competition", "command", orgId)}>Event day</a>
        </> : null}
      </nav>
    </details>
  );
}

export function BatteriesLoadShell({
  embed,
  failure,
  onRetry,
  fromCache = false,
  cachedAt = null,
}: {
  embed: HubEmbed | null;
  failure: LoadFailureCopy | null;
  onRetry: () => void;
  fromCache?: boolean;
  cachedAt?: string | null;
}) {
  return (
    <main className="module-page batt-page">
      <PageHeader breadcrumbs={batteryCrumbs(embed)} title="Batteries" />
      <OfflineBanner feature="Batteries" fromCache={fromCache} cachedAt={cachedAt} />
      <EmptyState
        title={failure ? failure.title : "Loading batteries…"}
        description={failure ? failure.description : undefined}
        soft
        aria-busy={!failure}
      >
        {failure?.primary ? (
          <Button as="a" variant="primary" href={failure.primary.href}>
            {failure.primary.label}
          </Button>
        ) : null}
        {failure?.showRetry ? (
          <Button variant="secondary" type="button" onClick={onRetry}>
            Retry
          </Button>
        ) : null}
      </EmptyState>
    </main>
  );
}

export function BatteriesSetupShell({
  embed,
  message,
  fromCache,
  cachedAt,
}: {
  embed: HubEmbed | null;
  message: string;
  fromCache: boolean;
  cachedAt: string | null;
}) {
  return (
    <main className="module-page batt-page">
      <PageHeader
        breadcrumbs={batteryCrumbs(embed)}
        title="Batteries"
        description="Track charge cycles, assignment, and competition readiness for every pack — from real logs only."
      />
      <OfflineBanner feature="Batteries" fromCache={fromCache} cachedAt={cachedAt} />
      <EmptyState title="Choose your team" description={message} badge="Needs setup" badgeTone="setup" soft>
        <Button as="a" variant="primary" href="/workspace">
          Choose your team
        </Button>
      </EmptyState>
    </main>
  );
}

export function BatteriesReadyHeader({
  embed,
  view,
  fromCache,
  cachedAt,
  error,
  okMessage,
}: {
  embed: HubEmbed | null;
  view: ReadyView;
  fromCache: boolean;
  cachedAt: string | null;
  error: string;
  okMessage: string;
}) {
  return (
    <>
      <PageHeader
        breadcrumbs={batteryCrumbs(embed)}
        title="Batteries"
        description={
          <>
            Charge cycles, assignment, and event readiness for {teamProseLabel(view.context.teamNumber, view.context.orgName) ?? "your team"}. Internal resistance and cycle counts come from the charges your team logs.
          </>
        }
      />
      <OfflineBanner feature="Batteries" fromCache={fromCache} cachedAt={cachedAt} />
      {error ? (
        <p className="batt-alert" role="alert">
          {error}
        </p>
      ) : null}
      {okMessage ? (
        <p className="batt-alert ok" role="status">
          {okMessage}
        </p>
      ) : null}
    </>
  );
}

export function BatteriesSummary({ view }: { view: ReadyView }) {
  return (
    <section className="batt-summary" aria-label="Fleet summary">
      <article className="batt-summary-tile">
        <strong>{view.summary.active}</strong>
        <span>Active batteries</span>
      </article>
      <article className="batt-summary-tile ready">
        <strong>{view.summary.competitionReady}</strong>
        <span>Competition ready</span>
      </article>
      <article className={`batt-summary-tile${view.summary.needAttention ? " warn" : ""}`}>
        <strong>{view.summary.needAttention}</strong>
        <span>Need attention</span>
      </article>
      <article className="batt-summary-tile ready">
        <strong>{view.summary.cartReady}</strong>
        <span>Cart ready</span>
      </article>
      <article className={`batt-summary-tile${view.summary.cartCooling ? " warn" : ""}`}>
        <strong>{view.summary.cartCooling}</strong>
        <span>Cooling</span>
      </article>
    </section>
  );
}
