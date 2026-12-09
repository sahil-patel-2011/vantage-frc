"use client";

import { staleCopyNotice, staleCopyProps } from "../../lib/ui/stale-copy";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { OfflineBanner } from "../../components/offline-banner";
import {
  EmptyState,
  ErrorState,
  FormGrid,
  FormRow,
  PageHeader,
  Panel,
  SoftBlockSkeleton,
  StatTile, Button, askConfirm } from "../../components/ui";
import { AskAiButton } from "../../components/ask-ai-button";
import { UsageCutoffBanner, resolveCutoffErrorCode } from "../../components/usage-cutoff-banner";
import {
  MATCHING_GIFT_PLEDGE_STATUSES,
  MATCHING_GIFT_RELATIONSHIPS,
  pledgeStatusLabel,
  relationshipLabel,
} from "../../lib/matching-gift-finder";
import type { MatchingGiftFinderView } from "../../lib/matching-gift-finder/compute-matching-gift-finder";
import type { MatchingGiftPledgeStatus, MatchingGiftRelationship } from "../../lib/matching-gift-finder/types";
import {
  MATCHING_GIFT_FINDER_RELATED_INCLUDE,
  classifyMatchingGiftFinderShell,
  formatMatchingGiftFinderMetric,
  matchingGiftFinderNextActions,
  matchingGiftFinderRelatedLinks,
  matchingGiftFinderSetupSteps,
  matchingGiftFinderShellCopy,
  shouldShowMatchingGiftFinderSummaryTiles,
  type MatchingGiftFinderNextAction,
  type MatchingGiftFinderShellKind,
} from "../../lib/matching-gift-finder/matching-gift-finder-related";
import { hubWorkbenchHref } from "../../lib/nav/hubs";
import { FEATURE_API_TIMEOUT_MS } from "../../lib/nav/resolve-org";
import { getFeatureSnapshot, putFeatureSnapshot } from "../../lib/offline/feature-cache";
import "./matching-gift-finder.css";

type LiveView = Extract<MatchingGiftFinderView, { status: "live" }>;

function isMatchingGiftFinderView(value: unknown): value is MatchingGiftFinderView {
  if (!value || typeof value !== "object") return false;
  const status = (value as { status?: unknown }).status;
  return status === "setup_required" || status === "live";
}

async function persistMatchingGiftFinderSnapshot(
  orgHint: string,
  data: MatchingGiftFinderView,
): Promise<void> {
  const cacheOrg =
    "orgId" in data && typeof data.orgId === "string" && data.orgId.trim() ? data.orgId : orgHint;
  if (!cacheOrg) return;
  try {
    await putFeatureSnapshot("matching-gift-finder", cacheOrg, data);
    if (!orgHint) await putFeatureSnapshot("matching-gift-finder", "_", data);
  } catch {
    // Live Matching Gift Finder already painted; IndexedDB is best-effort.
  }
}

function RelatedStrip({ orgId }: { orgId?: string | null }) {
  const links = matchingGiftFinderRelatedLinks(orgId, {
    include: [...MATCHING_GIFT_FINDER_RELATED_INCLUDE],
  });
  if (!links.length) return null;
  return (
    <nav className="product-hub-related mgf-related" aria-label="Related business tools">
      {links.map((link) => (
        <a key={link.id} href={link.href}>{link.label}</a>
      ))}
    </nav>
  );
}

function NextActionsPanel({ actions }: { actions: MatchingGiftFinderNextAction[] }) {
  if (!actions.length) return null;
  return (
    <section className="app-card soft-panel edc-next-actions mgf-next-actions" aria-label="Next actions">
      <header>
        <h2>Next actions</h2>
      </header>
      <ol>
        {actions.map((action) => (
          <li key={action.id} className={action.primary ? "primary" : undefined}>
            <a className="edc-next-action" href={action.href}>
              <strong>{action.label}</strong>
              <span>{action.detail}</span>
            </a>
          </li>
        ))}
      </ol>
    </section>
  );
}

