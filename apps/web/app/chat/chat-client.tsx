"use client";

import { anySignal } from "../../lib/abort/any-signal";
import { aiConnectionHref } from "../../lib/ai/connection";
import { ChatConnectDialog } from "./chat-connect-dialog";
import { ChatSettingsDialog, type ChatMemory, type ChatMemorySettings } from "./chat-settings-dialog";
import { ChatStatusPrimary } from "./chat-status-action";
import { useLocalStarter } from "./use-local-starter";

import { useEffect, useMemo, useRef, useState } from "react";
import { AiActionProposals } from "../../components/ai-action-proposals";
import { AiCreditLine } from "../../components/ai-credit-line";
import { AiSponsorBranding } from "../../components/ai-sponsor-branding";
import { MeteredAiCutoffBanner } from "../../components/metered-ai-cutoff-banner";
import { SponsoredPromoBanner } from "../../components/sponsored-promo-banner";
import { resolveCutoffErrorCode } from "../../components/usage-cutoff-banner";
import { ModelProvenance, Button, EmptyState, PageMain, Modal, askConfirm } from "../../components/ui";
import { composerStore } from "../../lib/chat/composer-draft";
import { chatWriteHeaders, isChangedChatAccount } from "../../lib/chat/session-binding";
import { Icon } from "../../components/icon";
import {
  AI_CHAT_SCOPE_CARDS,
  aiChatShellCopy,
  classifyAiChatShell,
} from "../../lib/ai-chat/ai-chat-related";
import {
  aiSkillById,
  canSaveSkillDraft,
  pageLabelFor,
  type AiSkillDraftKind,
} from "../../lib/ai-skills/catalog";
import { sponsorDraftKind } from "../../lib/ai-skills/sponsorships";
import { hubHref } from "../../lib/nav/hubs";
import { fetchProductSession } from "../../lib/nav/product-session";
import { strategyCanSync } from "../../lib/strategy/strategy-related";
import {
  SkillChip,
  SkillPreviewCard,
  SkillStarters,
  StarterGroups,
  type SkillAvailabilityRow,
  type SkillPreview,
} from "./ask-ai-skills";
import { BackgroundRunCard, backgroundRunLabel, useBackgroundWork } from "./background-work";
import { refusedConnection, useAiConnection } from "./use-ai-connection";
import { CONNECTION_NOTE_ID, ConnectionNote } from "./connection-note";

const DRAFT_RETRY = "Couldn’t reopen your conversation. Your unsent draft is still on this device.";

type Thread = { id: string; title: string; scope: "private" | "team"; owned?: boolean };
type SourceRef = {
  type: string;
  id: string;
  classification?: string;
  toolName?: string;
  status?: string;
  summary?: string;
};
type Message = {
  id: string;
  role: string;
  content: string;
  explicitlyShared: boolean;
  provider?: string;
  model?: string;
  sourceRefs?: SourceRef[] | null;
  tokenCount?: number | null;
};
type TurnSkill = { id: string; name: string; source: "pinned" | "keyword" | "model" };

/** The page Ask AI was opened from: shown on the chip, sent to the skill as data. */
export type AskAiPageContext = {
  from?: string | null;
  about?: string | null;
  sponsorId?: string | null;
  teamKey?: string | null;
  matchKey?: string | null;
};

/** Tool references other than skills (skills get their own line). */
function toolRefs(refs: SourceRef[] | null | undefined) {
  return (refs ?? []).filter((ref) => (ref.toolName || ref.type === "module_fact") && !ref.toolName?.startsWith("skill."));
}

function skillRefs(refs: SourceRef[] | null | undefined) {
  return (refs ?? []).filter((ref) => ref.toolName?.startsWith("skill."));
}

function memoryRefs(refs: SourceRef[] | null | undefined) {
  return (refs ?? []).filter((ref) => ref.type === "private_memory" || ref.type === "team_memory");
}

function bridgeRefs(refs: SourceRef[] | null | undefined) {
  return (refs ?? []).filter(
    (ref) =>
      ref.type === "github_file" ||
      ref.type === "vscode_selection" ||
      ref.classification === "github_file" ||
      ref.classification === "vscode_selection",
  );
}

const DRAFT_KIND_LABEL: Record<AiSkillDraftKind, string> = {
  cold_intro: "Intro email",
  sponsorship_ask: "Sponsorship ask",
  renewal: "Renewal email",
  thank_you: "Thank-you",
  grant_followup: "Grant follow-up",
  grant: "Grant answer",
};

/**
 * Ask AI — the one assistant. It picks a skill for each question (or keeps the one the person or
 * the page chose), and every page opens it the same way. Writer drafting and the former Agent
 * tab live here too: the Writing skill, and "Work on this in the background".
 */
