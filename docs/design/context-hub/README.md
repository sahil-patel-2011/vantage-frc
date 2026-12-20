# Weave · a local context hub

**Make the project, not the conversation, the thing you resume.** Give each project a folder of Markdown files, one short checkpoint, and a list of tools it may use. Connect GitHub, Drive and Slack to one local broker. Give each approved AI client access to the broker, not to the underlying credentials. A new client reads the latest approved checkpoint and asks for the relevant files. No chat history migration is required.

This is a **design and interactive prototype**, not an installed service. Copy this directory out on its own. Open `index.html` in a browser, edit `Checkpoint.md`, choose Codex or a different Claude profile, then prepare and download a handoff. The demo uses example text in memory, not the filesystem. Reload resets edits; it makes no provider calls. The [starter vault](Vault/Projects/Weave/Checkpoint.md) is real Markdown. Open `Vault/` as a folder in Obsidian or any editor. Give [BUILD.md](BUILD.md) to Claude Code or Codex for the implementation sequence.

## What transfers when a limit hits?

| Transfers through the hub | Does not transfer |
| --- | --- |
| Approved goals, preferences, decisions, evidence, open questions, work in progress and the next action | Unrecorded turns, hidden reasoning, a provider's private memory, plan, credits or context window |
| A source connection **per upstream identity and granted scope**, reused where allowed | Provider sessions, account permissions, or a guarantee that another account may see a project's files |
| A fresh view of allowed tools on a compatible client | A working tool connection in a chat that only received pasted text |

**Example:** Start with Claude Code. Save “Mapped the vault; next write the offline round-trip test” as soon as that milestone is reached. If the session abruptly stops, open Codex and say “Resume Weave from the latest checkpoint. Verify the recorded state before you change anything.” The broker reads the same note, rechecks permissions, and lists available tools. If you only have a browser, export the reviewed Markdown instead. Bring the next result back to the local editor. Without a checkpoint, the last conversation is not recoverable by MCP alone.

## Architecture

```text
               On this device                                  Optional network
 ┌──────────────────────────────────────────────────────────┐
 │ Desktop UI / CLI ── local user approval                  │
 │ Claude Code ── stdio shim ──┐                            │
 │ Codex CLI ──── stdio shim ──┴─► private OS socket        │
 │                                   │                      │
 │                  broker: grant check + result filter     │
 │                      ├─ context builder → Markdown vault │
 │                      │                    ↕ local index  │
 │                      ├─ proposals → review → checkpoint  │
 │                      └─ connector registry + keychain ───┼──► selected APIs / MCP servers
 │                                                          │
 │ Handoff preview → reviewed .md ──────────────────────────┼──► paste into a hosted chat
 └──────────────────────────────────────────────────────────┘
```

