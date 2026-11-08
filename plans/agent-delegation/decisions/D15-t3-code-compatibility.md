# D15 — Compatible with T3 Code; one runtime owner per execution

Status: accepted (2026-11-08).

## Context (verified 2026-11-08 from github.com/pingdotgg/t3code docs)

- T3's server owns provider processes, terminals, Git and files. Orchestration (`apps/server/src/orchestration-v2/`) commits intent first, then an effect worker launches providers.
- Its MCP server (`t3-code`) exposes `orchestrator_capabilities`, `delegate_task` (`task`, `target{providerInstanceId,driverKind,model}`, `title`, `role`, `mode async|wait`, `timeoutMs`, `clientRequestId`, …; returns `taskId`, `childThreadId`, `childRunId`, `childNodeId`, `status`, `workState`, `latestTerminal*`, `hasPendingQuestion`, `waitTimedOut`, …), `task_status`, `task_cancel`, `create_threads`, `t3_thread_launch|list|read|update|send|wait|interrupt`, `t3_pending_request`.
- T3 passes its own MCP to child sessions (Codex `thread/start` config, Claude Agent SDK `mcpServers`, Cursor `mcpServers`, Pi env `T3_MCP_URL`/`T3_MCP_BEARER_TOKEN`, ACP `session/new`). Outside agents connect over OAuth with a pairing code.
- Existing repo notes: `docs/architecture/harness-capture-contracts.md` § "T3 Code".

## Decision

1. 876's `delegate` uses T3's field names and result shape where they overlap.
2. Inside T3, orchestrators delegate with T3's `delegate_task`; children attach to 876 via `brief_context` when the 876 MCP is loaded; the task text carries `876 brief: <id>`.
3. Phase 10 first verifies from T3 source whether providers load user MCP/hook config, then (if feasible) adds a daemon runtime adapter `t3` that launches via `t3_thread_launch`, binds the execution (`authority: external`, `provider: t3`, `threadRef`, `runRef`), mirrors state via `t3_thread_wait`/`t3_thread_read` and cancels via `t3_thread_interrupt`.
4. 876 never launches a duplicate for an execution whose binding authority is `external`.
