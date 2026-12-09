"use client";

import { staleCopyNotice, staleCopyProps } from "../../lib/ui/stale-copy";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { OfflineBanner } from "../../components/offline-banner";
import { EmptyState, FormGrid, FormRow, PageHeader, Panel, Button, askConfirm } from "../../components/ui";
import { alumniShellCopy } from "../../lib/alumni";
import { alumniStatusLabel, mentorSlotStatusLabel } from "../../lib/alumni-network";
import {
  ALUMNI_STATUSES,
  MENTOR_SLOT_STATUSES,
  type AlumniNetworkView,
} from "../../lib/alumni-network/compute-alumni-network";
import type { AlumniStatus, MentorSlotStatus } from "../../lib/alumni-network/types";
import { hubHref } from "../../lib/nav/hubs";
import { withOrgHref } from "../../lib/nav/product-nav";
import { FEATURE_API_TIMEOUT_MS } from "../../lib/nav/resolve-org";
import { clearAlumniContactSnapshots, getFeatureSnapshot, putFeatureSnapshot, type FeatureSnapshot } from "../../lib/offline/feature-cache";
import { classifyLoadFailure, loadFailureCopy } from "../../lib/ui/load-failure";

type LiveView = Extract<AlumniNetworkView, { status: "live" }>;

function pct(numerator: number, denominator: number): string {
  if (denominator <= 0) return "0%";
  return `${Math.round((numerator / denominator) * 100)}%`;
}

function isAlumniNetworkView(value: unknown): value is AlumniNetworkView {
  if (!value || typeof value !== "object") return false;
  const status = (value as { status?: unknown }).status;
  return status === "setup_required" || status === "live";
}

function responseError(data: unknown): string {
  return data && typeof data === "object" && "error" in data && typeof data.error === "string"
    ? data.error
    : "";
}

function alumniNetworkCacheOrg(data: AlumniNetworkView, orgHint: string): string {
  switch (data.status) {
    case "setup_required":
      return (typeof data.orgId === "string" && data.orgId.trim()) || orgHint;
    case "live":
      return data.orgId.trim() || orgHint;
    default: {
      data satisfies never;
      return orgHint;
    }
  }
}

async function persistAlumniNetworkSnapshot(orgHint: string, data: AlumniNetworkView,current:()=>boolean): Promise<void> {
  const cacheOrg = alumniNetworkCacheOrg(data, orgHint);
  if (!cacheOrg) return;
  const maySave=(userId:string)=>current() && "viewerId" in data && data.viewerId===userId;
  try {
    await putFeatureSnapshot("alumni-network", cacheOrg, data,"",maySave);
    if (!orgHint) await putFeatureSnapshot("alumni-network", "_", data,"",maySave);
  } catch {
    // Live Alumni Network already painted; IndexedDB is best-effort.
  }
}

function AlumniNetworkRelated({ orgId }: { orgId?: string | null }) {
  return (
    <nav className="product-hub-related" aria-label="Related people tools">
      <a href={hubHref("/team", "exit-interview", orgId)}>Exit interviews</a>
      <a href={hubHref("/team", "mentor-hours", orgId)}>Mentor hours</a>
      <a href={withOrgHref("/team/alumni", orgId)}>Team alumni</a>
    </nav>
  );
}