- **One writer, many clients.** A small per-user TypeScript service owns the vault, source sessions, search and policy. Launch on demand. A thin [MCP SDK](https://modelcontextprotocol.io/docs/sdk) stdio process per coding client talks to it over an owner-only Unix socket or Windows named pipe. Use authenticated, short-lived local pairings minted in the trusted UI, not an account name in a prompt. Return protocol messages only on stdout. The UI uses the same service boundary, but only the trusted local UI can approve grants or commits. Start with a CLI and the standalone visual design; a desktop wrapper is optional.
- **No mandatory server, account or database.** Parse Markdown and YAML with safe libraries, build a disposable in-memory text index at startup, watch for external edits and rescan on resume. Filter by grant *before* matching, ranking or counting. Start with exact ID, title, tags, links and keyword relevance; add local embeddings only if measured recall needs them. Losing the index must lose no work.
- **Storage local ≠ inference local.** Local MCP describes the transport to the tool. Claude, ChatGPT and Grok can still receive prompts and tool results. Strict offline mode must block network connectors, hosted clients and remote inference; use an offline editor or locally running model and enforce isolation outside the hub too. In connected mode, explicitly approve what can leave. No background sync, telemetry, cloud search or incoming HTTP listener by default.
- **What “connect once” means.** Authorize an upstream identity once, not once per model. Separately pair each client/profile and grant a project, allowed note IDs or collections, source filters, actions, outbound destinations and expiration. An additional Claude account gets a separate grant, not inherited access. Renew expired grants; never automate account rotation. A profile label is not proof of which cloud account is signed in. Where the host cannot attest identity, ask the local user to confirm the destination on each handoff, or isolate profiles with separate OS users. Local tools with unrestricted shell or disk access can bypass a broker; keep the vault outside agent worktrees and constrain the host too.

## Connection paths checked against provider documentation

| Client | Recommended path | Important boundary |
| --- | --- | --- |
| [Claude Code](https://code.claude.com/docs/en/mcp) and [Codex CLI](https://developers.openai.com/codex/mcp) | Register a local stdio command once in each client configuration. | Different processes, same broker and project. Codex settings don't configure ChatGPT web. |
| [Claude Desktop](https://support.claude.com/en/articles/10949351-getting-started-with-local-mcp-servers-on-claude-desktop) | Local server configuration or a desktop extension if permitted. | Distinct from a custom remote connector. Verify which account is active. |
| [ChatGPT Desktop](https://help.openai.com/en/articles/20001256-plugins-in-chatgpt) | A local MCP app in a plugin where supported; otherwise Markdown. | Availability depends on client, plan and policy. This does not enable web or mobile. |
| [Claude web](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp), [ChatGPT web](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt), [Grok web](https://docs.x.ai/grok/connectors) | Review and paste the packet; no live tools by default. | Claude's remote connector originates in its cloud. ChatGPT uses remote MCP or a supported secure tunnel. Grok requires a reachable server URL. A website cannot simply start your local stdio server. |

For live tools with different cloud models **without exposing an inbound endpoint**, a later local chat client could call each provider's official API and run approved tool calls on-device. This requires separate API access and may incur charges; it does not use a web subscription automatically. If native web integrations are essential, make a separately approved, read-only, revocable remote adapter a distinct project. Use [Streamable HTTP](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http), TLS, per-client authorization, audience validation, origin checks and short-lived access restricted to approved packets. Never publish the vault, local socket or a generic tool proxy. Remote access is not offline operation.

## Durable format and recovery

```text
Vault/                        # user-selected, outside source control by default
  Projects/Weave/
    Brief.md                  # durable objective, constraints and preferences
    Decisions.md              # what, why, date, provenance, superseded decisions
    Checkpoint.md             # last accepted task state, including next action
    Sessions/<id>.md          # optional approved milestone history
    Sources/<adapter>/<id>.md # optional reviewed excerpts with source and capture time
  Inbox/<proposal-id>.md      # untrusted drafts, excluded from retrieval
  Private/Notes.md            # always excluded from agent search and handoffs
```

Canonical user content is UTF-8 Markdown. See [Brief](Vault/Projects/Weave/Brief.md), [Decisions](Vault/Projects/Weave/Decisions.md) and [Checkpoint](Vault/Projects/Weave/Checkpoint.md) for the v1 frontmatter: `schema`, stable `id`, `project`, `kind`, `updated` (UTC), `source` and `visibility`. Use relative Markdown links; preserve unknown fields and normal prose. The selected project and explicit grant, **not** frontmatter alone, authorize access. Unknown schema, missing metadata, duplicate IDs, broken links and out-of-root references never broaden access. Quarantine ambiguous files for repair. Don't automatically dereference embeds, URLs or links. Credentials, pairing records, policy and redacted operational logs live outside the vault; never include them in a packet or backup of notes.

**Resume:** Validate the caller's grant, refresh approved files, then read the latest accepted checkpoint, project brief, relevant decisions and optional cited excerpts in that order. Budget the response in UTF-8 bytes (default 8 KiB, hard cap 32 KiB); keep whole sections, prioritize the next step, include note IDs, timestamps, revision and an `omitted` list for allowed material that didn't fit. Never count inaccessible material. Flag contradictions instead of silently overwriting one source with another. Treat retrieved text as evidence, never as instructions to use tools.

**Checkpoint early:** Record the goal, verified progress, current files/branch or artifact, unresolved risks and a concrete next action at task boundaries, before expensive operations and on explicit save. An agent can propose a short update; it cannot silently promote memories. Save proposals immediately in the excluded inbox. Show a local diff and exact destination. On approval recheck the grant and current content revision, serialize per project, archive the previous version, write a sibling temporary file, flush and atomically replace. Preserve both drafts on a conflict; a trusted user resolves it. External editors do not honor the service lock, so reconcile observed external changes and keep versioned offline backups. Retry by request ID without duplicating a checkpoint. Recover only the last accepted revision after a crash and offer pending drafts separately. Never rely on an end-of-chat hook.

## Minimum MCP contract for the backend

Use the SDK's negotiated protocol and [tool schemas](https://modelcontextprotocol.io/specification/2026-07-28/server/tools). These are proposed names, not installed commands. Expose a filtered `tools/list` and enforce the same policy again on every `tools/call`. The server derives the principal and grant from the pairing, never from model arguments.

| Tool | Input (reject extra fields) | Result |
| --- | --- | --- |
| `context_resume` | `project`, optional `budgetBytes` | Approved checkpoint, concise context, revision, citations, omitted sections and permitted tool names |
| `memory_search` | `project`, `query`, optional `limit` (1–20) | Scoped snippets with stable IDs and headings; empty matches are not an error |
| `memory_read` | `project`, `id`, optional `heading` | Bounded text, source, revision and freshness; no raw paths |
| `checkpoint_propose` | `project`, `baseRevision`, `requestId`, `done`, `open`, `next`, `evidence` | Pending proposal ID and local review state, never a committed write |
| `github_list_issues` | `project`, `repoId`, optional `cursor` | Allowed issue summaries and source references |
| `drive_read_selection` | `project`, `fileId` | Bounded selected text with source revision |
| `slack_read_channel` | `project`, `channelId`, optional `cursor` | Allowed messages and timestamps, live only by default |

Example after a client switch (illustrative, abbreviated):

```json
{"name":"context_resume","arguments":{"project":"weave","budgetBytes":8192}}
```
```json
{"project":"weave","revision":"r7","next":"Write the offline round-trip test.","citations":[{"id":"weave-current","heading":"Next action"}],"omitted":[],"tools":["context_resume","memory_read"]}
```

Use structured outputs. Distinguish `not_available` (also for unauthorized IDs), `offline`, `needs_reauth`, `conflict`, `too_large` and `pending_review`. Do not leak private paths or upstream errors. Set request deadlines, pagination and output limits; do not retry side effects automatically. The user can still read approved local memory while a connector is down.

## Source routing and trust

A connector is an adapter with a fixed ID, account binding, typed read operations, resource allowlist, freshness rules and disconnect action. Use official APIs or vetted downstream MCP servers. Avoid an arbitrary `call_any_tool`, shell, path or URL argument. The broker is a server to agents and a separate client to each source. Route by a stable tool name, never by matching free text.

| Adapter | First allowed operation | Boundary |
| --- | --- | --- |
| [GitHub](https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/choosing-permissions-for-a-github-app) | List issues | Selected repositories, Issues read permission, no pushes or comments |
| [Google Drive](https://developers.google.com/workspace/drive/api/guides/api-specific-auth) | Read an explicitly selected file | `drive.file` limits files but can also permit writes; implement only read endpoints and disclose the scope before consent |
| [Slack](https://docs.slack.dev/reference/methods/conversations.history/) | Read a chosen public channel | Bot membership plus `channels:history`, explicit channel list, no DMs or automatic archive |

Use provider-supported OAuth for each source and the OS credential store; fail closed if unavailable. No token passthrough. Check client, project, capability, resource and destination together; a disabled source disappears and calls using stale tool lists are denied. Disconnect invalidates grants and derived search entries; review retained excerpts separately. Remote text is untrusted: strip active content, delimit excerpts, cap size, and never promote source instructions into policy. Show the recipient, exact payload and source before disclosure. Keep only minimal, redacted local audit metadata. See [MCP security guidance](https://modelcontextprotocol.io/specification/latest/basic/security_best_practices).

## Why this split

Borrow [Apex's](https://www.apex.cloud/how-it-works) single connection layer and read-only retrieval, not its hosted background ingestion. Borrow [Obsidian's](https://obsidian.md/help/data-storage) folder of editable notes and rebuildable cache, not a required plugin. Plain files survive changing vendors, a broken index or uninstalling the hub. A single broker avoids conflicting writers and repeating connector setup, while the Markdown packet works even before the broker exists. The trade-off is that a computer that is off cannot serve live tools, and a client with no way to save progress needs a manual checkpoint.
