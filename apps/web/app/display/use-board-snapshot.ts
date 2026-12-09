"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { anySignal } from "../../lib/abort/any-signal";

/** Snapshot reads are scoped to one TV link. Even an already-parsed older
 * response must not restore a previous board after revocation or navigation. */
export function useBoardSnapshot<T extends { board: unknown }>(endpoint: string, access: { token?: string; orgId?: string; boardId?: string }) {
  const query = access.token ? new URLSearchParams({ token: access.token }) : access.orgId && access.boardId
    ? new URLSearchParams({ orgId: access.orgId, boardId: access.boardId }) : null;
  const url = query ? `${endpoint}?${query}` : "";
  const request = useRef<AbortController | null>(null);
  const [record, setRecord] = useState<{ url: string; data: T | null; error: string } | null>(null);
  const refresh = useCallback(async () => {
    if (!url) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    let refused = false;
    try {
      const response = await fetch(url, { cache: "no-store", signal: anySignal([controller.signal, AbortSignal.timeout(12_000)]) });
      refused = [401,403,404].includes(response.status);
      const payload = await response.json() as T & { error?: string };
      if (!response.ok || !payload.board) throw new Error(payload.error || "This board is unavailable.");
      if (!controller.signal.aborted) setRecord({ url, data: payload, error: "" });
    } catch (e) {
      if (!controller.signal.aborted) setRecord(previous => ({
        url, data: refused || previous?.url !== url ? null : previous.data, error: e instanceof Error ? e.message : "Display offline",
      }));
    }
  }, [url]);
  useEffect(() => {
    void refresh();
    const visible = () => { if (document.visibilityState !== "hidden") void refresh(); };
    const timer = window.setInterval(visible, 30_000);
    window.addEventListener("online", visible);
    document.addEventListener("visibilitychange", visible);
    return () => { request.current?.abort(); clearInterval(timer); window.removeEventListener("online", visible); document.removeEventListener("visibilitychange",visible); };
  }, [refresh]);
  return { data: record?.url === url ? record.data : null, error: !url ? "This screen needs its TV link." : record?.url === url ? record.error : "", refresh };
}