function AlumniNetworkNextActions() {
  const actions = [
    {
      id: "add",
      label: "Add an alumni profile",
      detail: "Record a graduate who still wants to hear from the team.",
      href: "#alumni-add-profile",
      primary: true,
    },
  ];
  return (
    <section className="app-card soft-panel edc-next-actions" aria-label="Next actions">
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

export default function AlumniNetworkClient({orgHint}:{orgHint:string}) {
  const [view, setView] = useState<AlumniNetworkView | null>(null);
  const [error, setError] = useState("");
  const [fetchFailed, setFetchFailed] = useState(false);
  // Kept so an expired session offers sign-in instead of a Retry that cannot work.
  const [failureStatus, setFailureStatus] = useState<number | null>(null);
  const [failureMessage, setFailureMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [fromCache, setFromCache] = useState(false);
  const [cachedAt, setCachedAt] = useState<string | null>(null);
  const viewRef = useRef<AlumniNetworkView | null>(null);
  viewRef.current = view;
  const generation=useRef(0), blockedOffline=useRef(false);

  const orgId = view && "orgId" in view ? view.orgId : null;

  const load = useCallback(async () => {
    const version=++generation.current,current=()=>generation.current===version;
    let hadCache = Boolean(viewRef.current);
    let cached:FeatureSnapshot<AlumniNetworkView>|null=null;
    const restoreIfOffline=()=>{
      if(!current() || blockedOffline.current || !cached?.data || !isAlumniNetworkView(cached.data))return;
      if(!viewRef.current){viewRef.current=cached.data;setView(cached.data);setFromCache(true);setCachedAt(cached.cachedAt);}
      hadCache=true;
    };
    try {
      cached = await getFeatureSnapshot<AlumniNetworkView>("alumni-network", orgHint || "_");
      if(!navigator.onLine)restoreIfOffline();
    } catch {
      // IndexedDB missing or blocked; live fetch still runs.
    }
    if(!current())return;
    setFetchFailed(false);
    setFailureStatus(null);
    setFailureMessage("");
    setError("");
    try {
      const query = new URLSearchParams();
      if (orgHint) query.set("orgId", orgHint);
      const response = await fetch(`/api/alumni-network${query.toString() ? `?${query.toString()}` : ""}`, {
        cache: "no-store",
        signal: AbortSignal.timeout(FEATURE_API_TIMEOUT_MS),
      });
      const data: unknown = await response.json().catch(() => null);
      if(!current())return;
      if (response.status === 401 || response.status === 403) {
        const scope=orgHint || viewRef.current?.orgId || cached?.data.orgId || null;
        blockedOffline.current=true;viewRef.current=null;
        setView(null);
        setFromCache(false);
        setCachedAt(null);
        setFetchFailed(true);
        setFailureStatus(response.status);
        setFailureMessage(responseError(data));
        await clearAlumniContactSnapshots(scope,cached?.userId ?? null).catch(()=>{
          if(current())setFailureMessage("Access ended. Clear this site’s storage before sharing this device; the downloaded directory could not be removed.");
        });
        return;
      }
      if (!response.ok || !isAlumniNetworkView(data)) {
        if(response.status>=500)restoreIfOffline();
        if (hadCache || viewRef.current) {
          setFromCache(true);
          setError(staleCopyNotice("Alumni Network"));
          setFetchFailed(false);
          return;
        }
        setFetchFailed(true);
        setFailureStatus(response.status);
        setFailureMessage(responseError(data));
        return;
      }
      if(data.status==="setup_required" && !data.orgId){
        const scope=orgHint || cached?.data.orgId || viewRef.current?.orgId || null;
        blockedOffline.current=true;
        viewRef.current=null;setView(null);setFromCache(false);setCachedAt(null);
        await clearAlumniContactSnapshots(scope,cached?.userId ?? null);
        if(!current())return;
      }else blockedOffline.current=false;
      viewRef.current=data;setView(data);
      setFromCache(false);
      setCachedAt(null);
      await persistAlumniNetworkSnapshot(orgHint, data,current);
    } catch {
      if(!current())return;
      restoreIfOffline();
      if (!blockedOffline.current && (hadCache || viewRef.current)) {
        setFromCache(true);
        setError(staleCopyNotice("Alumni Network"));
        setFetchFailed(false);
        return;
      }
      setFetchFailed(true);
    }
  }, [orgHint]);

  useEffect(() => {
    void load();
    const refresh=()=>{if(!document.hidden)void load();};
    window.addEventListener("online",refresh);document.addEventListener("visibilitychange",refresh);
    return ()=>{generation.current++;window.removeEventListener("online",refresh);document.removeEventListener("visibilitychange",refresh);};
  }, [load]);

  const mutate = useCallback(
    async (payload: Record<string, unknown>) => {
      if (!orgId || busy) return;
      const version=++generation.current,current=()=>generation.current===version;
      setBusy(true);
      setError("");
      try {
        const response = await fetch("/api/alumni-network", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ orgId, ...payload }),
          signal: AbortSignal.timeout(FEATURE_API_TIMEOUT_MS),
        });
        const data: unknown = await response.json().catch(() => null);
        if(!current())return;
        if(response.status===401 || response.status===403){await load();if(!blockedOffline.current)setError(responseError(data)||"That change was not allowed.");return;}
        if (!response.ok || !isAlumniNetworkView(data)) {
          setError(responseError(data) || "That didn't go through. Check your connection and try again.");
          return;
        }
        setView(data);
        setFromCache(false);
        void persistAlumniNetworkSnapshot(orgHint, data,current);
      } catch {
        setError("Network error — please try again.");
      } finally {
        setBusy(false);
      }
    },
    [orgId, busy,orgHint,load],
  );

  const teamHref = orgId ? `/team?orgId=${encodeURIComponent(orgId)}` : "/team";
  const header = (
    <PageHeader
      breadcrumbs={
        <>
          <a href={teamHref}>Team</a>
          {" / Alumni Network"}
        </>
      }
      title="Alumni Network"
      description="Keep track of graduated members who stay reachable — and log the mentor availability windows they've offered back to the team."
    >
      <AlumniNetworkRelated orgId={orgId} />
    </PageHeader>
  );

  if (!view) {
    const failure = fetchFailed
      ? loadFailureCopy(
          classifyLoadFailure({
            status: failureStatus,
            message: failureMessage,
            online: typeof navigator === "undefined" ? true : navigator.onLine,
          }),
          {
            nextPath:
              typeof window === "undefined"
                ? null
                : `${window.location.pathname}${window.location.search}`,
            message: failureMessage || "A network or server issue prevented loading. Try again.",
          },
        )
      : null;
    return (
      <main className="module-page">
        {header}
        <OfflineBanner feature="Alumni Network" fromCache={fromCache} cachedAt={cachedAt} />
        <EmptyState
          title={failure ? failure.title : "Loading…"}
          description={failure ? failure.description : "Checking your team."}
          aria-busy={!fetchFailed}
        >
          {failure?.primary ? (
            <Button as="a" variant="primary" href={failure.primary.href}>
              {failure.primary.label}
            </Button>
          ) : null}
          {failure?.showRetry ? (
            <Button variant="secondary" type="button" onClick={() => void load()}>
              Retry
            </Button>
          ) : null}
        </EmptyState>
      </main>
    );
  }

  switch (view.status) {
    case "setup_required":
      return (
        <main className="module-page">
          {header}
          <OfflineBanner feature="Alumni Network" fromCache={fromCache} cachedAt={cachedAt} />
          {error ? (
            <p {...staleCopyProps(error)}>
              {error}
            </p>
          ) : null}
          <EmptyState badge="Needs setup" badgeTone="setup" title={view.message}>
            {view.steps[0] ? (
              <Button as="a" variant="primary" href={view.steps[0].href}>
                {view.steps[0].label}
              </Button>
            ) : null}
          </EmptyState>
        </main>
      );
    case "live":
      break;
    default: {
      view satisfies never;
      return null;
    }
  }

  return (
    <main className="module-page">
      {header}
      <OfflineBanner feature="Alumni Network" fromCache={fromCache} cachedAt={cachedAt} />
      {error ? (
        <p {...staleCopyProps(error)}>
          {error}
        </p>
      ) : null}
      <AlumniNetworkNextActions />
      <div style={{ display: "grid", gap: 16 }}>
        <SummaryTiles view={view} />
        {view.teamDirectory.length > 0 ? (
          <TeamDirectoryImport view={view} busy={busy} mutate={mutate} />
        ) : null}
        <AddProfileForm busy={busy} mutate={mutate} />
        {view.summary.totalAlumni > 0 ? <MentorSlotForm view={view} busy={busy} mutate={mutate} /> : null}
        <ProfileList view={view} busy={busy} mutate={mutate} />
        <MentorSlotList view={view} busy={busy} mutate={mutate} />
      </div>
    </main>
  );
}