function GiftShell({
  description,
  orgId,
  shell,
  error,
  onRetry,
  children,
}: {
  description: string;
  orgId?: string | null;
  shell: MatchingGiftFinderShellKind;
  error?: string;
  onRetry?: () => void;
  children?: ReactNode;
}) {
  const actions = matchingGiftFinderNextActions({ orgId, shell });
  const copy = matchingGiftFinderShellCopy(shell);
  const businessHref = hubWorkbenchHref("business", "matching-gift-finder", orgId);
  const setup = shell === "setup" ? matchingGiftFinderSetupSteps(orgId)[0] : null;

  return (
    <main className="module-page mgf-page soft-gate">
      <PageHeader
        breadcrumbs={
          <>
            <a href={businessHref}>Business</a>
            {" / Matching Gift Finder"}
          </>
        }
        title="Matching Gift Multiplier Finder"
        description={description}
      >
        <RelatedStrip orgId={orgId} />
      </PageHeader>
      {children}
      {shell === "loading" ? (
        <div role="status" aria-busy="true" aria-label="Loading matching gift finder">
          <SoftBlockSkeleton lines={4} />
        </div>
      ) : shell === "error" ? (
        <ErrorState message={error ?? copy.description} onRetry={onRetry} />
      ) : (
        <EmptyState
          soft
          badge={copy.badge}
          badgeTone="setup"
          title={copy.title}
          description={error ?? copy.description}
        >
          {setup ? (
            <Button as="a" variant="primary" href={setup.href}>
              {setup.label}
            </Button>
          ) : null}
          {shell === "empty" ? (
            <Button as="a" variant="secondary" href="#matching-gift-contacts">Add a household contact</Button>
          ) : null}
        </EmptyState>
      )}
      {shell === "ready" ? <NextActionsPanel actions={actions} /> : null}
    </main>
  );
}

