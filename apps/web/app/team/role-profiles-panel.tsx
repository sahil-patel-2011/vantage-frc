"use client";

/**
 * Role profiles — the named jobs a team hands out.
 *
 * The member editor above this can already set a role, four capability
 * checkboxes and a hub allowlist per person. That is the plumbing; this is the
 * part a lead actually thinks in. Define "Team lead" or "Drive coach" once, then
 * apply it to a person in one click and know the next lead gets the same access.
 *
 * Applying only writes the ordinary role/capability/hub rows, so what the
 * database enforces is unchanged — see packages/core/src/role-profiles.ts.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button, Card, askConfirm } from "../../components/ui";
import {
  BASE_ROLE_COPY,
  PROFILE_CAPABILITIES,
  PROFILE_HUBS,
  type ProfileBaseRole,
  isRoleProfileDenied,
} from "../../lib/team/role-profile-copy";
import "./role-profiles.css";
import { LoadingLines } from "../../components/ui/skeleton";

type Profile = {
  key: string;
  name: string;
  description: string;
  baseRole: ProfileBaseRole;
  capabilities: string[];
  hubAccess: Record<string, string[]>;
};

type Member = { userId: string; name: string; email: string; role: string };

type Draft = {
  key: string;
  name: string;
  description: string;
  baseRole: ProfileBaseRole;
  capabilities: string[];
  hubs: string[];
  hubAccess: Record<string, string[]>;
};

const emptyDraft = (): Draft => ({
  key: "",
  name: "",
  description: "",
  baseRole: "scout",
  capabilities: [],
  hubs: PROFILE_HUBS.map(hub => hub.id),
  hubAccess: {},
});

const draftOf = (profile: Profile): Draft => ({
  key: profile.key,
  name: profile.name,
  description: profile.description,
  baseRole: profile.baseRole,
  capabilities: [...profile.capabilities],
  hubs: Object.keys(profile.hubAccess).length ? Object.keys(profile.hubAccess) : PROFILE_HUBS.map(hub => hub.id),
  hubAccess: structuredClone(profile.hubAccess),
});

/** One line a student can read: what this profile actually opens. */
function profileSummary(profile: Profile): string {
  if (profile.baseRole === "admin") return "Everything, including team settings";
  const hubs = Object.keys(profile.hubAccess);
  const where = hubs.length
    ? hubs.map((id) => PROFILE_HUBS.find((hub) => hub.id === id)?.label ?? id).join(", ")
    : "Every section";
  const extras = profile.capabilities
    .map((id) => PROFILE_CAPABILITIES.find((cap) => cap.id === id)?.label)
    .filter(Boolean);
  const read = profile.baseRole === "viewer" ? " (read-only)" : "";
  return extras.length ? `${where}${read} · ${extras.join(" · ")}` : `${where}${read}`;
}

function toggle(list: string[], value: string): string[] {
  return list.includes(value) ? list.filter((entry) => entry !== value) : [...list, value];
}

