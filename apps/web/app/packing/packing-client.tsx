"use client";

import { staleCopyNotice, staleCopyProps } from "../../lib/ui/stale-copy";
import { useCallback, useEffect, useRef, useState } from "react";
import { OfflineBanner } from "../../components/offline-banner";
import { Button, EmptyState, askConfirm } from "../../components/ui";
import { FEATURE_API_TIMEOUT_MS, persistOrgIdInUrl } from "../../lib/nav/resolve-org";
import {
  QUEUED_ON_DEVICE,
  getFeatureSnapshot,
  isBrowserOffline,
  putFeatureSnapshot,
  clearFeatureSnapshot,
  queueProductWrite,
  syncOutbox,
} from "../../lib/offline";
import {
  applyPackingLocalWrite,
  groupPacking,
  isPackingQueueableAction,
  packProgress,
  packingListTitle,
  type PackingList,
  type PackingView,
} from "../../lib/packing";
import { scoutEventLabel } from "../../lib/scouting/scouting-related";
import { PACKING_RELATED_INCLUDE, packingRelatedLinks } from "../../lib/packing/related";
import { classifyLoadFailure, loadFailureCopy } from "../../lib/ui/load-failure";
import { teamProseLabel } from "../../components/app-shell-model";
import { mentionsWaitlist, withWaitlistLink } from "../../components/waitlist-link";
import { LoadingLines } from "../../components/ui/skeleton";

type ActionBody = Record<string, unknown> & { action: string; orgId: string };

function isPackingView(value: unknown): value is PackingView {
  if (!value || typeof value !== "object") return false;
  const status = (value as { status?: unknown }).status;
  return status === "setup_required" || status === "ready";
}

async function persistPackingSnapshot(orgHint: string, data: PackingView): Promise<void> {
  const cacheOrg = data.context.orgId?.trim() || orgHint;
  if (!cacheOrg) return;
  try {
    await putFeatureSnapshot("packing", cacheOrg, data);
    if (!orgHint) await putFeatureSnapshot("packing", "_", data);
  } catch {
    // Live packing list already painted; IndexedDB is best-effort.
  }
}

function PackingRelatedStrip({ orgId }: { orgId?: string | null }) {
  const links = packingRelatedLinks(orgId, { include: [...PACKING_RELATED_INCLUDE] });
  if (!links.length) return null;
  return (
    <nav className="product-hub-related" aria-label="Related packing tools">
      {links.map((link) => (
        <a key={link.href} href={link.href}>{link.label}</a>
      ))}
    </nav>
  );
}