export default function MatchingGiftFinderClient() {
  const [view, setView] = useState<MatchingGiftFinderView | null>(null);
  const [error, setError] = useState("");
  const [fetchFailed, setFetchFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [cutoffCode, setCutoffCode] = useState<string | null>(null);
  const [fromCache, setFromCache] = useState(false);
  const [cachedAt, setCachedAt] = useState<string | null>(null);
  const viewRef = useRef<MatchingGiftFinderView | null>(null);
  viewRef.current = view;

  const load = useCallback(() => {
    void (async () => {
      const params = new URLSearchParams(window.location.search);
      const urlOrg = params.get("orgId")?.trim() ?? "";
      let hadCache = Boolean(viewRef.current);
      try {
        const cached = await getFeatureSnapshot<MatchingGiftFinderView>(
          "matching-gift-finder",
          urlOrg || "_",
        );
        if (!viewRef.current && cached?.data && isMatchingGiftFinderView(cached.data)) {
          setView(cached.data);
          setFromCache(true);
          setCachedAt(cached.cachedAt);
          hadCache = true;
        }
      } catch {
        // IndexedDB missing or blocked; live fetch still runs.
      }
      setFetchFailed(false);
      setError("");
      const query = new URLSearchParams();
      if (urlOrg) query.set("orgId", urlOrg);
      try {
        const response = await fetch(
          `/api/matching-gift-finder${query.toString() ? `?${query.toString()}` : ""}`,
          {
            cache: "no-store",
            signal: AbortSignal.timeout(FEATURE_API_TIMEOUT_MS),
          },
        );
        const data = (await response.json()) as MatchingGiftFinderView | { error?: string };
        if (!response.ok || !isMatchingGiftFinderView(data)) {
          if (hadCache || viewRef.current) {
            setFromCache(true);
            setError(staleCopyNotice("Matching Gift Finder"));
            setFetchFailed(false);
          } else {
            setFetchFailed(true);
          }
          return;
        }
        setView(data);
        setFromCache(false);
        setCachedAt(null);
        await persistMatchingGiftFinderSnapshot(urlOrg, data);
      } catch {
        if (hadCache || viewRef.current) {
          setFromCache(true);
          setError(staleCopyNotice("Matching Gift Finder"));
          setFetchFailed(false);
        } else {
          setFetchFailed(true);
        }
      }
    })();
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const orgId = view && "orgId" in view ? view.orgId : null;
  const contactCount = view?.status === "live" ? view.contacts.length : 0;
  const matchCount = view?.status === "live" ? view.matches.length : 0;

  const shell = classifyMatchingGiftFinderShell({
    loading: view == null && !fetchFailed,
    fetchFailed,
    status: view?.status ?? null,
    orgId,
    contactCount,
  });
  const shellCopy = matchingGiftFinderShellCopy(shell);
  const nextActions = matchingGiftFinderNextActions({
    orgId,
    shell: shell === "empty" ? "ready" : shell,
    contactCount,
    matchCount,
  });
  const relatedLinks = matchingGiftFinderRelatedLinks(orgId, {
    include: [...MATCHING_GIFT_FINDER_RELATED_INCLUDE],
  });
  const businessHref = hubWorkbenchHref("business", "matching-gift-finder", orgId);
  const showTiles = shouldShowMatchingGiftFinderSummaryTiles(contactCount);

  const mutate = useCallback(
    async (payload: Record<string, unknown>) => {
      if (!orgId || busy) return;
      setBusy(true);
      setError("");
      setCutoffCode(null);
      try {
        const response = await fetch("/api/matching-gift-finder", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ orgId, ...payload }),
          signal: AbortSignal.timeout(FEATURE_API_TIMEOUT_MS),
        });
        const data = (await response.json()) as MatchingGiftFinderView | { error?: string; code?: string };
        if (!response.ok || !isMatchingGiftFinderView(data)) {
          const cutoff = resolveCutoffErrorCode(response.status, data);
          if (cutoff) {
            setCutoffCode(cutoff);
            setError("AI usage limit reached — raise budgets or wait for the billing period to reset.");
            return;
          }
          setError("error" in data && data.error ? data.error : "That didn't go through. Check your connection and try again.");
          return;
        }
        setView(data);
        void persistMatchingGiftFinderSnapshot(orgId, data);
      } catch {
        setError("Network error — please try again.");
      } finally {
        setBusy(false);
      }
    },
    [orgId, busy],
  );

  if (shell === "loading") {
    return (
      <GiftShell description={shellCopy.description} orgId={null} shell="loading">
        <OfflineBanner feature="Matching Gift Finder" fromCache={fromCache} cachedAt={cachedAt} />
      </GiftShell>
    );
  }

  if (shell === "error") {
    return (
      <GiftShell
        description={shellCopy.description}
        orgId={orgId}
        shell="error"
        error={error || shellCopy.description}
        onRetry={() => load()}
      >
        <OfflineBanner feature="Matching Gift Finder" fromCache={fromCache} cachedAt={cachedAt} />
      </GiftShell>
    );
  }

  if (shell === "setup") {
    return (
      <GiftShell
        description={view?.status === "setup_required" ? view.message : shellCopy.description}
        orgId={orgId}
        shell="setup"
      >
        <OfflineBanner feature="Matching Gift Finder" fromCache={fromCache} cachedAt={cachedAt} />
      </GiftShell>
    );
  }

  if (shell === "empty" || view?.status !== "live") {
    return (
      <GiftShell description={shellCopy.description} orgId={orgId} shell="empty">
        <OfflineBanner feature="Matching Gift Finder" fromCache={fromCache} cachedAt={cachedAt} />
        <div id="matching-gift-contacts">
          <ContactForm busy={busy} mutate={mutate} />
        </div>
      </GiftShell>
    );
  }

  return (
    <main className="module-page mgf-page">
      <PageHeader
        breadcrumbs={
          <>
            <a href={businessHref}>Business</a>
            {" / Matching Gift Finder"}
          </>
        }
        title="Matching Gift Multiplier Finder"
        description="Match household-employer contacts against employer matching-gift programs, draft HR request letters, and track pledge status."
      >
        {/* One way into AI: Ask AI opens on this page's skill with its records. */}
        <AskAiButton orgId={orgId} />
        <div className="mgf-header-actions">
          {relatedLinks.map((link) => (
            <Button as="a" variant="secondary" key={link.id} href={link.href}>
              {link.label}
            </Button>
          ))}
        </div>
      </PageHeader>

      <OfflineBanner feature="Matching Gift Finder" fromCache={fromCache} cachedAt={cachedAt} />

      {error ? (
        <p {...staleCopyProps(error, "app-muted mgf-status")}>
          {error}
        </p>
      ) : null}
      {orgId && cutoffCode ? <UsageCutoffBanner orgId={orgId} errorCode={cutoffCode} compact /> : null}

      <NextActionsPanel actions={nextActions} />

      {showTiles ? <SummaryTiles view={view} /> : null}

      <div id="matching-gift-matches">
        <MatchesPanel view={view} busy={busy} mutate={mutate} />
      </div>
      <div id="matching-gift-contacts">
        <ContactsPanel view={view} busy={busy} mutate={mutate} />
      </div>
      <div id="matching-gift-programs">
        <ProgramsPanel view={view} busy={busy} mutate={mutate} />
      </div>
      <PledgesPanel view={view} busy={busy} mutate={mutate} />
      <DraftsPanel view={view} busy={busy} mutate={mutate} />
    </main>
  );
}