export function RoleProfilesPanel({ orgId }: { orgId: string }) {
  const [profiles, setProfiles] = useState<Profile[] | null>(null);
  const [actorRole, setActorRole] = useState<string | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [applyTo, setApplyTo] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const generation = useRef(0);
  const load = useCallback(async () => {
    const request = ++generation.current;
    setError("");
    setActorRole(null);
    try {
      const [profileResponse, memberResponse] = await Promise.all([
        fetch(`/api/organizations/role-profiles?orgId=${encodeURIComponent(orgId)}`, { cache: "no-store", signal: AbortSignal.timeout(8000) }),
        fetch(`/api/organizations/members?orgId=${encodeURIComponent(orgId)}`, { cache: "no-store", signal: AbortSignal.timeout(8000) }),
      ]);
      const profileData = await profileResponse.json();
      if (request !== generation.current) return;
      if (!profileResponse.ok) throw new Error(profileData.error ?? "Could not load role profiles");
      setActorRole(typeof profileData.actorRole === "string" ? profileData.actorRole : null);
      setProfiles(profileData.profiles ?? []);
      if (!memberResponse.ok) throw new Error("Could not load members. Retry before assigning a role.");
      if (memberResponse.ok) {
        const memberData = await memberResponse.json();
        if (request !== generation.current) return;
        setMembers(
          (memberData.members ?? []).filter((member: Member) => member.role !== "owner"),
        );
      }
    } catch (cause) {
      if (request !== generation.current) return;
      setProfiles(null);
      setMembers([]);
      setError(cause instanceof Error ? cause.message : "Could not load role profiles");
    }
  }, [orgId]);

  useEffect(() => {
    setDraft(null); setNotice(""); setProfiles(null); setMembers([]); setApplyTo({}); setBusy(false);
    void load();
    return () => { generation.current++; };
  }, [load]);

  const post = useCallback(
    async (body: Record<string, unknown>, success: string) => {
      const started = generation.current;
      setBusy(true);
      setError("");
      setNotice("");
      try {
        const response = await fetch("/api/organizations/role-profiles", {
          signal: AbortSignal.timeout(8000),
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ orgId, ...body }),
        });
        const data = await response.json();
        if (generation.current !== started) return false;
        if (!response.ok) throw new Error(data.error ?? "That did not save");
        setNotice(success);
        await load();
        return generation.current === started + 1;
      } catch (cause) {
        if (generation.current === started) setError(cause instanceof Error ? cause.message : "That did not save");
        return false;
      } finally {
        if (generation.current === started || generation.current === started + 1) setBusy(false);
      }
    },
    [load, orgId],
  );

  const saveDraft = useCallback(async () => {
    if (!draft) return;
    const saved = await post(
      {
        action: "save",
        key: draft.key || draft.name,
        name: draft.name,
        description: draft.description,
        baseRole: draft.baseRole,
        capabilities: draft.baseRole === "admin" ? [] : draft.capabilities,
        hubAccess:
          draft.baseRole === "admin" || (PROFILE_HUBS.every(hub => draft.hubs.includes(hub.id)) && draft.hubs.every(hub => !draft.hubAccess[hub]?.length))
            ? {}
            : Object.fromEntries(draft.hubs.map((hub) => [hub, draft.hubAccess[hub] ?? []])),
      },
      `Saved ${draft.name}.`,
    );
    if (saved) setDraft(null);
  }, [draft, post]);

  const sorted = useMemo(() => profiles ?? [], [profiles]);
  const canEdit = actorRole === "owner" || actorRole === "admin";

  if (error && isRoleProfileDenied(error)) return null;

  return (
    <Card
      className="rpf"
      title="Custom roles"
      subtitle={
        canEdit
          ? "Name the jobs on your team once, then give someone that job in one click. A preset sets the same role, sections and extra powers you could set by hand."
          : "These are the named jobs on your team. An owner or mentor gives them out."
      }
      actions={
        draft || error || profiles === null || !canEdit ? null : (
          <Button variant="primary" onClick={() => setDraft(emptyDraft())}>
            New custom role
          </Button>
        )
      }
    >
      {error ? <div role="alert"><p className="rpf-error">{error}</p><Button onClick={() => void load()}>Retry role access</Button></div> : null}
      {notice ? <p className="rpf-notice">{notice}</p> : null}

      {draft ? (
        <form
          className="rpf-form"
          onSubmit={(event) => {
            event.preventDefault();
            void saveDraft();
          }}
        >
          <div className="rpf-row">
            <label>
              <span>Name</span>
              <input
                disabled={busy}
                value={draft.name}
                onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                placeholder="Drive coach"
                maxLength={60}
                required
              />
            </label>
            <label>
              <span>What they are</span>
              <select
                disabled={busy}
                value={draft.baseRole}
                onChange={(event) =>
                  setDraft({ ...draft, baseRole: event.target.value as ProfileBaseRole })
                }
              >
                {(Object.keys(BASE_ROLE_COPY) as ProfileBaseRole[]).map((role) => (
                  <option key={role} value={role}>
                    {BASE_ROLE_COPY[role].label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <p className="rpf-hint">{BASE_ROLE_COPY[draft.baseRole].hint}</p>

          <label className="rpf-wide">
            <span>Description</span>
            <input
              disabled={busy}
              value={draft.description}
              onChange={(event) => setDraft({ ...draft, description: event.target.value })}
              placeholder="Runs the pit and calls the match."
              maxLength={280}
            />
          </label>

          {draft.baseRole === "admin" ? null : (
            <>
              <fieldset className="rpf-set">
                <legend>Sections they can open</legend>
                <p className="rpf-hint">All selected means every section is open. Untick a section to restrict access.</p>
                <div className="rpf-checks">
                  {PROFILE_HUBS.map((hub) => (
                    <label key={hub.id}>
                      <input
                        type="checkbox"
                        checked={draft.hubs.includes(hub.id) || (hub.id === "competition" && draft.capabilities.includes("manage_scouting"))}
                        disabled={busy || (draft.hubs.length === 1 && draft.hubs.includes(hub.id)) || (hub.id === "competition" && draft.capabilities.includes("manage_scouting"))}
                        onChange={() => setDraft({ ...draft, hubs: toggle(draft.hubs, hub.id) })}
                      />
                      <span>
                        <strong>{hub.label}</strong>
                        <small>{hub.hint}</small>
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>

              <fieldset className="rpf-set">
                <legend>Extra permissions</legend>
                {draft.capabilities.includes("manage_scouting") ? <p className="rpf-hint">Scouting leads can open every Competition page. Other section limits are kept.</p> : null}
                <div className="rpf-checks">
                  {PROFILE_CAPABILITIES.map((capability) => (
                    <label key={capability.id}>
                      <input
                        type="checkbox"
                        disabled={busy}
                        checked={draft.capabilities.includes(capability.id)}
                        onChange={() =>
                          setDraft({
                            ...draft,
                            capabilities: toggle(draft.capabilities, capability.id),
                            ...(capability.id === "manage_scouting" && !draft.capabilities.includes(capability.id) && draft.hubs.length ? {
                              hubs: [...new Set([...draft.hubs, "competition"])],
                              hubAccess: { ...draft.hubAccess, competition: [] },
                            } : {}),
                          })
                        }
                      />
                      <span>
                        <strong>{capability.label}</strong>
                        <small>{capability.hint}</small>
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>
            </>
          )}

          <div className="rpf-actions">
            <Button type="submit" variant="primary" disabled={busy || !draft.name.trim()}>
              {busy ? "Saving…" : "Save profile"}
            </Button>
            <Button type="button" variant="ghost" disabled={busy} onClick={() => setDraft(null)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : null}

      {profiles === null ? (
        <LoadingLines label="Loading profiles…" />
      ) : sorted.length === 0 ? (
        <p className="rpf-hint">
          {canEdit ? "No profiles yet. Create one and it becomes a one-click job." : "No named jobs yet."}
        </p>
      ) : (
        <ul className="rpf-list">
          {sorted.map((profile) => (
            <li key={profile.key}>
              <div className="rpf-item-head">
                <strong>{profile.name}</strong>
                {/* The access it gives, not a kind of person: "Mentor or coach" on a student
                    captain's preset read as a contradiction. */}
                <span className="rpf-badge">Access: {BASE_ROLE_COPY[profile.baseRole].label}</span>
              </div>
              {profile.description ? <p className="rpf-desc">{currentStarterCopy(profile.description)}</p> : null}
              <p className="rpf-grants">{profileSummary(profile)}</p>
              {Object.entries(profile.hubAccess).some(([,tabs]) => tabs.length) ? <p className="rpf-hint">Selected tabs: {Object.entries(profile.hubAccess).filter(([,tabs]) => tabs.length).map(([hub,tabs]) => `${hub}: ${tabs.join(", ")}`).join(" · ")}. Editing preserves these limits.</p> : null}
              {canEdit ? (
              <div className="rpf-item-actions">
                <label className="rpf-apply">
                  <span className="rpf-sr">Apply {profile.name} to</span>
                  <select
                    disabled={busy}
                    value={applyTo[profile.key] ?? ""}
                    onChange={(event) =>
                      setApplyTo({ ...applyTo, [profile.key]: event.target.value })
                    }
                  >
                    <option value="">Apply to…</option>
                    {members.map((member) => (
                      <option key={member.userId} value={member.userId}>
                        {member.name || member.email}
                      </option>
                    ))}
                  </select>
                </label>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={busy || !applyTo[profile.key]}
                  onClick={() =>
                    void post(
                      { action: "apply", key: profile.key, userId: applyTo[profile.key] },
                      `${profile.name} applied.`,
                    ).then((ok) => {
                      if (ok) setApplyTo({ ...applyTo, [profile.key]: "" });
                    })
                  }
                >
                  Apply
                </Button>
                <Button variant="ghost" size="sm" disabled={busy} onClick={() => setDraft(draftOf(profile))}>
                  Edit
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                  onClick={async () => { if (await askConfirm({ title: "Delete this role profile?", body: `“${profile.name}” is deleted.`, confirmLabel: "Delete profile", tone: "destructive" })) void post({ action: "delete", key: profile.key }, `${profile.name} removed.`); }}
                >
                  Delete
                </Button>
              </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {canEdit ? (
        <p className="rpf-hint">
          A profile is a preset. Editing it later does not change anyone already set up — apply it
          again to move them.
        </p>
      ) : null}
    </Card>
  );
}

/** Teams seeded before the starter wording was corrected keep the old text in their rows. */
function currentStarterCopy(description: string): string {
  return description === "A student captain: runs the calendar, people and the playbook, and can invite members. No billing, no API keys."
    ? "A student captain with a mentor's access: runs the calendar, people and the playbook, invites members and can change team settings."
    : description;
}
