import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SyncEntry } from "@vantage/scouting";
import { ACTION_HISTORY_KEY, recordScoutAction } from "@vantage/scouting";
import { decodeScoutQrContent } from "@vantage/scouting/qr-handoff";
import { cacheEvent, discardQuarantined, encodePendingQrPayload, getCachedEvent, getLastOrgId, listPendingEntries, listQuarantine, mergeRecordsIntoOutbox, outboxEntryState, pendingCounts, quarantineEntry, queueEntry, retryQuarantined, syncOutbox } from "../scout-offline";
import { idbValue, scoutTransaction } from "./personal-store";

const identity = vi.hoisted(() => ({ user: "a" as string | null }));
vi.mock("../offline/identity", () => ({ offlineSnapshotUser: async () => identity.user }));
const ORG = "team-one";
function entry(id = "shared-id", orgId = ORG): SyncEntry {
  return { clientId: id, orgId, schemaId: "schema", type: "match", eventKey: "2026test", matchKey: "2026test_qm1", teamKey: "frc1", confidence: "normal", source: "manual", updatedAt: "2026-09-26T12:00:00Z", payload: { score: 0 } };
}

describe("personal scouting on shared devices", () => {
  beforeEach(() => { identity.user = "a"; vi.stubGlobal("indexedDB", new IDBFactory()); vi.stubGlobal("navigator", { onLine: true }); });
  afterEach(() => vi.unstubAllGlobals());

  it("blocks new read caches at quota but preserves and accepts unsent reports", async () => {
    await cacheEvent(ORG, { saved: "event" });
    vi.stubGlobal("navigator", { onLine: true, storage: { estimate: async () => ({ usage: 1024, quota: 1024 }) } });
    await expect(cacheEvent(ORG, { replacement: true })).rejects.toThrow("cache limit");
    await queueEntry(entry("quota-report"));
    expect((await listPendingEntries()).map(row => row.clientId)).toEqual(["quota-report"]);
    expect(await getCachedEvent(ORG)).toEqual({ saved: "event" });
  });

  it("keeps two people's identical client IDs, cache, counts and last team separate", async () => {
    await queueEntry(entry());
    await cacheEvent(ORG, { myEntries: ["a-private"] });
    identity.user = "b";
    expect(await listPendingEntries()).toEqual([]);
    expect(await getCachedEvent(ORG)).toBeNull();
    expect(await getLastOrgId()).toBeNull();
    expect(await pendingCounts()).toEqual({ entries: 0, media: 0, quarantined: 0 });
    await queueEntry({ ...entry(), payload: { score: 3 } });
    identity.user = "a";
    expect((await listPendingEntries())[0].payload.score).toBe(0);
    expect(await getCachedEvent(ORG)).toEqual({ myEntries: ["a-private"] });
    expect(await getLastOrgId()).toBe(ORG);
  });

  it("can resume a linked event offline without treating it as the active schedule", async () => {
    const active = { eventKey: "2026a", matches: ["active"] };
    const linked = { eventKey: "2026b", matches: ["linked"] };
    await cacheEvent(ORG, active);
    await cacheEvent(ORG, linked, linked.eventKey);
    expect(await getCachedEvent(ORG)).toEqual(active);
    expect(await getCachedEvent(ORG, active.eventKey)).toEqual(active); // old single-record cache
    expect(await getCachedEvent(ORG, linked.eventKey)).toEqual(linked);
    expect(await getCachedEvent(ORG, "2026other")).toBeNull();
    identity.user = "b";
    expect(await getCachedEvent(ORG, linked.eventKey)).toBeNull();
  });

  it("rejects anonymous saves and does not read or adopt the legacy database", async () => {
    const open = indexedDB.open("vantage-scouting", 3);
    open.onupgradeneeded = () => open.result.createObjectStore("entry-outbox", { keyPath: "clientId" });
    const legacy = await idbValue(open);
    const tx = legacy.transaction("entry-outbox", "readwrite");
    await idbValue(tx.objectStore("entry-outbox").put(entry("legacy")));
    expect(await listPendingEntries()).toEqual([]);
    const read = legacy.transaction("entry-outbox", "readonly");
    expect(await idbValue(read.objectStore("entry-outbox").count())).toBe(1);
    legacy.close();
    identity.user = null;
    expect(await listPendingEntries()).toEqual([]);
    await expect(queueEntry(entry())).rejects.toThrow("Sign in");
  });

  it("exports only this scout's selected team and preserves history through QR import", async () => {
    const payload = recordScoutAction({}, { score: 0 }, { id: "event-1", at: "2026-09-26T12:00:00Z" });
    await queueEntry({ ...entry(), payload });
    await queueEntry(entry("other-team", "team-two"));
    const qr = await encodePendingQrPayload({ orgId: ORG });
    const decoded = decodeScoutQrContent(qr);
    if (decoded.kind === "handoff") throw new Error("Expected embedded code");
    expect(decoded.records).toHaveLength(1);
    expect(decoded.records[0].payload[ACTION_HISTORY_KEY]).toEqual(payload[ACTION_HISTORY_KEY]);
    identity.user = "b";
    await mergeRecordsIntoOutbox({ records: decoded.records, orgId: ORG, schemaId: "schema", type: "match" });
    expect((await listPendingEntries())[0].payload[ACTION_HISTORY_KEY]).toEqual(payload[ACTION_HISTORY_KEY]);
    identity.user = "a";
    expect(await listPendingEntries()).toHaveLength(2);
  });

  it("does not clear a second team's queue during a QR merge", async () => {
    await queueEntry(entry("other-team", "team-two"));
    const incoming = entry("incoming");
    await mergeRecordsIntoOutbox({ records: [incoming], orgId: ORG, schemaId: "schema", type: "match" });
    expect((await listPendingEntries()).map(row => row.clientId).sort()).toEqual(["incoming", "other-team"]);
  });

  it("isolates quarantine retry and discard, including same-client-ID collisions", async () => {
    await queueEntry(entry());
    expect(await quarantineEntry(entry(), "Required answer missing")).toBe(true);
    identity.user = "b";
    expect(await listQuarantine()).toEqual([]);
    expect(await retryQuarantined("shared-id")).toBe(false);
    await discardQuarantined("shared-id");
    identity.user = "a";
    expect(await listQuarantine()).toHaveLength(1);
    expect(await retryQuarantined("shared-id")).toBe(true);
    expect(await listPendingEntries()).toHaveLength(1);
  });

  it("preserves a corrected copy when an older save is rejected", async () => {
    await queueEntry({ ...entry(), payload: { score: 5 }, updatedAt: "2026-09-26T12:01:00Z" });
    expect(await quarantineEntry(entry(), "Older rejection")).toBe(false);
    expect(await listQuarantine()).toEqual([]);
    expect((await listPendingEntries())[0].payload.score).toBe(5);
  });

  it("sends only the current person's current team, then removes acknowledged rows", async () => {
    await queueEntry(entry());
    await queueEntry(entry("other-team", "team-two"));
    identity.user = "b";
    const send = vi.fn(async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      return { ok: true, json: async () => ({ acknowledgements: body.entries.map((e: SyncEntry) => ({ clientId: e.clientId })) }) };
    });
    vi.stubGlobal("fetch", send);
    expect((await syncOutbox(ORG, { maxAttempts: 1 })).count).toBe(0);
    expect(send).not.toHaveBeenCalled();
    identity.user = "a";
    expect((await syncOutbox(ORG, { maxAttempts: 1 })).count).toBe(1);
    expect(JSON.parse(String(send.mock.calls[0][1].body)).entries.map((row: SyncEntry) => row.clientId)).toEqual(["shared-id"]);
    expect((await listPendingEntries()).map(row => row.clientId)).toEqual(["other-team"]);
  });

  it("uploads a next robot queued while the previous upload is in flight", async () => {
    await queueEntry(entry("first-robot"));
    let queuedNext = false;
    const send = vi.fn(async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      if (!queuedNext) {
        queuedNext = true;
        await queueEntry({ ...entry("next-robot"), teamKey: "frc2" });
      }
      return { ok: true, json: async () => ({ acknowledgements: body.entries.map((row: SyncEntry) => ({ clientId: row.clientId })) }) };
    });
    vi.stubGlobal("fetch", send);
    expect((await syncOutbox(ORG, { maxAttempts: 1 })).count).toBe(2);
    expect(send).toHaveBeenCalledTimes(2);
    expect(await listPendingEntries()).toEqual([]);
  });

  it("preserves queued data when identity switches during an upload", async () => {
    await queueEntry(entry());
    vi.stubGlobal("fetch", vi.fn(async () => {
      identity.user = "b";
      return { ok: true, json: async () => ({ acknowledgements: [{ clientId: "shared-id" }] }) };
    }));
    await expect(syncOutbox(ORG, { maxAttempts: 1 })).rejects.toThrow("account changed");
    identity.user = "a";
    expect(await listPendingEntries()).toHaveLength(1);
  });

  it("reports where a saved entry ended up: sent, set aside with the reason, or still waiting", async () => {
    await queueEntry(entry("viewer-report"));
    const viewOnly = "View only — you can look but not change this. Ask a team owner or admin for Team member access.";
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 403, json: async () => ({ error: viewOnly, reason: "view_only" }) })));
    const refused = await syncOutbox(ORG, { maxAttempts: 1 });
    // A 403 used to leave the row queued (and the receipt said "Sent to your team.").
    expect(refused.sent).toEqual([]);
    expect(refused.setAside).toEqual([{ clientId: "viewer-report", reason: viewOnly }]);
    expect(await outboxEntryState(ORG, "viewer-report")).toEqual({ state: "set-aside", reason: viewOnly });

    await queueEntry(entry("signed-out-report"));
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 401, json: async () => ({ error: "Your session ended. Sign in again." }) })));
    const signedOut = await syncOutbox(ORG, { maxAttempts: 1 });
    expect(signedOut.failure).toBe("signed-out");
    expect(await outboxEntryState(ORG, "signed-out-report")).toEqual({ state: "queued" });

    vi.stubGlobal("fetch", vi.fn(async () => { throw new DOMException("The operation timed out.", "TimeoutError"); }));
    const timedOut = await syncOutbox(ORG, { maxAttempts: 1 });
    expect(timedOut.failure).toBe("unreachable");
    expect(await outboxEntryState(ORG, "signed-out-report")).toEqual({ state: "queued" });

    vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      return { ok: true, json: async () => ({ acknowledgements: body.entries.map((row: SyncEntry) => ({ clientId: row.clientId })) }) };
    }));
    const delivered = await syncOutbox(ORG, { maxAttempts: 1 });
    expect(delivered.sent).toEqual(["signed-out-report"]);
    expect(delivered.failure).toBeNull();
    expect(await outboxEntryState(ORG, "signed-out-report")).toEqual({ state: "gone" });
  });

  it("rolls back interrupted transactions instead of claiming an offline save", async () => {
    await expect(scoutTransaction("a", "entry-outbox", "readwrite", async tx => {
      tx.objectStore("entry-outbox").put(entry());
      tx.abort();
    })).rejects.toThrow();
    expect(await listPendingEntries()).toEqual([]);
  });
});