export default function ChatClient({
  orgId,
  initialPrompt = "",
  source = "",
  contextId = "",
  initialSkill = null,
  page = {},
  initialMode = null,
}: {
  orgId: string;
  initialPrompt?: string;
  source?: string;
  contextId?: string;
  /** Skill to open on (the page's skill, or ?skill=). */
  initialSkill?: string | null;
  page?: AskAiPageContext;
  /** "background": open with "Work on this in the background" on (the former Agent tab). */
  initialMode?: "background" | null;
}) {
  const [threads, setThreads] = useState<Thread[]>([]);
  const [thread, setThread] = useState<Thread | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [memories, setMemories] = useState<ChatMemory[]>([]);
  const [memorySettings, setMemorySettings] = useState<ChatMemorySettings | null>(null);
  const [text, paintText] = useState(initialPrompt);
  const draft = useRef<ReturnType<typeof composerStore> | null>(null);
  const account = useRef<string | null>(null);
  const draftSlot = useRef("new:private");
  const currentText = useRef(initialPrompt);
  const [hasOlder, setHasOlder] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const historyGeneration = useRef(0);
  const [draftUnavailable, setDraftUnavailable] = useState(false);
  function setText(next: string | ((current: string) => string)) {
    const value = typeof next === "function" ? next(currentText.current) : next;
    currentText.current = value;
    paintText(value);
    if (draft.current) setDraftUnavailable(!draft.current.save(draftSlot.current, value));
  }
  function openDraft(slot: string, seed = "") {
    draftSlot.current = slot;
    draft.current?.select(slot);
    const saved = draft.current?.read(slot);
    currentText.current = saved ?? seed;
    if (saved == null && seed && draft.current) setDraftUnavailable(!draft.current.save(slot, seed));
    paintText(currentText.current);
  }
  function acknowledgeDraft(question: string) {
    if (currentText.current.trim() !== question) return;
    const stored = draft.current?.read(draftSlot.current);
    if (stored != null && stored.trim() !== question) {
      // Another tab kept typing in this composer while the model answered.
      currentText.current = stored; paintText(stored); return;
    }
    setText("");
  }
  const [status, setStatus] = useState(
    source === "vscode"
      ? contextId
        ? `Opened from VS Code with editor context ${contextId.slice(0, 8)}…`
        : "Opened from VS Code"
      : source === "kickoff"
        ? "Opened from Kickoff with this year's game brief. Send when you are ready."
        : "",
  );
  const [pendingEditorContextId, setPendingEditorContextId] = useState(contextId);
  const [promptCachingEnabled, setPromptCachingEnabled] = useState(false);
  const [contextOpen, setContextOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [connectOpen, setConnectOpen] = useState(false);
  const [cutoffCode, setCutoffCode] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [canManageTeam, setCanManageTeam] = useState(false);
  const [httpStatus, setHttpStatus] = useState<number | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  // A send that fails because AI is off keeps the thread and the typed question on screen with a
  // "Not sent" note; it used to swap the whole thread for a setup card and the question was gone.
  const [notSent, setNotSent] = useState<string | null>(null);
  const { connection: aiConnection, setConnection: setAiConnection, recheck: recheckAiConnection } = useAiConnection(orgId);
  const [sending, setSending] = useState(false);
  const sendPending = useRef(false);
  const loadRequest = useRef<AbortController | null>(null);

  // Skills: which ones this member may use, the one pinned (chip / page), the one the last
  // question used, and what it found when AI couldn't answer.
  const [availability, setAvailability] = useState<SkillAvailabilityRow[] | null>(null);
  const [role, setRole] = useState<string | null>(null);
  const [pinned, setPinned] = useState<string | null>(aiSkillById(initialSkill)?.id ?? null);
  const [lastSkill, setLastSkill] = useState<TurnSkill | null>(null);
  const [skillNotice, setSkillNotice] = useState<string | null>(null);
  const [preview, setPreview] = useState<SkillPreview | null>(null);
  const [answerPreviews, setAnswerPreviews] = useState<SkillPreview[]>([]);
  const [newScope, setNewScope] = useState<"private" | "team">("private");
  const [background, setBackground] = useState(initialMode === "background");
  const bg = useBackgroundWork(orgId);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const transcriptRef = useRef<HTMLDivElement | null>(null);
  const followLatest = useRef(true);
  useEffect(() => {
    if (!followLatest.current) return;
    const frame = requestAnimationFrame(() => {
      const transcript = transcriptRef.current;
      if (transcript) transcript.scrollTop = transcript.scrollHeight;
    });
    return () => cancelAnimationFrame(frame);
  }, [messages]);

  const fromLabel = pageLabelFor(page.from ?? null);
  const shownSkillId = pinned ?? lastSkill?.id ?? null;
  const viewOnly = role === "viewer";

  async function load(threadId?: string, silent = false, restoring = false) {
    loadRequest.current?.abort();
    const controller = new AbortController();
    loadRequest.current = controller;
    if (!threadId && !silent) { setLoading(true); setLoadError(null); }
    try {
      const params = new URLSearchParams({ orgId });
      if (threadId) params.set("threadId", threadId);
      const response = await fetch(`/api/agent?${params}`, { signal: anySignal([controller.signal, AbortSignal.timeout(15_000)]), cache: "no-store" });
      const data = await response.json();
      if (controller.signal.aborted) return;
      if (!response.ok) {
        if (response.status === 401 || response.status === 403) {
          setThreads([]); setMessages([]); setThread(null); draft.current = null;
          currentText.current = ""; paintText(""); setHttpStatus(response.status);
          setLoadError("Your session or team access changed."); return;
        }
        if (restoring) throw new Error("Draft recovery unavailable");
        if (silent) throw new Error("The change was saved, but chat settings couldn’t refresh. Reopen this chat to load them.");
        if (threadId) { setStatus(data.error || "Couldn’t load that conversation. Select it again to retry."); return; }
        setHttpStatus(response.status); setLoadError(data.error || "Couldn’t load your chats."); return;
      }
      if (!silent) { setHttpStatus(response.status); setLoadError(null); }
      if (draft.current && data.userId && draft.current.userId !== data.userId) { window.location.reload(); return; }
      if (!threadId && !silent && !draft.current) {
        const user = data.userId ?? (await fetchProductSession(orgId))?.userId;
        if (controller.signal.aborted) return;
        if (user && (!data.orgId || data.orgId === orgId)) {
          account.current = user;
          try { draft.current = composerStore(user, orgId, window.localStorage); } catch { setDraftUnavailable(true); }
          const last = draft.current?.last();
          if (!initialPrompt && last && !last.startsWith("new:") && draft.current?.read(last)) {
            await load(last, false, true);
            setLoading(false);
            return;
          }
          const scope = !initialPrompt && last === "new:team" && data.role !== "viewer" ? "team" : "private";
          setNewScope(scope);
          openDraft(`new:${scope}`, initialPrompt);
        }
      }
      if (!threadId || !silent) {
        setThreads(previous => threadId ? [...(data.threads ?? []), ...previous.filter(t => !(data.threads ?? []).some((row: Thread) => row.id === t.id))] : data.threads ?? []);
        if (!threadId || !threads.length) setHasOlder(Boolean(data.hasOlder));
      }
      setMemories(data.memories ?? []);
      setPromptCachingEnabled(Boolean(data.promptCachingEnabled));
      // The connection check is its own request (see loadConnection); an older server still
      // answers it here.
      if ("aiConnection" in data) setAiConnection(data.aiConnection ?? null);
      if (Array.isArray(data.skills)) setAvailability(data.skills);
      if (typeof data.role === "string") setRole(data.role);
      if (data.memorySettings) setMemorySettings(data.memorySettings);
      if (threadId) {
        if ("selected" in data && !data.selected) {
          draft.current?.save(threadId, ""); setThread(null); setMessages([]); setNewScope("private"); openDraft("new:private");
          setStatus("This chat is no longer available.");
        } else {
          if (data.selected) {
            setThread(data.selected);
            if (draftSlot.current !== threadId) openDraft(threadId);
          }
          setMessages(data.messages ?? []);
        }
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      if (silent) throw error;
      if (restoring) {
        draft.current = null; setHttpStatus(null);
        setLoadError(DRAFT_RETRY); return;
      }
      if (threadId) setStatus("Couldn’t load that conversation. Select it again to retry.");
      else { setHttpStatus(null); setLoadError("Couldn’t reach the server. Your chats haven’t been deleted."); }
    } finally {
      if (loadRequest.current === controller) {
        loadRequest.current = null;
        if (!threadId && !silent) setLoading(false);
      }
    }
  }

  useEffect(() => {
    draft.current = null;
    account.current = null;
    draftSlot.current = "new:private"; currentText.current = initialPrompt; paintText(initialPrompt);
    setThread(null); setMessages([]); setThreads([]); setConnectOpen(false);
    setNotSent(null);
    void load();
    return () => { loadRequest.current?.abort(); draft.current = null; historyGeneration.current++; };
  }, [orgId]);

  useEffect(() => {
    let cancelled = false;
    void fetchProductSession(orgId).then((session) => {
      if (cancelled) return;
      const membership = session?.memberships?.find((entry) => entry.orgId === orgId);
      setCanManageTeam(strategyCanSync(membership?.role ?? session?.role));
    });
    return () => {
      cancelled = true;
    };
  }, [orgId]);

  // A pinned skill the member can't use falls back to choosing (and says so once).
  useEffect(() => {
    if (!pinned || !availability?.length) return;
    const row = availability.find((entry) => entry.id === pinned);
    if (row && !row.available) {
      setSkillNotice(row.reason);
      setPinned(null);
    }
  }, [availability, pinned]);

  async function writeChat(method: "POST" | "DELETE", body: object, timeout = 15_000) {
    const r = await fetch("/api/agent", { method, headers: chatWriteHeaders(account.current), body: JSON.stringify(body), signal: AbortSignal.timeout(timeout) });
    if (isChangedChatAccount(r)) { window.location.reload(); throw new Error("Chat account changed"); }
    return r;
  }

  async function newThread(nextScope: "private" | "team", title?: string): Promise<Thread | null> {
    const sourceSlot = draftSlot.current, store = draft.current;
    // Cut at a word, with an ellipsis: "best aut" read like a typo in the history list.
    const label = title?.trim() ? shortTitle(title.trim(), 60) : nextScope === "team" ? "Team strategy channel" : "Private chat";
    const response = await writeChat("POST", { action: "thread", orgId, scope: nextScope, title: label, threadId: store?.creation(sourceSlot) });
    const data = await response.json();
    if (!response.ok) {
      const cutoff = resolveCutoffErrorCode(response.status, data);
      if (cutoff) setCutoffCode(cutoff);
      if (data.code === "setup_required" || data.status === "setup_required") {
        setAiConnection(refusedConnection(data));
        setNotSent("Your question is still here.");
      }
      setStatus(data.error ?? "Could not start a chat.");
      return null;
    }
    setCutoffCode(null);
    const value: Thread = { id: data.threadId, title: label, scope: nextScope, owned: true };
    if (draftSlot.current !== sourceSlot || draft.current !== store) return null;
    // Keep a first send recoverable even if the request for the answer fails.
    const pending = currentText.current;
    if (store?.save(value.id, pending) && store.read(sourceSlot) === pending) store.save(sourceSlot, "");
    openDraft(value.id, pending);
    setThread(value);
    setMessages([]);
    setThreads(items => [value, ...items.filter(item => item.id !== value.id)]);
    return value;
  }

  function startOver() {
    if (sendPending.current) return;
    loadRequest.current?.abort();
    setThread(null);
    setNewScope("private"); openDraft("new:private");
    setMessages([]);
    setPreview(null);
    setAnswerPreviews([]);
    setNotSent(null);
    setStatus("");
    bg.close();
    composerRef.current?.focus();
  }

  async function olderChats() {
    if (loadingOlder || !threads.length) return;
    const generation = historyGeneration.current;
    setLoadingOlder(true);
    try {
      const r = await fetch(`/api/agent?${new URLSearchParams({ orgId, before: threads[threads.length - 1]!.id })}`, { cache: "no-store", signal: AbortSignal.timeout(15000) });
      if (!r.ok) throw new Error();
      const data = await r.json();
      if (historyGeneration.current !== generation || (data.orgId && data.orgId !== orgId)) return;
      setThreads(items => [...items, ...(data.threads as Thread[]).filter(row => !items.some(i => i.id === row.id))]);
      setHasOlder(Boolean(data.hasOlder));
    } catch { setStatus("Couldn’t load older chats. Try again."); } finally { setLoadingOlder(false); }
  }

  async function deleteCurrent() {
    if (!thread?.owned || sending || deleting || sendPending.current) return;
    const id = thread.id;
    if (!await askConfirm({ title: "Delete this chat?", body: thread.scope === "team" ? "The conversation and its linked team memories will be removed for everyone on this team." : "This removes the conversation and its unsent draft.", confirmLabel: "Delete chat", tone: "destructive" })) return;
    setDeleting(true);
    try {
      const r = await writeChat("DELETE", { orgId, threadId: id });
      if (!r.ok) throw new Error();
      historyGeneration.current++;
      draft.current?.save(id, ""); setThreads(items => items.filter(row => row.id !== id));
      if (draftSlot.current === id) startOver();
    } catch { setStatus("Couldn’t confirm deletion. Reopen the history to check."); }
    finally { setDeleting(false); }
  }

  async function sendBackground(goal: string) {
    setStatus("Working on it in the background — you can keep reading.");
    const failure = await bg.start(goal);
    if (failure) {
      if (failure.cutoff) setCutoffCode(failure.cutoff);
      setNotSent(failure.message);
      setStatus("");
      return;
    }
    acknowledgeDraft(goal);
    setStatus("Background work finished.");
  }

  async function send(event: React.FormEvent) {
    event.preventDefault();
    const question = text.trim();
    if (!question || sendPending.current || bg.busy || deleting) return;
    if (orgId && aiConnection?.configured !== true) {
      setStatus(aiConnection?.message ?? "Wait for the AI connection check, or connect AI before sending. Your question stays here.");
      return;
    }
    sendPending.current = true;
    followLatest.current = true;
    setCutoffCode(null);
    setNotSent(null);
    setPreview(null);
    setSkillNotice(null);
    if (background) {
      try { await sendBackground(question); }
      catch { setNotSent("Background work couldn’t reach the server. Try again."); setStatus(""); }
      finally { sendPending.current = false; }
      return;
    }
    setSending(true);
    try {
      const active = thread ?? (await newThread(viewOnly ? "private" : newScope, question));
      if (!active) return;
      setStatus("Looking at your team's records…");
      const response = await writeChat("POST", {
          action: "message",
          clientTurnId: draft.current?.turn(active.id, text) ?? crypto.randomUUID(),
          orgId,
          threadId: active.id,
          scope: active.scope,
          message: text,
          skill: pinned,
          page,
          ...(pendingEditorContextId ? { editorContextId: pendingEditorContextId } : {}),
      }, 70_000);
      const data = await response.json();
      if (data.skill?.id) {
        setLastSkill({ id: data.skill.id, name: data.skill.name, source: data.skill.source });
      }
      if (data.skillNotice) setSkillNotice(data.skillNotice);
      if (!response.ok) {
        const cutoff = resolveCutoffErrorCode(response.status, data);
        if (cutoff) setCutoffCode(cutoff);
        if (data.skillPreview) setPreview(data.skillPreview as SkillPreview);
        if (data.code === "setup_required" || data.status === "setup_required") {
          // Keep the notice (and the disabled Send) for the rest of the session.
          setAiConnection(refusedConnection(data));
          setNotSent("Your question is still here.");
          setStatus("");
          return;
        }
        setStatus(data.error ?? "Ask AI couldn't answer that just now.");
        return;
      }
      setAnswerPreviews(Array.isArray(data.skillOutputs) ? (data.skillOutputs as SkillPreview[]) : []);
      setStatus("");
      if (pendingEditorContextId) setPendingEditorContextId("");
      acknowledgeDraft(question);
      if (Array.isArray(data.messages)) setMessages(data.messages);
      else await load(active.id);
    } catch {
      setStatus("Your message couldn’t reach the server. It’s still in the composer; try again.");
    } finally {
      sendPending.current = false;
      setSending(false);
    }
  }

  async function saveDraft(message: Message, previousQuestion: string) {
    const skillId = skillRefs(message.sourceRefs)[0]?.toolName?.slice("skill.".length) ?? shownSkillId;
    const skill = aiSkillById(skillId);
    if (!skill?.saveDraft) return;
    const kind: AiSkillDraftKind = skill.id === "sponsorships" ? sponsorDraftKind(previousQuestion) : skill.saveDraft;
    const target = page.about?.trim() || null;
    const response = await fetch("/api/writer", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        action: "save-draft",
        orgId,
        kind,
        title: `${DRAFT_KIND_LABEL[kind]}${target ? ` — ${target}` : ""}`,
        targetName: target ?? undefined,
        body: message.content,
        source: "ai",
      }),
    });
    const data = (await response.json().catch(() => ({}))) as { error?: string };
    setStatus(response.ok ? "Saved to team drafts. Open Writer to edit or send it." : (data.error ?? "That draft couldn't be saved."));
  }

  async function promote(messageId: string) {
    const response = await fetch("/api/agent/memory", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "promote", orgId, messageId }),
    });
    const data = await response.json();
    setStatus(response.ok ? "Promoted message into team memory." : data.error);
    if (response.ok) await load(thread?.id);
  }

  function pickStarter(skillId: string | null, starter: string) {
    if (skillId) setPinned(skillId);
    setText(starter);
    requestAnimationFrame(() => composerRef.current?.focus());
  }

  const draftsHref = hubHref("/ai", "writer", orgId);
  const shell = classifyAiChatShell({
    loading,
    status: httpStatus,
    error: loadError,
    providerSetup: false,
    threadCount: threads.length,
    hasActiveThread: Boolean(thread),
  });
  const shellCopy = aiChatShellCopy(shell);
  /** Newest reply that actually reported a model — the thread's current endpoint. */
  const lastAssistant = [...messages]
    .reverse()
    .find((item) => item.role === "assistant" && Boolean(item.model));
  const blocked = shell === "auth_required" || shell === "error" || shell === "setup" || shell === "loading";
  const showStatusShell =
    shell === "setup" || shell === "loading" || shell === "auth_required" || shell === "error";
  const connectionHref = aiConnectionHref(orgId);
  /** Send waits for the check, and stays off while it says AI can't answer. */
  const connectionBlocksSend = Boolean(orgId && aiConnection?.configured !== true);
  const hasSide = threads.length > 0 || bg.runs.length > 0;
  const conversationEmpty = !thread && !bg.selected;
  const localStarter = useLocalStarter(!blocked && conversationEmpty && !text && !background && !pinned);
  const lastUserQuestion = useMemo(
    () => [...messages].reverse().find((item) => item.role === "user")?.content ?? "",
    [messages],
  );

  const historyContent = (
          <div className="ch-sidebar">
            {threads.length ? (
              <>
                <ul className="ch-thread-list">
                  {threads.map((item) => (
                    <li key={item.id}>
                      <button
                        className={thread?.id === item.id ? "active" : ""}
                        aria-current={thread?.id === item.id ? "page" : undefined}
                        disabled={sending || bg.busy}
                        type="button"
                        onClick={() => {
                          setThread(item);
                          openDraft(item.id);
                          followLatest.current = true;
                          setMessages([]);
                          setStatus("");
                          setNotSent(null);
                          setPreview(null);
                          setAnswerPreviews([]);
                          bg.close();
                          setHistoryOpen(false);
                          void load(item.id);
                        }}
                      >
                        {/* Private is the default; only the exception gets a tag. */}
                        {item.scope === "team" ? <span>Shared</span> : null}
                        {item.title}
                      </button>
                    </li>
                  ))}
                </ul>
                {hasOlder && <Button variant="ghost" disabled={loadingOlder || sending} onClick={() => void olderChats()}>{loadingOlder ? "Loading…" : "Older chats"}</Button>}
              </>
            ) : null}
            {bg.runs.length ? (
              <>
                <h2>Background work</h2>
                <ul className="ch-thread-list">
                  {bg.runs.map((run) => (
                    <li key={run.id}>
                      <button
                        className={bg.selected?.run.id === run.id ? "active" : ""}
                        aria-current={bg.selected?.run.id === run.id ? "page" : undefined}
                        disabled={sending || bg.busy}
                        type="button"
                        onClick={() => {
                          loadRequest.current?.abort();
                          setThread(null);
                          openDraft("new:private"); setNewScope("private");
                          setMessages([]);
                          setHistoryOpen(false);
                          void bg.open(run.id);
                        }}
                      >
                        <span>{backgroundRunLabel(run)}</span>
                        {run.goal.slice(0, 70)}
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
            {!hasSide ? <p className="app-muted">Your conversations will appear here.</p> : null}
          </div>
  );

  return (
    <PageMain className="module-page ch-page ask-page">
      <header className="app-page-header ask-head">
        <div>
          <h1>Ask AI</h1>
        </div>
        <div className="ch-header-actions">
          <AiSponsorBranding />
          {thread || bg.selected ? (
            <Button className="ch-new-chat-mobile" variant="ghost" type="button" disabled={sending || bg.busy} onClick={startOver}>
              New chat
            </Button>
          ) : null}
          {!blocked && hasSide ? <Button variant="ghost" type="button" className="ch-history-mobile" aria-haspopup="dialog" aria-expanded={historyOpen} onClick={() => setHistoryOpen(true)}>
            <Icon name="chat" /> Recent chats
          </Button> : null}
        </div>
      </header>

      {/* The team's free AI credit, if Vantage gave one (renders nothing otherwise). The one credit display. */}
      <AiCreditLine orgId={orgId} />
      <MeteredAiCutoffBanner orgId={orgId} errorCode={cutoffCode} compact />
      <SponsoredPromoBanner orgId={orgId} />

      {showStatusShell ? (
        <EmptyState
          soft
          className="product-hub-setup"
          badge={shellCopy.badge}
          badgeTone="setup"
          title={shellCopy.title}
          description={shell === "error" && loadError === DRAFT_RETRY ? DRAFT_RETRY : shellCopy.description}
          aria-busy={shell === "loading"}
        >
          <ChatStatusPrimary shell={shell} onRetry={() => void load()} connectionHref={connectionHref} />
        </EmptyState>
      ) : null}

      {!blocked ? (
      <div className="ch-layout" data-empty={conversationEmpty}>
        <aside className="ask-history-rail" aria-label="Chat history">
          <Button variant="secondary" type="button" disabled={sending || bg.busy} onClick={startOver}>New chat</Button>
          <h2>Recent chats</h2>
          {historyContent}
        </aside>
        <Modal open={historyOpen} onClose={() => setHistoryOpen(false)} title="Recent chats" className="ch-history-dialog">
          {historyContent}
        </Modal>

        <section className="ch-main" aria-label="Conversation">
          {conversationEmpty ? (
            <div className="ch-empty ask-empty">
              <span className="ask-welcome-mark" aria-hidden="true"><Icon name="sparkles" /></span>
              <h2>What can we work on?</h2>
              <p>Ask about your team. Start with a question, or choose a skill.</p>
              {!viewOnly ? (
                <details className="ch-privacy">
                  <summary data-disclosure>{newScope === "team" ? "This chat will be shared with your team" : "Only you will see this chat"}</summary>
                  <div className="ch-scope">
                    {AI_CHAT_SCOPE_CARDS.map((card) => (
                      <label key={card.id} className="ask-scope-option">
                        <input
                          type="radio"
                          name="ask-scope"
                          disabled={sending || bg.busy}
                          checked={newScope === card.id}
                          onChange={() => { if (!sendPending.current) { setNewScope(card.id); openDraft(`new:${card.id}`); } }}
                        />
                        <span>
                          <strong>{card.title}</strong>
                          <small>{card.body}</small>
                        </span>
                      </label>
                    ))}
                  </div>
                </details>
              ) : (
                <p className="ask-viewonly-note">You&apos;re View only on this team, so your chats stay private and Ask AI won&apos;t change anything.</p>
              )}
            </div>
          ) : null}

          {thread ? (
            <>
              <header className="ch-thread-head">
                <div>
                  <span className="eyebrow">
                    {thread.scope === "team" ? "Shared with your team" : "Private chat"}
                  </span>
                  {/* The chat's name is a heading within the page, not the page's name. */}
                  <h2>{thread.title}</h2>
                </div>
                {thread.scope === "team" ? (
                  <strong className="ch-shared-banner">Every message in this chat is shared</strong>
                ) : null}
              </header>

              <div ref={transcriptRef} className="ch-messages" role="log" aria-live="polite" aria-label="Messages" onScroll={event => {
                const node = event.currentTarget;
                followLatest.current = node.scrollHeight - node.scrollTop - node.clientHeight < 60;
              }}>
                {messages.map((item, index) => {
                  const tools = toolRefs(item.sourceRefs);
                  const skillsUsed = skillRefs(item.sourceRefs);
                  const memoriesUsed = memoryRefs(item.sourceRefs);
                  const bridgeUsed = bridgeRefs(item.sourceRefs);
                  const usedSkill = aiSkillById(skillsUsed[0]?.toolName?.slice("skill.".length) ?? null);
                  const question = [...messages.slice(0, index)].reverse().find((m) => m.role === "user")?.content ?? lastUserQuestion;
                  const sourceCount = tools.length + memoriesUsed.length + bridgeUsed.length;
                  return (
                    <article className={`ch-msg ${item.role}`} key={item.id}>
                      <span>
                        {item.role === "assistant" ? "Ask AI" : "You"}
                        {usedSkill && item.role === "assistant" ? ` · ${usedSkill.name}` : ""}
                        {item.explicitlyShared ? " · shared" : ""}
                      </span>
                      <p className="ch-msg-body">{item.content}</p>
                      {item.role === "assistant" && (sourceCount > 0 || skillsUsed.length > 0) ? (
                        <details className="ask-sources">
                          <summary data-disclosure>What I looked at</summary>
                          <ul className="ch-provenance" aria-label="Provenance citations">
                            {skillsUsed.map((ref) => (
                              <li key={`cite-skill-${item.id}-${ref.id}`}>
                                {aiSkillById(ref.toolName!.slice("skill.".length))?.name ?? ref.toolName}
                                {ref.summary ? ` — ${ref.summary}` : ""}
                              </li>
                            ))}
                            {bridgeUsed.map((ref) => (
                              <li key={`cite-bridge-${item.id}-${ref.id}`}>
                                {ref.summary ??
                                  (ref.type === "github_file"
                                    ? `used GitHub path ${ref.id.replace(/^github:(?:tree:)?/, "")}`
                                    : `used VS Code selection ${ref.id.replace(/^vscode:[^:]+:/, "")}`)}
                              </li>
                            ))}
                            {tools.map((ref) => (
                              <li key={`cite-tool-${item.id}-${ref.id}`}>
                                {ref.toolName ?? ref.id}
                                {ref.summary ? ` — ${ref.summary}` : ""}
                                {ref.status === "empty" ? " (no rows)" : ""}
                              </li>
                            ))}
                            {memoriesUsed.map((ref) => (
                              <li key={`cite-mem-${item.id}-${ref.id}`}>
                                {ref.type.replace("_", " ")} · {ref.id.slice(0, 8)}
                              </li>
                            ))}
                          </ul>
                        </details>
                      ) : null}
                      {item.model ? (
                        <>
                          {/* Per-turn label only. The quality notice is rendered once
                              below the transcript — repeating it on every message
                              would nag rather than inform. */}
                          <ModelProvenance
                            meta={{ provider: item.provider, modelId: item.model }}
                            notice={null}
                          />
                          {item.tokenCount != null ? (
                            <small>~{item.tokenCount} ctx tokens</small>
                          ) : null}
                        </>
                      ) : null}
                      {item.role === "assistant" && usedSkill && canSaveSkillDraft(usedSkill, role) ? (
                        <Button variant="ghost" type="button" className="ch-promote" onClick={() => void saveDraft(item, question)}>
                          Save to team drafts
                        </Button>
                      ) : null}
                      {item.role === "user" && thread.scope === "private" && !viewOnly ? (
                        <Button variant="ghost" type="button" className="ch-promote" onClick={() => void promote(item.id)}>
                          Promote to team memory
                        </Button>
                      ) : null}
                    </article>
                  );
                })}
              </div>

              {/* One quality notice for the thread, driven by the newest reply. */}
              {lastAssistant ? (
                <ModelProvenance
                  meta={{ provider: lastAssistant.provider, modelId: lastAssistant.model }}
                />
              ) : null}

              {answerPreviews.length ? (
                <div className="ask-preview-row">
                  {answerPreviews.map((row) => (
                    <SkillPreviewCard key={row.skill} preview={row} />
                  ))}
                </div>
              ) : null}

              <AiActionProposals orgId={orgId} refreshKey={messages.length} />
            </>
          ) : null}

          {bg.selected ? <BackgroundRunCard run={bg.selected.run} steps={bg.selected.steps} onClose={bg.close} /> : null}

          {preview ? (
            <SkillPreviewCard
              preview={preview}
              lead={`${aiSkillById(preview.skill)?.name ?? "Team"} records`}
            />
          ) : null}

          <form className="ch-composer ask-composer" onSubmit={send}>
            <ConnectionNote
              orgId={orgId}
              connection={aiConnection}
              connectionHref={connectionHref}
              onConnect={() => setConnectOpen(true)}
              onRetry={() => void recheckAiConnection()}
            />
            {pinned && conversationEmpty ? <SkillStarters skillId={pinned} onPick={(starter) => pickStarter(null, starter)} /> : null}
            {thread?.scope === "team" ? (
              <div className="ch-composer-note">Shared with your team · teammates see this message</div>
            ) : null}
            <textarea
              ref={composerRef}
              aria-label="Message"
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                // Enter sends, as in every chat app; Shift+Enter adds a new line.
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  e.currentTarget.form?.requestSubmit();
                }
              }}
              placeholder={
                background
                  ? "Give it a goal, e.g. Summarize the bumper rules from the official manual"
                  : aiSkillById(shownSkillId)?.starters[0]
                    ? `Ask anything — e.g. ${aiSkillById(shownSkillId)!.starters[0]}`
                    : localStarter ? `For example: ${localStarter}` : "Ask anything about your team, a match, sponsors, the robot…"
              }
            />
            <div className="ch-composer-foot">
              <SkillChip
                skillId={shownSkillId}
                chosenBy={pinned ? "pinned" : lastSkill ? "auto" : null}
                fromLabel={pinned && pinned === aiSkillById(initialSkill)?.id ? fromLabel : null}
                availability={availability}
                onChange={(next) => {
                  setPinned(next);
                  if (!next) setLastSkill(null);
                  setSkillNotice(null);
                }}
              />
              <Button
                variant="primary"
                type="submit"
                disabled={deleting || sending || bg.busy || !text.trim() || connectionBlocksSend}
                aria-describedby={connectionBlocksSend ? CONNECTION_NOTE_ID : undefined}
              >
                {sending || bg.busy ? "Working…" : "Send"}
              </Button>
            </div>
            {text.length > 0 && <small className="ch-draft-state">{draftUnavailable ? "Device storage unavailable · keep this page open" : draft.current ? "Unsent · saved on this device" : "Unsent"}</small>}
            {skillNotice ? <small className="ask-skill-notice">{skillNotice}</small> : null}
            <details className="ask-options">
              <summary data-disclosure>Chat options{background ? " · Background work on" : ""}</summary>
              <label className="ask-bg-toggle">
                <input type="checkbox" checked={background} onChange={(e) => setBackground(e.target.checked)} />
                <span>Work on this in the background</span>
              </label>
              <Button variant="ghost" type="button" className="ch-context-toggle" aria-haspopup="dialog" aria-expanded={contextOpen} onClick={() => setContextOpen(true)}>
                <Icon name="gear" /> Chat settings
              </Button>
              {thread?.owned && (thread.scope === "private" || !viewOnly) && <Button variant="ghost" tone="danger" type="button" disabled={deleting || sending || bg.busy} onClick={() => void deleteCurrent()}>Delete this chat</Button>}
            </details>
            {notSent ? (
              <p className="ch-status ch-not-sent" role="alert">
                <strong>Not sent.</strong> {notSent}
                {aiConnection?.configured === false ? null : <> <button type="button" className="chat-connect-inline" onClick={() => setConnectOpen(true)}>Connect AI here</button></>}
              </p>
            ) : status ? (
              <p className="ch-status" role="status">
                {status}
                {status.startsWith("Saved to team drafts") ? (
                  <>
                    {" "}
                    <a href={draftsHref}>Open drafts</a>
                  </>
                ) : null}
              </p>
            ) : null}
          </form>
          {conversationEmpty && !pinned ? <div className="ask-suggestions">
            <StarterGroups compact availability={availability} onPick={pickStarter} />
            <details className="ask-more-prompts">
              <summary data-disclosure>Explore more ideas</summary>
              <StarterGroups omitFeatured availability={availability} onPick={pickStarter} />
            </details>
          </div> : null}
        </section>

        {/* A saved key isn't proof Send will work (a personal key needs a team connection on a
            free team), so ask the same check again instead of assuming "connected". */}
        <ChatConnectDialog key={orgId} open={connectOpen} orgId={orgId} onClose={() => setConnectOpen(false)} onConnected={() => { setNotSent(null); setStatus("Your key is saved."); void recheckAiConnection(); void load(undefined, true).catch(() => setStatus("Your key is saved. Reopen this chat to refresh its settings.")); }} />
        {shell === "ready" || shell === "empty" ? (
        <ChatSettingsDialog
          open={contextOpen}
          onClose={() => setContextOpen(false)}
          orgId={orgId}
          memories={memories}
          memorySettings={memorySettings}
          promptCachingEnabled={promptCachingEnabled}
          canManageTeam={canManageTeam}
          reload={() => load(thread?.id, true)}
        />
        ) : null}
      </div>
      ) : null}
    </PageMain>
  );
}

/** At most `max` characters, ending on a whole word with "…" when it had to cut. */
export function shortTitle(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
}
