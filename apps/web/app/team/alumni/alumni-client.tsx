"use client";

import { staleCopyNotice } from "../../../lib/ui/stale-copy";
import { useCallback, useEffect, useRef, useState } from "react";
import { OfflineBanner } from "../../../components/offline-banner";
import { EmptyState, askConfirm } from "../../../components/ui";
import { alumniShellCopy, classifyAlumniShell } from "../../../lib/alumni";
import { FEATURE_API_TIMEOUT_MS } from "../../../lib/nav/resolve-org";
import { clearAlumniContactSnapshots, getFeatureSnapshot, putFeatureSnapshot, type FeatureSnapshot } from "../../../lib/offline/feature-cache";
import { LoadingLines } from "../../../components/ui/skeleton";

type Alum = {
  id: string;
  fullName: string;
  gradYear: number | null;
  currentRole: string | null;
  email: string | null;
  discordHandle: string | null;
  linkedinUrl: string | null;
  note: string | null;
  isMentor: boolean;
  mentorTopic: string | null;
  addedBy: string;
  createdAt: string;
};

type DiscordConfig = { configured: boolean; channelLabel: string | null; enabled: boolean; updatedAt: string | null };

type AlumniSnapshot = {
  alumni: Alum[];
  viewerId: string | null;
};

function isAlumniSnapshot(value: unknown): value is AlumniSnapshot {
  if (!value || typeof value !== "object") return false;
  return Array.isArray((value as AlumniSnapshot).alumni);
}

async function persistAlumniSnapshot(orgId: string, data: AlumniSnapshot, current:()=>boolean): Promise<void> {
  const cacheOrg = orgId.trim();
  if (!cacheOrg) return;
  try {
    await putFeatureSnapshot("alumni", cacheOrg, data,"",userId=>current() && data.viewerId===userId);
  } catch {
    // Live Alumni already painted; IndexedDB is best-effort.
  }
}

const blankForm = {
  fullName: "",
  gradYear: "",
  currentRole: "",
  email: "",
  discordHandle: "",
  linkedinUrl: "",
  note: "",
  isMentor: false,
  mentorTopic: "",
};

const rowStyle: React.CSSProperties = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "baseline",
  gap: "12px",
};