function SummaryTiles({ view }: { view: LiveView }) {
  const { summary } = view;
  return (
    <section className="mgf-stats" aria-label="Matching gift counts">
      <StatTile label="Contacts w/ employer" value={formatMatchingGiftFinderMetric(summary.contactsWithEmployer, true)} />
      <StatTile label="Programs" value={formatMatchingGiftFinderMetric(summary.totalPrograms, true)} />
      <StatTile label="Unpledged matches" value={formatMatchingGiftFinderMetric(summary.unmatchedMatchCount, true)} />
      <StatTile label="Matched pledges" value={formatMatchingGiftFinderMetric(summary.pledgeCountByStatus.matched, true)} />
    </section>
  );
}

function MatchesPanel({
  view,
  busy,
  mutate,
}: {
  view: LiveView;
  busy: boolean;
  mutate: (payload: Record<string, unknown>) => void;
}) {
  if (view.matches.length === 0) {
    return (
      <EmptyState
        soft
        badge="No matches yet"
        badgeTone="setup"
        title="No employer matches found"
        description="A match appears once a contact's employer name matches a tracked program — add programs below or fill in more employer names."
      />
      );
  }
  return (
    <section className="app-card soft-panel matching-gift-finder-matches" aria-label="Matched employers">
      <h2 style={{ marginTop: 0 }}>Matched employers</h2>
      <ul style={{ listStyle: "none", padding: 0, display: "grid", gap: 10 }}>
        {view.matches.map((match) => (
          <li
            key={`${match.contactId}::${match.program.id}`}
            style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "flex-start", flexWrap: "wrap" }}
          >
            <div>
              <strong>{match.contactName}</strong>
              <small className="app-muted" style={{ display: "block" }}>
                {match.program.employerName} · {match.program.matchRatio}
                {match.program.annualDeadline ? ` · deadline: ${match.program.annualDeadline}` : ""}
              </small>
            </div>
            <div style={{ display: "flex", gap: 6 }}>
              {!match.hasPledge ? (
                <button
                  type="button"
                  className="text-button"
                  disabled={busy}
                  onClick={() =>
                    mutate({
                      action: "upsert-pledge",
                      contactId: match.contactId,
                      programId: match.program.id,
                      status: "identified",
                    })
                  }
                >
                  Track pledge
                </button>
              ) : (
                <span className="app-muted">Pledge tracked</span>
              )}
              <button
                type="button"
                className="text-button"
                disabled={busy}
                onClick={() =>
                  mutate({ action: "generate-draft", contactId: match.contactId, programId: match.program.id })
                }
              >
                Draft HR letter
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function ContactForm({
  busy,
  mutate,
}: {
  busy: boolean;
  mutate: (payload: Record<string, unknown>) => void;
}) {
  const empty = useMemo(
    () => ({ fullName: "", relationship: "parent" as MatchingGiftRelationship, employerName: "", email: "", notes: "" }),
    [],
  );
  const [form, setForm] = useState(empty);
  const set = (key: keyof typeof form) => (event: { target: { value: string } }) =>
    setForm((prev) => ({ ...prev, [key]: event.target.value }));

  return (
    <Panel
      as="form"
      onSubmit={(event) => {
        event.preventDefault();
        if (!form.fullName.trim()) return;
        mutate({
          action: "add-contact",
          fullName: form.fullName,
          relationship: form.relationship,
          employerName: form.employerName || undefined,
          email: form.email || undefined,
          notes: form.notes || undefined,
        });
        setForm(empty);
      }}
      style={{ display: "grid", gap: 10, marginTop: 12 }}
    >
      <span className="biz-overline">Household contact</span>
      <h2 style={{ margin: 0 }}>Add contact</h2>
      <FormGrid min={160}>
        <FormRow label="Full name">
          <input value={form.fullName} onChange={set("fullName")} placeholder="Jane Doe" required />
        </FormRow>
        <FormRow label="Relationship">
          <select value={form.relationship} onChange={set("relationship")}>
            {MATCHING_GIFT_RELATIONSHIPS.map((r) => (
              <option key={r} value={r}>
                {relationshipLabel(r)}
              </option>
            ))}
          </select>
        </FormRow>
        <FormRow label="Employer (optional)">
          <input value={form.employerName} onChange={set("employerName")} placeholder="Microsoft" />
        </FormRow>
        <FormRow label="Email (optional)">
          <input type="email" value={form.email} onChange={set("email")} />
        </FormRow>
      </FormGrid>
      <FormRow label="Notes (optional)">
        <textarea value={form.notes} onChange={set("notes")} rows={2} />
      </FormRow>
      <div>
        <Button variant="primary" type="submit" disabled={busy || !form.fullName.trim()}>
          Add contact
        </Button>
      </div>
    </Panel>
  );
}

function ContactsPanel({
  view,
  busy,
  mutate,
}: {
  view: LiveView;
  busy: boolean;
  mutate: (payload: Record<string, unknown>) => void;
}) {
  return (
    <Panel>
      <h2 style={{ marginTop: 0 }}>Household contacts</h2>
      {view.contacts.length === 0 ? (
        <EmptyState soft title="No contacts recorded yet">
          <Button as="a" variant="secondary" href="#matching-gift-contacts">
            Add a household contact
          </Button>
        </EmptyState>
      ) : (
        <ul style={{ listStyle: "none", padding: 0, display: "grid", gap: 10 }}>
          {view.contacts.map((contact) => (
            <li key={contact.id} style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "flex-start" }}>
              <div>
                <strong>{contact.fullName}</strong>
                <small className="app-muted" style={{ display: "block" }}>
                  {relationshipLabel(contact.relationship)}
                  {contact.employerName ? ` · ${contact.employerName}` : " · no employer on file"}
                </small>
              </div>
              <button
                type="button"
                className="text-button"
                disabled={busy}
                onClick={async () => {
                  if (await askConfirm({ title: `Delete contact “${contact.fullName}”?`, body: null, confirmLabel: "Delete contact", tone: "destructive" })) {
                    mutate({ action: "delete-contact", contactId: contact.id });
                  }
                }}
              >
                Delete
              </button>
            </li>
          ))}
        </ul>
      )}
      <ContactForm busy={busy} mutate={mutate} />
    </Panel>
  );
}

function ProgramsPanel({
  view,
  busy,
  mutate,
}: {
  view: LiveView;
  busy: boolean;
  mutate: (payload: Record<string, unknown>) => void;
}) {
  const empty = useMemo(
    () => ({ employerName: "", matchRatio: "1:1", minGiftUsd: "", maxGiftUsd: "", annualDeadline: "", submissionUrl: "", notes: "" }),
    [],
  );
  const [form, setForm] = useState(empty);
  const set = (key: keyof typeof form) => (event: { target: { value: string } }) =>
    setForm((prev) => ({ ...prev, [key]: event.target.value }));

  return (
    <Panel>
      <h2 style={{ marginTop: 0 }}>Employer matching-gift programs</h2>
      <p className="app-muted" style={{ marginTop: 0 }}>
        A starter set of well-known public programs is seeded once — edit ratios/terms or add your own; always verify
        current terms with the employer before submitting a request.
      </p>
      {view.programs.length === 0 ? (
        <EmptyState soft title="No programs tracked yet">
          <Button as="a" variant="secondary" href="#matching-gift-programs">
            Add a program
          </Button>
        </EmptyState>
      ) : (
        <ul style={{ listStyle: "none", padding: 0, display: "grid", gap: 8 }}>
          {view.programs.map((program) => (
            <li key={program.id} style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "flex-start" }}>
              <div>
                <strong>{program.employerName}</strong>
                <small className="app-muted" style={{ display: "block" }}>
                  {program.matchRatio}
                  {program.minGiftUsd != null || program.maxGiftUsd != null
                    ? ` · $${program.minGiftUsd ?? 0}–$${program.maxGiftUsd ?? "?"}`
                    : ""}
                  {program.annualDeadline ? ` · ${program.annualDeadline}` : ""}
                  {program.source === "seed" ? " · seeded" : " · manual"}
                </small>
              </div>
              <button
                type="button"
                className="text-button"
                disabled={busy}
                onClick={async () => {
                  if (await askConfirm({ title: `Delete program “${program.employerName}”?`, body: null, confirmLabel: "Delete program", tone: "destructive" })) {
                    mutate({ action: "delete-program", programId: program.id });
                  }
                }}
              >
                Delete
              </button>
            </li>
          ))}
        </ul>
      )}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!form.employerName.trim()) return;
          mutate({
            action: "add-program",
            employerName: form.employerName,
            matchRatio: form.matchRatio || "1:1",
            minGiftUsd: form.minGiftUsd || undefined,
            maxGiftUsd: form.maxGiftUsd || undefined,
            annualDeadline: form.annualDeadline || undefined,
            submissionUrl: form.submissionUrl || undefined,
            notes: form.notes || undefined,
          });
          setForm(empty);
        }}
        style={{ marginTop: 12, display: "grid", gap: 10 }}
      >
        <FormGrid min={140}>
          <FormRow label="Employer">
            <input value={form.employerName} onChange={set("employerName")} placeholder="Acme Corp" required />
          </FormRow>
          <FormRow label="Match ratio">
            <input value={form.matchRatio} onChange={set("matchRatio")} placeholder="1:1" />
          </FormRow>
          <FormRow label="Min gift ($)">
            <input type="number" min={0} value={form.minGiftUsd} onChange={set("minGiftUsd")} />
          </FormRow>
          <FormRow label="Max gift ($)">
            <input type="number" min={0} value={form.maxGiftUsd} onChange={set("maxGiftUsd")} />
          </FormRow>
          <FormRow label="Deadline note (optional)">
            <input value={form.annualDeadline} onChange={set("annualDeadline")} placeholder="Calendar year of gift" />
          </FormRow>
          <FormRow label="Submission URL (optional)">
            <input value={form.submissionUrl} onChange={set("submissionUrl")} placeholder="https://…" />
          </FormRow>
        </FormGrid>
        <Button variant="secondary" type="submit" disabled={busy || !form.employerName.trim()}>
          Save program
        </Button>
      </form>
    </Panel>
  );
}

