# D07 — Orchestrators are told, not left to poll

Status: accepted (2026-11-08).

## Context

"Claude keep saying workers are running when one ended 35 mins ago"; "gemini argon was out of quota for 82 minutes and claude didn't pick it up until I asked". Claude Code does not monitor delegated processes; monitors expired silently; `pgrep` matched the orchestrator's own shell.

## Decision

- Server-derived `ExecutionNotice` rows on durable transitions: `child.connected`, `child.unconfirmed`, `child.exited`, `child.lost`, `child.report`, `child.question`, `route.suspended`, `route.restored`, `scope.violation`. Recipient: parent execution; route notices go to every open execution that had a child in the last 24 h.
- MCP appends unseen notices (≤ 5 lines + count) to tool results and marks them seen.
- Claude Code hooks inject them as `additionalContext` on `PostToolUse` (sync entry, only when the session has open children), `UserPromptSubmit` and `Stop` (continues the turn once per new batch; never loops).
- `eight76 wait` / `delegation_wait` block until the next terminal child event; run in the background, the harness wakes the orchestrator on exit.

## Why

Notices arrive at the orchestrator's next action without it remembering to check, which is the failure mode in both incidents.