export default function AlumniClient({ orgId }: { orgId: string }) {
  return <ScopedDirectory key={orgId} orgId={orgId}/>;
}
function ScopedDirectory({ orgId }: { orgId: string }) {
  const [alumni, setAlumni] = useState<Alum[]>([]);
  const [viewerId, setViewerId] = useState<string | null>(null);
  const [form, setForm] = useState({ ...blankForm });
  const [isAdmin, setIsAdmin] = useState(false);
  const [discord, setDiscord] = useState<DiscordConfig | null>(null);
  const [webhookUrl, setWebhookUrl] = useState("");
  const [channelLabel, setChannelLabel] = useState("");
  const [announce, setAnnounce] = useState("");
  const [message, setMessage] = useState("");
  const [mentorsOnly, setMentorsOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [fromCache, setFromCache] = useState(false);
  const [cachedAt, setCachedAt] = useState<string | null>(null);
  const snapshotRef = useRef<AlumniSnapshot | null>(null);
  const generation = useRef(0);
  const [denied,setDenied]=useState<401|403|null>(null);
  const deniedRef=useRef(false);

  const load = useCallback(async () => {
    const version=++generation.current;
    const current=()=>version===generation.current;
    let hadCache = Boolean(snapshotRef.current);
    let cached:FeatureSnapshot<AlumniSnapshot>|null=null;
    const restoreIfOffline=()=>{
      if (!current() || deniedRef.current || !cached?.data || !isAlumniSnapshot(cached.data)) return;
      if (!snapshotRef.current) {
        snapshotRef.current=cached.data; setAlumni(cached.data.alumni);setViewerId(cached.data.viewerId);
        setCachedAt(cached.cachedAt);setFromCache(true);setLoading(false);
      }
      hadCache=true;
    };
    try {
      cached = await getFeatureSnapshot<AlumniSnapshot>("alumni", orgId || "_");
      if(!navigator.onLine)restoreIfOffline();
    } catch {
      // IndexedDB missing or blocked; live fetch still runs.
    }
    if(!current())return;
    if (!snapshotRef.current) setLoading(true);
    try {
      const alumniResponse = await fetch(`/api/team/alumni?orgId=${encodeURIComponent(orgId)}`, {
        cache: "no-store",
        signal: AbortSignal.timeout(FEATURE_API_TIMEOUT_MS),
      });
      const alumniData: unknown = await alumniResponse.json().catch(() => null);
      if(!current())return;
      if (alumniResponse.status === 401 || alumniResponse.status === 403) {
        const owner=cached?.userId ?? snapshotRef.current?.viewerId ?? null;
        deniedRef.current=true;setDenied(alumniResponse.status);setDiscord(null);setIsAdmin(false);setForm({...blankForm});setWebhookUrl("");setChannelLabel("");setAnnounce("");
        snapshotRef.current = null;
        setAlumni([]);
        setViewerId(null);
        setFromCache(false);
        setCachedAt(null);
        setMessage(
          alumniData && typeof alumniData === "object" && "error" in alumniData && typeof alumniData.error === "string"
            ? alumniData.error
            : "Unable to load alumni",
        );
        setLoading(false);
        await clearAlumniContactSnapshots(orgId,owner).catch(()=>{
          if(current())setMessage("Access ended. Clear this site’s storage before sharing this device; the downloaded directory could not be removed.");
        });
        return;
      }
      if (
        !alumniResponse.ok ||
        !alumniData ||
        typeof alumniData !== "object" ||
        !Array.isArray((alumniData as { alumni?: unknown }).alumni)
      ) {
        if(alumniResponse.status>=500)restoreIfOffline();
        if (hadCache || snapshotRef.current) {
          setFromCache(true);
          setMessage(staleCopyNotice("Alumni"));
        } else {
          setMessage(
            alumniData && typeof alumniData === "object" && "error" in alumniData && typeof alumniData.error === "string"
              ? alumniData.error
              : "Unable to load alumni",
          );
        }
      } else {
        deniedRef.current=false;setDenied(null);setMessage("");
        const next: AlumniSnapshot = {
          alumni: (alumniData as { alumni: Alum[] }).alumni,
          viewerId: (alumniData as { viewerId?: string | null }).viewerId ?? null,
        };
        snapshotRef.current = next;
        setAlumni(next.alumni);
        setViewerId(next.viewerId);
        setFromCache(false);
        setCachedAt(null);
        await persistAlumniSnapshot(orgId, next,current);
      }
    } catch {
      if(!current())return;
      restoreIfOffline();
      if (hadCache || snapshotRef.current) {
        setFromCache(true);
        setMessage(staleCopyNotice("Alumni"));
      } else {
        setMessage("Unable to load alumni");
      }
    }
    try {
      if(!current())return;
      if(deniedRef.current){setLoading(false);return;}
      const discordResponse = await fetch(`/api/team/discord?orgId=${encodeURIComponent(orgId)}`, {
        cache: "no-store",
        signal: AbortSignal.timeout(FEATURE_API_TIMEOUT_MS),
      });
      if(!current())return;
      if (discordResponse.ok) {
        const config=await discordResponse.json() as DiscordConfig;
        if(!current())return;
        setIsAdmin(true);setDiscord(config);
      } else {
        setIsAdmin(false);
        setDiscord(null);
      }
    } catch {
      // Discord overlay is live-only; keep the alumni directory.
    }
    if(current())setLoading(false);
  }, [orgId]);

  useEffect(() => {
    void load();
    const refresh=()=>{if(!document.hidden)void load();};
    window.addEventListener("online",refresh);document.addEventListener("visibilitychange",refresh);
    return ()=>{generation.current++;window.removeEventListener("online",refresh);document.removeEventListener("visibilitychange",refresh);};
  }, [load]);

  async function addAlum(event: React.FormEvent) {
    event.preventDefault();
    const response = await fetch("/api/team/alumni", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ orgId, ...form }),
    });
    const data = await response.json();
    if(response.status===401 || response.status===403){await load();if(!deniedRef.current)setMessage(data.error ?? "That change was not allowed.");return;}
    setMessage(response.ok ? "Alum added to the network." : data.error);
    if (response.ok) {
      setForm({ ...blankForm });
      await load();
    }
  }

  async function removeAlum(id: string) {
    if (!(await askConfirm({ title: "Remove this alum from the network?", body: null, confirmLabel: "Remove alum", tone: "destructive" }))) return;
    const response = await fetch(`/api/team/alumni?orgId=${orgId}&id=${id}`, { method: "DELETE" });
    const data = await response.json();
    if(response.status===401 || response.status===403){await load();if(!deniedRef.current)setMessage(data.error ?? "That change was not allowed.");return;}
    setMessage(response.ok ? "Removed." : data.error);
    if (response.ok) await load();
  }

  async function discordAction(action: "save" | "test" | "announce" | "digest") {
    const payload: Record<string, unknown> = { orgId, action };
    if (action === "save") {
      payload.webhookUrl = webhookUrl;
      payload.channelLabel = channelLabel;
      payload.enabled = true;
    }
    if (action === "announce") payload.message = announce;
    const response = await fetch("/api/team/discord", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await response.json();
    setMessage(
      response.ok
        ? action === "save"
          ? "Discord connected."
          : action === "test"
            ? "Test message posted to Discord."
            : action === "digest"
              ? "Alumni digest posted to Discord."
              : "Announcement posted to Discord."
        : data.error,
    );
    if (response.ok) {
      if (action === "save") setWebhookUrl("");
      if (action === "announce") setAnnounce("");
      await load();
    }
  }

  const mentorCount = alumni.filter((a) => a.isMentor).length;
  const shown = mentorsOnly ? alumni.filter((a) => a.isMentor) : alumni;
  const emptyCopy = alumniShellCopy(classifyAlumniShell({ orgId, alumniCount: alumni.length }));

  return (
    <main className="intel-app">
      <header className="intel-header">
        <div>
          <span className="eyebrow">VANTAGE / ALUMNI NETWORK</span>
          <h1>Keep your alumni connected</h1>
          <p className="app-muted">
            A shared directory of team alumni — where they are now and how to reach them — plus a one-click
            connection to your team&apos;s Discord so you can rally the network with an announcement.
          </p>
        </div>
        <nav className="intel-actions" aria-label="Team links">
          {isAdmin ? <a href={`/team/admin?orgId=${encodeURIComponent(orgId)}`}>Team admin</a> : null}
          <a href={`/team/knowledge?orgId=${orgId}`}>Team knowledge</a>
        </nav>
      </header>

      <OfflineBanner feature="Alumni" fromCache={fromCache} cachedAt={cachedAt} />

      {message && <p role="status" className="telemetry-status">{message}</p>}
      {loading && !snapshotRef.current && <LoadingLines label="Loading alumni network…" />}

      {denied===401 ? <a href={`/signin?next=${encodeURIComponent(`/team/alumni?orgId=${orgId}`)}`}>Sign in again</a>
        : denied===403 ? <button type="button" onClick={()=>void load()}>Check access again</button> : null}
      {!denied && (!loading || snapshotRef.current) && (
        <section className="admin-grid">
          <form id="alumni-add" className="intel-panel" onSubmit={addAlum}>
            <span className="eyebrow">ADD AN ALUM</span>
            <label>
              Full name
              <input
                required
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
              />
            </label>
            <label>
              Graduation year
              <input
                inputMode="numeric"
                placeholder="2024"
                value={form.gradYear}
                onChange={(e) => setForm({ ...form, gradYear: e.target.value.replace(/\D/g, "").slice(0, 4) })}
              />
            </label>
            <label>
              Now doing (school / job)
              <input value={form.currentRole} onChange={(e) => setForm({ ...form, currentRole: e.target.value })} />
            </label>
            <label>
              Email
              <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </label>
            <label>
              Discord handle
              <input
                placeholder="username"
                value={form.discordHandle}
                onChange={(e) => setForm({ ...form, discordHandle: e.target.value })}
              />
            </label>
            <label>
              LinkedIn URL
              <input
                type="url"
                value={form.linkedinUrl}
                onChange={(e) => setForm({ ...form, linkedinUrl: e.target.value })}
              />
            </label>
            <label>
              Note
              <input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
            </label>
            <label className="state-control">
              <input
                type="checkbox"
                checked={form.isMentor}
                onChange={(e) => setForm({ ...form, isMentor: e.target.checked })}
              />
              <span>
                <strong>Available to mentor students</strong>
                <small>Show them in the mentors filter so current students can reach out.</small>
              </span>
            </label>
            {form.isMentor && (
              <label>
                Can help with (optional)
                <input
                  placeholder="CAD, controls, business, college apps…"
                  value={form.mentorTopic}
                  onChange={(e) => setForm({ ...form, mentorTopic: e.target.value })}
                />
              </label>
            )}
            <button className="primary-action" type="submit">
              Add to network
            </button>
          </form>

          <section className="intel-panel">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
              <span className="eyebrow">
                ALUMNI · {alumni.length}
                {mentorCount ? ` · ${mentorCount} mentor${mentorCount === 1 ? "" : "s"}` : ""}
              </span>
              {mentorCount > 0 && (
                <label className="check-field" style={{ font: "12px monospace" }}>
                  <input
                    type="checkbox"
                    checked={mentorsOnly}
                    onChange={(e) => setMentorsOnly(e.target.checked)}
                  />{" "}
                  Mentors only
                </label>
              )}
            </div>
            {!shown.length &&
              (mentorsOnly ? (
                <p className="app-muted">No mentors yet.</p>
              ) : (
                <EmptyState
                  badge={emptyCopy.badge}
                  badgeTone="setup"
                  title={emptyCopy.title}
                  description={emptyCopy.description}
                />
              ))}
            {shown.map((alum) => (
              <article className="admin-org" style={rowStyle} key={alum.id}>
                <div>
                  <strong>
                    {alum.fullName}
                    {alum.gradYear ? ` · ’${String(alum.gradYear).slice(2)}` : ""}
                  </strong>
                  <small>
                    {[
                      alum.isMentor ? `Mentor${alum.mentorTopic ? ` · ${alum.mentorTopic}` : ""}` : null,
                      alum.currentRole,
                      alum.discordHandle ? `Discord ${alum.discordHandle}` : null,
                      alum.email,
                      alum.note,
                    ]
                      .filter(Boolean)
                      .join(" · ") || "No details yet"}
                    {alum.linkedinUrl ? (
                      <>
                        {" · "}
                        <a href={alum.linkedinUrl} target="_blank" rel="noreferrer noopener">
                          LinkedIn
                        </a>
                      </>
                    ) : null}
                  </small>
                </div>
                {(isAdmin || alum.addedBy === viewerId) && (
                  <button type="button" onClick={() => void removeAlum(alum.id)}>
                    Remove
                  </button>
                )}
              </article>
            ))}
          </section>
        </section>
      )}

      {(!loading || snapshotRef.current) && isAdmin && (
        <section className="intel-panel" style={{ marginTop: "1.5rem" }}>
          <span className="eyebrow">
            DISCORD CONNECTION {discord?.configured ? `· ${discord.enabled ? "active" : "off"}` : "· not connected"}
          </span>
          <h2>Post to your team&apos;s Discord</h2>
          <p className="app-muted">
            In Discord: <strong>Server Settings → Integrations → Webhooks → New Webhook</strong>, pick the
            channel, copy the URL, and paste it here. The URL is stored securely and never shown again.
          </p>
          <div className="admin-grid">
            <div>
              <label>
                Webhook URL
                <input
                  type="url"
                  placeholder="https://discord.com/api/webhooks/…"
                  value={webhookUrl}
                  onChange={(e) => setWebhookUrl(e.target.value)}
                />
              </label>
              <label>
                Channel label (optional)
                <input
                  placeholder="#alumni"
                  value={channelLabel}
                  onChange={(e) => setChannelLabel(e.target.value)}
                />
              </label>
              <div className="intel-actions" style={{ marginTop: "0.5rem" }}>
                <button type="button" className="primary-action" disabled={!webhookUrl} onClick={() => void discordAction("save")}>
                  {discord?.configured ? "Update connection" : "Connect Discord"}
                </button>
                {discord?.configured && (
                  <button type="button" onClick={() => void discordAction("test")}>
                    Send test message
                  </button>
                )}
                {discord?.configured && alumni.length > 0 && (
                  <button type="button" onClick={() => void discordAction("digest")}>
                    Post alumni digest
                  </button>
                )}
              </div>
            </div>
            {discord?.configured && (
              <div>
                <label>
                  Announce to the alumni channel
                  <textarea
                    value={announce}
                    onChange={(e) => setAnnounce(e.target.value)}
                    rows={4}
                    maxLength={2000}
                    placeholder="Alumni mixer this Saturday at the shop — come say hi!"
                    style={{
                      width: "100%",
                      padding: "12px",
                      color: "#edf3f5",
                      background: "#091014",
                      border: "1px solid #3a4b54",
                      font: "inherit",
                      resize: "vertical",
                    }}
                  />
                </label>
                <button type="button" className="primary-action" disabled={!announce.trim()} onClick={() => void discordAction("announce")}>
                  Post announcement
                </button>
              </div>
            )}
          </div>
        </section>
      )}
    </main>
  );
}
