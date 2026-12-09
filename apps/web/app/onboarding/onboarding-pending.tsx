"use client";

import { useState } from "react";
import { buildOnboardingPendingPlan } from "../../lib/onboarding";
import type { OnboardingState } from "./onboarding-model";
import { RemovedFromTeamNotice } from "./removed-notice";

export function PendingPanel({
  state,
  adult,
  checking,
  busy,
  onCheck,
  onEdit,
  onSignOut,
}: {
  state: OnboardingState;
  adult: boolean;
  checking: boolean;
  busy: boolean;
  onCheck: () => void;
  onEdit: () => void;
  onSignOut: () => void;
}) {
  const plan = buildOnboardingPendingPlan({
    accessStatus: state.accessStatus,
    teamNumber: state.preferredTeamNumber ?? state.lockedTeamNumber ?? null,
    orgName: state.workspaceOrgName ?? state.lockedOrgName ?? null,
    workspaceMissing: state.workspaceMissing,
    publicSignupOpen: state.publicSignupOpen === true,
    adult,
    platformAdmin: state.platformAdmin,
    teamRequest: state.teamRequest ?? null,
    bannedTeams: state.bannedTeams ?? [],
  });

  return (
    <div className="onboarding-pending-panel">
      {/* Taken off a team: say which, first (QA A3-15). Renders nothing otherwise. */}
      {state.accessStatus === "invited" || state.accessStatus === "pending" || plan.kind === "banned" ? null : <RemovedFromTeamNotice />}

      <ol className="onboarding-approval-path">
        {plan.stages.map((stage, index) => (
          <li key={stage.key} className={stage.phase === "upcoming" ? undefined : stage.phase}>
            <b>{stage.phase === "done" ? "✓" : index + 1}</b>
            <div>
              <strong>{stage.title}</strong>
              <span>{stage.detail}</span>
            </div>
          </li>
        ))}
      </ol>

      {plan.notified ? (
        <div className="onboarding-security-note">
          <b aria-hidden="true">✓</b>
          <p>
            <strong>Who was notified</strong>
            <span> {plan.notified} They do not receive your birth date or gender.</span>
          </p>
        </div>
      ) : null}

      <section className="onboarding-meanwhile" aria-labelledby="onboarding-meanwhile-title">
        <h2 id="onboarding-meanwhile-title">While you wait</h2>
        <ul>
          {plan.meanwhile.map((link) => (
            <li key={link.href}>
              <a href={link.href}>
                <strong>{link.label}</strong>
                <span>{link.detail}</span>
              </a>
            </li>
          ))}
        </ul>
      </section>

      <div className="onboarding-pending-actions">
        <PendingPrimaryAction
          kind={plan.primaryAction.kind}
          label={plan.primaryAction.label}
          checking={checking}
          orgId={state.workspaceOrgId}
          teamNumber={state.preferredTeamNumber ?? null}
          onCheck={onCheck}
          onEdit={onEdit}
        />
        {plan.primaryAction.kind === "join" ? null : <a className="signin-link" href="/invite">Have an invite?</a>}
        <a className="signin-link" href="/join-team">Have a team code?</a>
        {!state.publicSignupOpen && plan.kind === "no_team" ? <a className="signin-link" href="/#waitlist">New team? Join the waitlist</a> : null}
        <button type="button" className="signin-link" disabled={busy} onClick={onSignOut}>Sign out</button>
      </div>
    </div>
  );
}

/** One tap joins the team that invited this email (POST /api/invites/accept-mine). */
function JoinTeamButton({ orgId, label }: { orgId: string | null; label: string }) {
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState("");
  const join = async () => {
    if (!orgId) return;
    setJoining(true);
    setError("");
    try {
      const response = await fetch("/api/invites/accept-mine", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ orgId }),
      });
      const data = (await response.json().catch(() => ({}))) as { orgId?: string; error?: string };
      if (!response.ok || !data.orgId) {
        setError(data.error ?? "Couldn't join the team. Try again.");
        return;
      }
      window.location.assign(`/dashboard?orgId=${encodeURIComponent(data.orgId)}`);
    } catch {
      setError("Couldn't reach Vantage. Check your connection and try again.");
    } finally {
      setJoining(false);
    }
  };
  return (
    <>
      <button type="button" className="signin-submit" disabled={joining || !orgId} onClick={() => void join()}>
        {joining ? "Joining…" : label}
      </button>
      {error ? <p role="alert">{error}</p> : null}
    </>
  );
}

function PendingPrimaryAction({
  kind,
  label,
  checking,
  orgId,
  teamNumber,
  onCheck,
  onEdit,
}: {
  kind: ReturnType<typeof buildOnboardingPendingPlan>["primaryAction"]["kind"];
  label: string;
  checking: boolean;
  orgId: string | null;
  /** The number the server said has no workspace: /claim starts with it. */
  teamNumber: number | null;
  onCheck: () => void;
  onEdit: () => void;
}) {
  switch (kind) {
    case "waitlist":
      return <a className="signin-submit" href="/#waitlist">{label}</a>;
    case "join":
      return <JoinTeamButton orgId={orgId} label={label} />;
    case "check":
      return (
        <button type="button" className="signin-submit" disabled={checking} onClick={onCheck}>
          {checking ? "Checking…" : label}
        </button>
      );
    case "invite":
      return (
        <a className="signin-submit" href="/invite">{label}</a>
      );
    case "claim":
      return (
        <a className="signin-submit" href={teamNumber ? `/claim?teamNumber=${teamNumber}` : "/claim"}>{label}</a>
      );
    case "admin":
      return (
        <a className="signin-submit" href="/admin">{label}</a>
      );
    case "edit":
      return (
        <button type="button" className="signin-submit" onClick={onEdit}>{label}</button>
      );
    default: {
      const _exhaustive: never = kind;
      return _exhaustive;
    }
  }
}