function PledgesPanel({
  view,
  busy,
  mutate,
}: {
  view: LiveView;
  busy: boolean;
  mutate: (payload: Record<string, unknown>) => void;
}) {
  return (
    <Panel>
      <h2 style={{ marginTop: 0 }}>Pledge tracking</h2>
      {view.pledges.length === 0 ? (
        <EmptyState
          soft
          badge="No pledges"
          badgeTone="setup"
          title="No pledges tracked yet"
          description="Track a pledge from the Matched employers list above once a contact requests a match."
        />
      ) : (
        <ul style={{ listStyle: "none", padding: 0, display: "grid", gap: 10 }}>
          {view.pledges.map((pledge) => (
            <li key={pledge.id} style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "flex-start", flexWrap: "wrap" }}>
              <div>
                <strong>
                  {pledge.contactName} → {pledge.employerName}
                </strong>
                <small className="app-muted" style={{ display: "block" }}>
                  {pledgeStatusLabel(pledge.status)}
                  {pledge.pledgeAmountUsd != null ? ` · $${pledge.pledgeAmountUsd.toLocaleString()}` : ""}
                  {pledge.requestedOn ? ` · requested ${pledge.requestedOn}` : ""}
                </small>
              </div>
              <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                <select
                  value={pledge.status}
                  disabled={busy}
                  onChange={(event) =>
                    mutate({
                      action: "upsert-pledge",
                      contactId: pledge.contactId,
                      programId: pledge.programId,
                      status: event.target.value as MatchingGiftPledgeStatus,
                      pledgeAmountUsd: pledge.pledgeAmountUsd ?? undefined,
                      requestedOn: pledge.requestedOn ?? undefined,
                      resolvedOn: pledge.resolvedOn ?? undefined,
                    })
                  }
                >
                  {MATCHING_GIFT_PLEDGE_STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {pledgeStatusLabel(status)}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="text-button"
                  disabled={busy}
                  onClick={async () => { if (await askConfirm({ title: "Remove this pledge?", body: `${pledge.contactName}'s pledge is removed.`, confirmLabel: "Remove pledge", tone: "destructive" })) void (mutate({ action: "delete-pledge", pledgeId: pledge.id })); }}
                >
                  Remove
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function DraftsPanel({
  view,
  busy,
  mutate,
}: {
  view: LiveView;
  busy: boolean;
  mutate: (payload: Record<string, unknown>) => void;
}) {
  return (
    <Panel>
      <h2 style={{ marginTop: 0 }}>Drafted HR request letters</h2>
      <p className="app-muted" style={{ marginTop: 0 }}>
        Computed from Matched employers above — a template grounded only in the contact and program
        record, not model output.
      </p>
      {view.drafts.length === 0 ? (
        <EmptyState
          soft
          badge="No drafts yet"
          badgeTone="setup"
          title="No letters drafted yet"
          description="Use “Draft HR letter” on a matched employer above to generate one."
        />
      ) : (
        <ul style={{ listStyle: "none", padding: 0, display: "grid", gap: 14, marginTop: 12 }}>
          {view.drafts.map((draft) => (
            <li key={draft.id} className="app-card soft-panel" style={{ padding: 12 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "flex-start" }}>
                <strong>{draft.subject}</strong>
                <button
                  type="button"
                  className="text-button"
                  disabled={busy}
                  onClick={async () => { if (await askConfirm({ title: "Delete this draft?", body: `“${draft.subject}” is deleted.`, confirmLabel: "Delete draft", tone: "destructive" })) void (mutate({ action: "delete-draft", draftId: draft.id })); }}
                >
                  Delete
                </button>
              </div>
              <p style={{ whiteSpace: "pre-wrap", marginTop: 8 }}>{draft.body}</p>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