function fmtWhen(iso: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

function ListDetail({
  list,
  orgId,
  busyKey,
  run,
}: {
  list: PackingList;
  orgId: string;
  busyKey: string | null;
  run: (body: ActionBody, key: string) => Promise<void>;
}) {
  const [category, setCategory] = useState("Other");
  const [label, setLabel] = useState("");
  const [quantity, setQuantity] = useState("");
  const [requestLabel, setRequestLabel] = useState("");
  const [requestNote, setRequestNote] = useState("");
  const progress = packProgress(list.items);
  const groups = groupPacking(list.items);
  const pending = list.requests ?? [];
  const busy = busyKey != null;

  return (
    <section className="pack-detail app-card">
      <header className="pack-detail-head">
        <div>
          <h2>{list.title}</h2>
          <p className="app-muted">
            {progress.packed}/{progress.total} packed
            {list.eventKey
              ? ` · ${scoutEventLabel({ eventKey: list.eventKey }) ?? ""}`
              : ""}
            {list.createdByName ? ` · by ${list.createdByName}` : ""}
          </p>
        </div>
        <div className="pack-head-actions">
          {progress.done ? <span className="app-badge good">All packed</span> : null}
          {list.canManageMaster ? (
          <button
            type="button"
            className="pack-link"
            disabled={busy}
            onClick={async () => {
              if (await askConfirm({ title: "Unpack everything (reset for the next event)?", body: null, confirmLabel: "Unpack all", tone: "destructive" })) {
                void run({ action: "reset_list", orgId, id: list.id }, "reset");
              }
            }}
          >
            Reset
          </button>
          ) : null}
          {list.canManageMaster ? (
          <button
            type="button"
            className="pack-link danger"
            disabled={busy}
            onClick={async () => {
              if (await askConfirm({ title: `Delete list “${list.title}”?`, body: null, confirmLabel: "Delete list", tone: "destructive" })) {
                void run({ action: "delete_list", orgId, id: list.id }, "delete");
              }
            }}
          >
            Delete
          </button>
          ) : null}
        </div>
      </header>

      <div className="pack-track" role="progressbar" aria-valuenow={progress.percent} aria-valuemin={0} aria-valuemax={100}>
        <i style={{ width: `${progress.percent}%` }} className={progress.done ? "done" : undefined} />
      </div>

      <section className="pack-inbox" aria-label="Packing requests">
        <h3>
          Requested items
          <span>{pending.length} pending</span>
        </h3>
        {pending.length === 0 ? (
          <p className="app-muted pack-inbox-empty">
            Teammates submit what they need packed here — the packing lead accepts onto the master list.
          </p>
        ) : (
          <ul>
            {pending.map((request) => (
              <li key={request.id}>
                <div>
                  <strong>{request.label}</strong>
                  {request.quantity > 1 ? <b className="pack-qty">×{request.quantity}</b> : null}
                  <small className="app-muted pack-inbox-meta">
                    {request.requestedName}
                    {request.category && request.category !== "Other" ? ` · ${request.category}` : ""}
                    {request.note ? ` · ${request.note}` : ""}
                  </small>
                </div>
                <div className="pack-inbox-actions">
                  {list.canManageMaster ? (
                    <>
                      <button
                        type="button"
                        className="pack-link"
                        disabled={busy}
                        onClick={() => void run({ action: "accept_request", orgId, id: request.id }, `req:${request.id}`)}
                      >
                        Add to list
                      </button>
                      <button
                        type="button"
                        className="pack-link danger"
                        disabled={busy}
                        onClick={() => void run({ action: "dismiss_request", orgId, id: request.id }, `req:${request.id}`)}
                      >
                        Dismiss
                      </button>
                    </>
                  ) : (
                    <small className="app-muted">Waiting on packing lead</small>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
        <form
          className="pack-add"
          onSubmit={(event) => {
            event.preventDefault();
            if (!requestLabel.trim()) return;
            void run(
              {
                action: "request_item",
                orgId,
                listId: list.id,
                category: "Other",
                label: requestLabel.trim(),
                quantity: 1,
                note: requestNote.trim() || null,
              },
              "request-item",
            ).then(() => {
              setRequestLabel("");
              setRequestNote("");
            });
          }}
        >
          <input
            aria-label="Item to request"
            value={requestLabel}
            disabled={busy}
            placeholder="What should we pack? (fast request)"
            onChange={(event) => setRequestLabel(event.target.value)}
          />
          <input
            aria-label="Packing request note"
            value={requestNote}
            disabled={busy}
            placeholder="Optional note"
            onChange={(event) => setRequestNote(event.target.value)}
          />
          <Button variant="secondary" type="submit" disabled={busy || !requestLabel.trim()}>
            Request pack
          </Button>
        </form>
      </section>

      {groups.map((group) => {
        const groupProgress = packProgress(group.items);
        return (
          <article key={group.category} className="pack-group">
            <h3>
              {group.category}
              <span>
                {groupProgress.packed}/{groupProgress.total}
              </span>
            </h3>
            <ul>
              {group.items.map((item) => (
                <li key={item.id} className={item.packed ? "packed" : undefined}>
                  <label>
                    <input
                      type="checkbox"
                      checked={item.packed}
                      disabled={busyKey === `item:${item.id}`}
                      onChange={(event) =>
                        void run({ action: "toggle_item", orgId, id: item.id, packed: event.target.checked }, `item:${item.id}`)
                      }
                    />
                    <span>
                      {item.label}
                      {item.quantity > 1 ? <b className="pack-qty">×{item.quantity}</b> : null}
                      {item.packed && item.packedByName ? (
                        <small className="app-muted">
                          {" "}
                          · {item.packedByName} {fmtWhen(item.packedAt)}
                        </small>
                      ) : null}
                    </span>
                  </label>
                  {list.canManageMaster ? (
                  <button
                    type="button"
                    className="pack-link danger"
                    aria-label="Remove item"
                    disabled={busy}
                    onClick={() => void run({ action: "delete_item", orgId, id: item.id }, `item:${item.id}`)}
                  >
                    ✕
                  </button>
                  ) : null}
                </li>
              ))}
            </ul>
          </article>
        );
      })}

      {list.canManageMaster ? (
      <form
        className="pack-add"
        onSubmit={(event) => {
          event.preventDefault();
          if (!label.trim()) return;
          void run(
            {
              action: "add_item",
              orgId,
              listId: list.id,
              category: category.trim() || "Other",
              label: label.trim(),
              quantity: quantity === "" ? 1 : Number(quantity),
            },
            "add-item",
          ).then(() => {
            setLabel("");
            setQuantity("");
          });
        }}
      >
        <input aria-label="Packing category" value={category} disabled={busy} placeholder="Category" onChange={(e) => setCategory(e.target.value)} />
        <input aria-label="Packing item" value={label} disabled={busy} placeholder="Item (e.g. Spare intake wheels)" onChange={(e) => setLabel(e.target.value)} />
        <input
          type="number"
          min={1}
          step={1}
          placeholder="Qty"
          className="pack-qty-input"
          aria-label="Packing quantity"
          value={quantity}
          disabled={busy}
          onChange={(e) => setQuantity(e.target.value)}
        />
        <Button variant="secondary" type="submit" disabled={busy || !label.trim()}>
          Add to master list
        </Button>
      </form>
      ) : (
        <p className="app-muted">Need something packed? Submit a request above — only the packing lead edits the master list.</p>
      )}
    </section>
  );
}

export default function PackingClient() {
  const [view, setView] = useState<PackingView | null>(null);
  const [error, setError] = useState("");
  const [fetchFailed, setFetchFailed] = useState(false);
  // Kept so an expired session offers sign-in instead of a Retry that cannot work.
  const [errorStatus, setErrorStatus] = useState<number | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [newTitle, setNewTitle] = useState("");
  const [fromCache, setFromCache] = useState(false);
  const [cachedAt, setCachedAt] = useState<string | null>(null);
  const viewRef = useRef<PackingView | null>(null);
  viewRef.current = view;

  const load = useCallback(async () => {
    const params = new URLSearchParams(window.location.search);
    const urlOrg = params.get("orgId")?.trim() ?? "";
    let hadCache = Boolean(viewRef.current);
    try {
      const cached = await getFeatureSnapshot<PackingView>("packing", urlOrg || "_");
      if (!viewRef.current && cached?.data && isPackingView(cached.data)) {
        setView(cached.data);
        setFromCache(true);
        setCachedAt(cached.cachedAt);
        hadCache = true;
      }
    } catch {
      // IndexedDB missing or blocked; live fetch still runs.
    }
    setFetchFailed(false);
    setErrorStatus(null);
    try {
      const response = await fetch(`/api/packing${urlOrg ? `?orgId=${encodeURIComponent(urlOrg)}` : ""}`, {
        cache: "no-store",
        signal: AbortSignal.timeout(FEATURE_API_TIMEOUT_MS),
      });
      const data = (await response.json()) as PackingView | { error?: string };
      if (response.status === 401 || response.status === 403) {
        setView(null);
        setFromCache(false);
        setCachedAt(null);
        setError("error" in data && data.error ? data.error : "Could not load packing lists.");
        setErrorStatus(response.status);
        setFetchFailed(true);
        void clearFeatureSnapshot("packing", urlOrg || "_");
        if (urlOrg) void clearFeatureSnapshot("packing", urlOrg);
        return;
      }
      if (!response.ok || !isPackingView(data)) {
        if (hadCache || viewRef.current) {
          setFromCache(true);
          setError(staleCopyNotice("Packing"));
          setFetchFailed(false);
          return;
        }
        setError("error" in data && data.error ? data.error : "Could not load packing lists.");
        setErrorStatus(response.status);
        setFetchFailed(true);
        return;
      }
      setError("");
      setView(data);
      setFromCache(false);
      setCachedAt(null);
      if (data.context.orgId) persistOrgIdInUrl(data.context.orgId);
      await persistPackingSnapshot(urlOrg, data);
    } catch {
      if (hadCache || viewRef.current) {
        setFromCache(true);
        setError(staleCopyNotice("Packing"));
        setFetchFailed(false);
        return;
      }
      setFetchFailed(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const orgId = params.get("orgId") ?? "";
    if (!orgId) return;
    const onOnline = () => {
      void syncOutbox({ orgId }).then(() => load());
    };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [load]);

  const run = useCallback(
    async (body: ActionBody, key: string) => {
      if (isBrowserOffline() && isPackingQueueableAction(body.action) && body.orgId) {
        await queueProductWrite({
          feature: "packing_action",
          orgId: body.orgId,
          payload: body,
        });
        setView((current) => {
          if (!current) return current;
          const next = applyPackingLocalWrite(current, body, new Date().toISOString());
          void persistPackingSnapshot(String(body.orgId), next);
          return next;
        });
        setError(QUEUED_ON_DEVICE);
        return;
      }
      setBusyKey(key);
      setError("");
      try {
        const response = await fetch("/api/packing", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(FEATURE_API_TIMEOUT_MS),
        });
        const data = (await response.json()) as { error?: string; id?: string };
        if (!response.ok) {
          setError(data.error ?? "Action failed.");
          return;
        }
        if (body.action === "create_list" && data.id) setSelectedId(data.id);
        if (body.action === "delete_list") setSelectedId(null);
        await load();
      } catch {
        if (isBrowserOffline() && isPackingQueueableAction(body.action) && body.orgId) {
          await queueProductWrite({
            feature: "packing_action",
            orgId: body.orgId,
            payload: body,
          });
          setView((current) => {
            if (!current) return current;
            const next = applyPackingLocalWrite(current, body, new Date().toISOString());
            void persistPackingSnapshot(String(body.orgId), next);
            return next;
          });
          setError(QUEUED_ON_DEVICE);
          return;
        }
        setError("Network error — changes were not saved.");
      } finally {
        setBusyKey(null);
      }
    },
    [load],
  );

  if (!view) {
    return (
      <main className="module-page pack-page">
        <header className="app-page-header">
          <div>
            <span className="breadcrumbs">Logistics / Packing</span>
            <h1>Packing Lists</h1>
            <PackingRelatedStrip />
          </div>
        </header>
        <OfflineBanner feature="Packing" fromCache={fromCache} cachedAt={cachedAt} />
        <div className="app-card pack-empty">
          {fetchFailed ? (
            (() => {
              const copy = loadFailureCopy(
                classifyLoadFailure({
                  status: errorStatus,
                  message: error,
                  online: typeof navigator === "undefined" ? true : navigator.onLine,
                }),
                {
                  nextPath:
                    typeof window === "undefined"
                      ? null
                      : `${window.location.pathname}${window.location.search}`,
                  message: error || "Check your connection and try again.",
                },
              );
              return (
                <>
                  <strong>{copy.title}</strong>
                  <p className="app-muted">{copy.description}</p>
                  {copy.primary ? (
                    <Button as="a" variant="primary" href={copy.primary.href}>
                      {copy.primary.label}
                    </Button>
                  ) : null}
                  {copy.showRetry ? (
                    <Button variant="secondary" type="button" onClick={() => void load()}>
                      Retry
                    </Button>
                  ) : null}
                </>
              );
            })()
          ) : (
            <LoadingLines label="Loading packing lists…" />
          )}
        </div>
      </main>
    );
  }

  if (view.status === "setup_required") {
    const offerWaitlist =
      !view.context.orgId && mentionsWaitlist(view.message);
    return (
      <main className="module-page pack-page">
        <header className="app-page-header">
          <div>
            <span className="breadcrumbs">Logistics / Packing</span>
            <h1>Packing Lists</h1>
            <p>
              {offerWaitlist
                ? withWaitlistLink(view.message)
                : "Competition load-out checklists so nothing gets left in the shop."}
            </p>
            <PackingRelatedStrip orgId={view.context.orgId} />
          </div>
        </header>
        <OfflineBanner feature="Packing" fromCache={fromCache} cachedAt={cachedAt} />
        <EmptyState
          soft
          badge="Needs setup"
          badgeTone="setup"
          title="Choose your team"
          description={offerWaitlist ? withWaitlistLink(view.message) : view.message}
          className={offerWaitlist ? "pack-setup" : undefined}
        >
          {offerWaitlist ? (
            <div className="pack-setup-actions">
              <Button as="a" variant="primary" href="/workspace">
                Choose your team
              </Button>
              <a className="pack-setup-waitlist" href="/#waitlist">
                Join the waitlist
              </a>
            </div>
          ) : (
            <Button as="a" variant="primary" href="/workspace">
              Choose your team
            </Button>
          )}
        </EmptyState>
      </main>
    );
  }

  const orgId = view.context.orgId ?? "";
  const lists = view.lists;
  const selected = lists.find((list) => list.id === selectedId) ?? lists[0] ?? null;

  const eventLabel = scoutEventLabel({
    eventName: view.context.eventName,
    eventKey: view.context.eventKey,
  });
  const createList = () => {
    const title = packingListTitle(newTitle, eventLabel);
    void run(
      { action: "create_list", orgId, title, eventKey: view.context.eventKey, seedTemplate: true },
      "create",
    ).then(() => setNewTitle(""));
  };

  return (
    <main className="module-page pack-page">
      <header className="app-page-header">
        <div>
          <span className="breadcrumbs">Logistics / Packing</span>
          <h1>Packing Lists</h1>
          <p>
            Load-out checklists for {teamProseLabel(view.context.teamNumber, view.context.orgName) ?? "your team"} — seeded with the standard FRC
            competition kit. Teammates request extras; the packing lead owns the master list.
          </p>
          {/* Packing sits between the shelf it draws from, the trip it loads
              into, and the dated pre-event checklist. */}
          <PackingRelatedStrip orgId={view.context.orgId} />
        </div>
        <div className="pack-header-actions">
          <input
            aria-label="New packing list name"
            value={newTitle}
            placeholder="New list name"
            disabled={busyKey === "create"}
            onChange={(event) => setNewTitle(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") createList();
            }}
          />
          <Button variant={lists.length === 0 ? "secondary" : "primary"} type="button" disabled={busyKey === "create"} onClick={createList}>
            New list
          </Button>
        </div>
      </header>
      <OfflineBanner feature="Packing" fromCache={fromCache} cachedAt={cachedAt} />

      {error ? (
        <p {...staleCopyProps(error)}>
          {error}
        </p>
      ) : null}

      {lists.length === 0 ? (
        <div className="app-card pack-empty">
          <strong>{eventLabel ? `No packing lists yet for ${eventLabel}` : "No packing lists yet"}</strong>
          <p className="app-muted">Create one — it seeds the standard competition load-out (batteries, tools, spares, drive station, safety).</p>
          <Button variant="primary" type="button" disabled={busyKey === "create"} onClick={createList}>
            Create competition load-out
          </Button>
        </div>
      ) : (
        <div className="pack-layout">
          <aside className="pack-list-nav">
            {lists.map((list) => {
              const progress = packProgress(list.items);
              return (
                <button
                  key={list.id}
                  type="button"
                  className={list.id === selected?.id ? "pack-nav-item active" : "pack-nav-item"}
                  onClick={() => setSelectedId(list.id)}
                >
                  <strong>{list.title}</strong>
                  <span className="pack-nav-sub">
                    {progress.packed}/{progress.total} packed{progress.done ? " ✓" : ""}
                    {(list.requests?.length ?? 0) > 0 ? ` · ${list.requests.length} requested` : ""}
                  </span>
                  <span className="pack-nav-track">
                    <i style={{ width: `${progress.percent}%` }} className={progress.done ? "done" : undefined} />
                  </span>
                </button>
              );
            })}
          </aside>
          {selected ? <ListDetail key={selected.id} list={selected} orgId={orgId} busyKey={busyKey} run={run} /> : null}
        </div>
      )}
    </main>
  );
}
