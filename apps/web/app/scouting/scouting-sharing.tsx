"use client";

import { useEffect, useState } from "react";
import { Button } from "../../components/ui";
import { FEATURE_API_TIMEOUT_MS } from "../../lib/nav/resolve-org";
import type { Audience, AudienceSettings } from "../../lib/scouting/audience";
import "./scouting-sharing.css";

type Settings = AudienceSettings;
/** `headingLevel`: 2 where the card sits straight under a page title (the Scouting app home). */
export function ScoutingSharing(props: { orgId: string; headingLevel?: 2 | 3; platform?: boolean }) {
  return <SharingForm key={props.orgId} {...props} />;
}
function SharingForm({ orgId, headingLevel = 3, platform }: { orgId: string; headingLevel?: 2 | 3; platform?: boolean }) {
  const endpoint = platform ? "/api/admin/scouting-audience" : "/api/scouting/sharing";
  const [choice, setChoice] = useState<Audience>("private");
  const [recipient, setRecipient] = useState("");
  const [includePit,setIncludePit]=useState(false);
  const Heading = headingLevel === 2 ? "h2" : "h3";
  const [settings, setSettings] = useState<Settings | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setSettings(null);
    setError("");
    void fetch(`${endpoint}?orgId=${encodeURIComponent(orgId)}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(FEATURE_API_TIMEOUT_MS),
    })
      .then(async (response) => {
        if (!response.ok) throw new Error("Could not load scouting sharing.");
        return response.json() as Promise<Settings>;
      })
      .then((value) => {
        if (!cancelled) { setSettings(value); setChoice(value.audience ?? (value.enabled ? "network" : "private")); setRecipient(String(value.recipientNumber ?? "")); setIncludePit(Boolean(value.includePit)); }
      })
      .catch(() => {
        if (!cancelled)
          setError(
            "Could not load scouting sharing. Connect and retry to check its current status.",
          );
      });
    return () => {
      cancelled = true;
    };
  }, [orgId, reload, endpoint]);
  async function toggle() {
    if (!settings || busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ orgId, audience:choice, includePit:choice!=="private" && includePit, recipientNumber: choice === "team" ? Number(recipient) : null }),
        signal: AbortSignal.timeout(FEATURE_API_TIMEOUT_MS),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Could not confirm the change. Retry to check the server.");
      setSettings(body as Settings);
      setIncludePit(Boolean(body.includePit));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not confirm the change.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="scout-sharing-card" aria-label="Scouting sharing">
      <div>
        <Heading>Scouting network</Heading>
        <p>
          {settings
            ? settings.enabled
              ? settings.audience === "team" ? settings.recipientNumber ? `Shared with Team ${settings.recipientNumber} only.` : "The recipient is no longer available. No other team has access." : "Shared with all signed-in Vantage teams."
              : "Only this team can see its observations."
            : "Checking your team’s sharing setting…"}
        </p>
        <details>
          <summary data-disclosure>What is shared?</summary>
          <p className="app-muted">
            Past and new match observations are available to other signed-in
            Vantage teams in the selected audience while sharing is on. Recipients see your team number, shared question labels,
            and the selected options or values. Do not put personal information in those labels or options.
            Scout account details, free-text answers, private notes, photos and action histories are excluded. Pit visits are included only if selected. Owners, admins,
            designated scouting leads and platform admins can change this setting.
          </p>
        </details>
      </div>
      {settings?.canManage ? (
        <form className="ac-form" onSubmit={e => { e.preventDefault(); void toggle(); }}>
          <label>Who can see match observations?
            <select value={choice} disabled={busy} onChange={e => setChoice(e.target.value as Audience)}>
              <option value="private">This team only</option><option value="team">One partner team</option>
              <option value="network">All Vantage teams</option>
            </select></label>
          {choice === "team" && <label>Partner FRC team number<input value={recipient} required inputMode="numeric" pattern="[1-9][0-9]{0,4}" disabled={busy} onChange={e => setRecipient(e.target.value)} /></label>}
          {choice!=="private" && <label><input type="checkbox" checked={includePit} disabled={busy} onChange={e=>setIncludePit(e.target.checked)}/>Include structured pit observations</label>}
          <Button type="submit" variant="secondary" disabled={busy || (choice === settings.audience && includePit===Boolean(settings.includePit) && (choice !== "team" || recipient === String(settings.recipientNumber ?? "")))}>{busy ? "Saving…" : "Save audience"}</Button>
        </form>
      ) : null}
      {error ? (
        <p role="alert">
          {error}{" "}
          <button type="button" onClick={() => setReload((value) => value + 1)}>
            Retry
          </button>
        </p>
      ) : null}
    </section>
  );
}