function TeamDirectoryImport({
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
      <h2 style={{ marginTop: 0 }}>Import from team directory</h2>
      <p className="app-muted" style={{ marginTop: 0 }}>
        These alumni are in your team's shared directory but not yet in the network. Import to add mentor
        availability and richer profile fields.
      </p>
      <ul style={{ listStyle: "none", padding: 0, display: "grid", gap: 8 }}>
        {view.teamDirectory.map((alum) => (
          <li key={alum.id} style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "flex-start" }}>
            <div>
              <strong>{alum.fullName}</strong>
              <small className="app-muted" style={{ display: "block" }}>
                {alum.gradYear ? `Class of ${alum.gradYear}` : "Grad year unknown"}
                {alum.currentRole ? ` · ${alum.currentRole}` : ""}
                {alum.isMentor ? " · Mentor" : ""}
                {alum.mentorTopic ? ` · ${alum.mentorTopic}` : ""}
              </small>
            </div>
            <button
              type="button"
              className="text-button"
              disabled={busy}
              onClick={() =>
                mutate({
                  action: "add-profile",
                  fullName: alum.fullName,
                  graduationYear: alum.gradYear ?? undefined,
                  roleWhileActive: alum.currentRole ?? undefined,
                  email: alum.email ?? undefined,
                  linkedinUrl: alum.linkedinUrl ?? undefined,
                  mentorAvailable: alum.isMentor,
                  mentorFocusAreas: alum.mentorTopic ? [alum.mentorTopic] : [],
                  status: "active",
                })
              }
            >
              Import
            </button>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function SummaryTiles({ view }: { view: LiveView }) {
  const { summary } = view;
  const tiles = [
    { label: "Alumni", value: String(summary.totalAlumni) },
    { label: "Active", value: String(summary.activeAlumni) },
    { label: "Mentors available", value: `${summary.mentorsAvailable} (${pct(summary.mentorsAvailable, summary.totalAlumni)})` },
    { label: "Open mentor slots", value: String(summary.openMentorSlots) },
  ];
  return (
    <Panel>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 12 }}>
        {tiles.map((tile) => (
          <div key={tile.label}>
            <strong style={{ fontSize: "1.6rem", display: "block" }}>{tile.value}</strong>
            <span className="app-muted">{tile.label}</span>
          </div>
        ))}
      </div>
      {summary.byFocusArea.length > 0 ? (
        <div style={{ marginTop: 12 }}>
          <strong className="app-muted">Mentor focus areas</strong>
          <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>
            {summary.byFocusArea.slice(0, 8).map((row) => (
              <li key={row.focusArea}>
                {row.focusArea} · {row.count}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </Panel>
  );
}

function ProfileList({
  view,
  busy,
  mutate,
}: {
  view: LiveView;
  busy: boolean;
  mutate: (payload: Record<string, unknown>) => void;
}) {
  if (view.profiles.length === 0) {
    const copy = alumniShellCopy("empty");
    return (
      <EmptyState badge={copy.badge} badgeTone="setup" title={copy.title} description={copy.description}>
        {/* The form below owns the one primary action (Add profile); this only jumps to it. */}
        <Button as="a" variant="secondary" href="#alumni-add-profile">
          Add an alumni profile
        </Button>
      </EmptyState>
    );
  }
  return (
    <Panel>
      <h2 style={{ marginTop: 0 }}>Alumni directory</h2>
      <ul style={{ listStyle: "none", padding: 0, display: "grid", gap: 10 }}>
        {view.profiles.map((item) => (
          <li key={item.id} style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "flex-start" }}>
            <div>
              <strong>{item.fullName}</strong>
              <small className="app-muted" style={{ display: "block" }}>
                {item.graduationYear ? `Class of ${item.graduationYear}` : "Grad year unknown"}
                {item.roleWhileActive ? ` · ${item.roleWhileActive}` : ""}
                {item.currentOccupation ? ` · ${item.currentOccupation}` : ""}
              </small>
              <small className="app-muted">
                {alumniStatusLabel(item.status)}
                {item.mentorAvailable ? " · Mentor available" : ""}
                {item.mentorFocusAreas.length ? ` · ${item.mentorFocusAreas.join(", ")}` : ""}
              </small>
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button
                type="button"
                className="text-button"
                disabled={busy}
                onClick={() =>
                  mutate({
                    action: "update-profile",
                    profileId: item.id,
                    mentorAvailable: !item.mentorAvailable,
                    status: item.status,
                  })
                }
              >
                {item.mentorAvailable ? "Mark unavailable" : "Mark mentor-available"}
              </button>
              <button
                type="button"
                className="text-button"
                disabled={busy}
                onClick={async () => {
                  if (await askConfirm({ title: `Remove “${item.fullName}” from the directory?`, body: null, confirmLabel: "Remove", tone: "destructive" })) {
                    mutate({ action: "delete-profile", profileId: item.id });
                  }
                }}
              >
                Remove
              </button>
            </div>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function MentorSlotList({
  view,
  busy,
  mutate,
}: {
  view: LiveView;
  busy: boolean;
  mutate: (payload: Record<string, unknown>) => void;
}) {
  if (view.mentorSlots.length === 0) {
    return (
      <EmptyState
        badge="No mentor slots yet"
        badgeTone="setup"
        title="Log a mentor availability window"
        description="Once alumni are added, log the office-hours or review windows they've offered."
      />
    );
  }
  return (
    <Panel>
      <h2 style={{ marginTop: 0 }}>Mentor availability</h2>
      <ul style={{ listStyle: "none", padding: 0, display: "grid", gap: 10 }}>
        {view.mentorSlots.map((item) => (
          <li key={item.id} style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "flex-start" }}>
            <div>
              <strong>{item.topic}</strong>
              <small className="app-muted" style={{ display: "block" }}>
                {item.profileName} · {item.availableFrom}
                {item.availableTo ? ` – ${item.availableTo}` : ""} · {mentorSlotStatusLabel(item.status)}
              </small>
              {item.notes ? <small className="app-muted">{item.notes}</small> : null}
            </div>
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <select
                value={item.status}
                disabled={busy}
                onChange={(event) =>
                  mutate({
                    action: "update-mentor-slot-status",
                    slotId: item.id,
                    status: event.target.value as MentorSlotStatus,
                  })
                }
              >
                {MENTOR_SLOT_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {mentorSlotStatusLabel(status)}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="text-button"
                disabled={busy}
                onClick={async () => {
                  if (await askConfirm({ title: `Delete “${item.topic}”?`, body: null, confirmLabel: "Delete", tone: "destructive" })) {
                    mutate({ action: "delete-mentor-slot", slotId: item.id });
                  }
                }}
              >
                Delete
              </button>
            </div>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function AddProfileForm({
  busy,
  mutate,
}: {
  busy: boolean;
  mutate: (payload: Record<string, unknown>) => void;
}) {
  const empty = useMemo(
    () => ({
      fullName: "",
      graduationYear: "",
      roleWhileActive: "",
      currentOccupation: "",
      currentLocation: "",
      email: "",
      linkedinUrl: "",
      mentorFocusAreas: "",
      bio: "",
      status: "active" as AlumniStatus,
    }),
    [],
  );
  const [form, setForm] = useState(empty);
  const [mentorAvailable, setMentorAvailable] = useState(false);
  const set = (key: keyof typeof form) => (event: { target: { value: string } }) =>
    setForm((prev) => ({ ...prev, [key]: event.target.value }));

  return (
    <Panel
      as="form"
      id="alumni-add-profile"
      onSubmit={(event) => {
        event.preventDefault();
        if (!form.fullName.trim()) return;
        mutate({
          action: "add-profile",
          fullName: form.fullName,
          graduationYear: form.graduationYear ? Number(form.graduationYear) : undefined,
          roleWhileActive: form.roleWhileActive || undefined,
          currentOccupation: form.currentOccupation || undefined,
          currentLocation: form.currentLocation || undefined,
          email: form.email || undefined,
          linkedinUrl: form.linkedinUrl || undefined,
          mentorAvailable,
          mentorFocusAreas: form.mentorFocusAreas
            ? form.mentorFocusAreas.split(",").map((s) => s.trim()).filter(Boolean)
            : [],
          bio: form.bio || undefined,
          status: form.status,
        });
        setForm(empty);
        setMentorAvailable(false);
      }}
      style={{ display: "grid", gap: 10 }}
    >
      <h2 style={{ margin: 0 }}>Add alumni profile</h2>
      <FormGrid min={160}>
        <FormRow label="Full name">
          <input value={form.fullName} onChange={set("fullName")} placeholder="Ada Lovelace" required />
        </FormRow>
        <FormRow label="Graduation year">
          <input type="number" min={1950} max={2100} value={form.graduationYear} onChange={set("graduationYear")} />
        </FormRow>
        <FormRow label="Role while active">
          <input value={form.roleWhileActive} onChange={set("roleWhileActive")} placeholder="Captain" />
        </FormRow>
        <FormRow label="Current occupation">
          <input value={form.currentOccupation} onChange={set("currentOccupation")} />
        </FormRow>
        <FormRow label="Current location">
          <input value={form.currentLocation} onChange={set("currentLocation")} />
        </FormRow>
        <FormRow label="Email">
          <input type="email" value={form.email} onChange={set("email")} />
        </FormRow>
        <FormRow label="LinkedIn URL">
          <input value={form.linkedinUrl} onChange={set("linkedinUrl")} />
        </FormRow>
        <FormRow label="Mentor focus areas (comma-separated)">
          <input value={form.mentorFocusAreas} onChange={set("mentorFocusAreas")} placeholder="CAD, Programming" />
        </FormRow>
        <FormRow label="Status">
          <select value={form.status} onChange={set("status")}>
            {ALUMNI_STATUSES.map((status) => (
              <option key={status} value={status}>
                {alumniStatusLabel(status)}
              </option>
            ))}
          </select>
        </FormRow>
      </FormGrid>
      <FormRow label="Bio (optional)">
        <textarea value={form.bio} onChange={set("bio")} rows={2} />
      </FormRow>
      <label style={{ display: "flex", gap: 6, alignItems: "center" }}>
        <input type="checkbox" checked={mentorAvailable} onChange={(event) => setMentorAvailable(event.target.checked)} />
        Available to mentor
      </label>
      <div>
        <Button variant="primary" type="submit" disabled={busy || !form.fullName.trim()}>
          Add profile
        </Button>
      </div>
    </Panel>
  );
}

function MentorSlotForm({
  view,
  busy,
  mutate,
}: {
  view: LiveView;
  busy: boolean;
  mutate: (payload: Record<string, unknown>) => void;
}) {
  const empty = useMemo(
    () => ({
      profileId: view.profiles[0]?.id ?? "",
      topic: "",
      availableFrom: "",
      availableTo: "",
      notes: "",
    }),
    [view.profiles],
  );
  const [form, setForm] = useState(empty);
  const set = (key: keyof typeof form) => (event: { target: { value: string } }) =>
    setForm((prev) => ({ ...prev, [key]: event.target.value }));

  return (
    <Panel
      as="form"
      onSubmit={(event) => {
        event.preventDefault();
        if (!form.profileId || !form.topic.trim() || !form.availableFrom) return;
        mutate({
          action: "add-mentor-slot",
          profileId: form.profileId,
          topic: form.topic,
          availableFrom: form.availableFrom,
          availableTo: form.availableTo || undefined,
          notes: form.notes || undefined,
        });
        setForm({ ...empty, topic: "", availableFrom: "", availableTo: "", notes: "" });
      }}
      style={{ display: "grid", gap: 10 }}
    >
      <h2 style={{ margin: 0 }}>Log mentor availability</h2>
      <FormGrid min={160}>
        <FormRow label="Alumni">
          <select value={form.profileId} onChange={set("profileId")}>
            {view.profiles.map((profile) => (
              <option key={profile.id} value={profile.id}>
                {profile.fullName}
              </option>
            ))}
          </select>
        </FormRow>
        <FormRow label="Topic">
          <input value={form.topic} onChange={set("topic")} placeholder="CAD review office hours" required />
        </FormRow>
        <FormRow label="Available from">
          <input type="date" value={form.availableFrom} onChange={set("availableFrom")} required />
        </FormRow>
        <FormRow label="Available to (optional)">
          <input type="date" value={form.availableTo} onChange={set("availableTo")} />
        </FormRow>
      </FormGrid>
      <FormRow label="Notes (optional)">
        <textarea value={form.notes} onChange={set("notes")} rows={2} />
      </FormRow>
      <div>
        <Button variant="primary" type="submit" disabled={busy || !form.topic.trim() || !form.availableFrom}>
          Log availability
        </Button>
      </div>
    </Panel>
  );
}
