# Phase 10 — T3 Code compatibility: verify, then a daemon runtime adapter

Report: `plans/agent-delegation/reports/10-t3-code-runtime-report.md`
Decisions: D02, D15. Depends on Phase 08 (stable delegate/daemon surface). Size: M. May run in parallel with Phase 09 (keep to the files listed).

## Objective

876 works alongside T3 Code: agents inside T3 can attach to 876 Briefs, and 876 can (optionally) run and observe a delegation as a T3 thread without ever launching a duplicate. First establish facts from T3's source; then build only what the facts support.

## Known facts (verified 2026-11-08 from github.com/pingdotgg/t3code docs; re-verify against source)

- Server owns provider processes; orchestration lives in `apps/server/src/orchestration-v2/` (`Orchestrator.ts`, `EventSink.ts`, `EffectWorker.ts`); provider adapters normalize events; checkpoints use hidden git refs.
- MCP server key `t3-code` (HTTP). Tools: `orchestrator_capabilities`, `delegate_task`, `task_status`, `task_cancel`, `create_threads`, `t3_thread_launch` (`message`, `workspaceStrategy: worktree|existing_worktree|root`, `scratch`), `t3_thread_list`, `t3_thread_read` (`messages|activity` views), `t3_thread_update`, `t3_thread_send` (`auto|queue|steer|restart`, `clientRequestId`), `t3_thread_wait` (optional `runId`; terminal or `rolled_back`), `t3_thread_interrupt`, `t3_pending_request` (`list|read|respond`), scheduled-task tools.
- Outside agents connect over OAuth; approval needs a pairing code (`t3 auth pairing create` or Settings → Sharing & access); access modes Read only … Full access.
- T3 passes its own MCP to child sessions: Codex `thread/start` config, Claude Agent SDK `mcpServers` with `allowedTools: "mcp__t3-code__*"`, Cursor `mcpServers`, Pi env `T3_MCP_URL`/`T3_MCP_BEARER_TOKEN`, ACP `session/new` `mcpServers`.
- Repo notes: `docs/architecture/harness-capture-contracts.md` § "T3 Code"; `ExecutionRuntimeBinding` already has `provider`, `authority`, `threadRef`, `runRef`, `nodeRef`, `taskRef`.
- T3 is installed on this host: `/root/.local/bin/t3`.

## Part 1 — Verification spike (required)

Answer with evidence (file paths + line numbers in T3's repository at a named commit, or command output):

1. Do Claude sessions started by T3 load the user's Claude settings (hooks) and user/project MCP servers (`settingSources`, `mcpServers` merge)? Same for Codex (`config.toml` `mcp_servers` merged with the `thread/start` config?), Cursor, opencode/ACP.
2. Can T3 pass extra environment variables or extra MCP servers to a thread it launches (per thread or per project)?
3. How does an outside agent obtain and refresh credentials non-interactively after pairing (token storage, scopes, expiry)?
4. What identifiers does `t3_thread_launch`/`t3_thread_read` return that map to `threadRef`/`runRef`, and what statuses does `t3_thread_wait` report?
5. Does `t3_thread_read(view: activity)` expose terminal state, last activity, and pending questions?

Read-only actions only: browse/clone T3's public repo into your scratch area outside the project tree (for example `/tmp/t3code-src`), `t3 --help`, `t3 --version`, other `t3 … --help`. **Do not** start, send to, or interrupt threads; do not create pairings or change T3 settings (they spend the user's usage or change their environment).

Record answers in the report and update `plans/agent-delegation/decisions/D15-t3-code-compatibility.md` with a "Verified facts" section (this is the one decision file you may edit).

## Part 2 — Adapter (build only what Part 1 supports)

If outside-agent MCP access is feasible:

- `cli/src/daemon/runtimes/t3.ts`: a runtime adapter selected by a launch profile `{ runtime: "t3", environmentUrl, providerInstanceId?, model?, workspaceStrategy? }` (extend the Phase 05 profile schema with an optional `runtime` field, default `process`).
  - launch: `t3_thread_launch` with the Phase 05 worker prompt (Brief id included as `876 brief: <id>`); bind the execution via runtime-binding `{ authority: external, provider: t3, threadRef, runRef }`; runtime-update `running`.
  - observe: `t3_thread_wait` (long-poll, ≤ 10 min per call, loop) + `t3_thread_read(activity)` for status/last activity/pending questions; map terminal states to `exited` with end reason (`completed`/`error`/`interrupted`), heartbeat while waiting.
  - cancel: `t3_thread_interrupt`.
  - never spawns a local process; `delegation_cancel` routes here for `provider: t3`.
  - credentials: `~/.876/t3-credentials.json` (0600), written by a new `eight76 t3 connect --url <environment url> --pairing-code <code>` command; implement the flow per Part 1 findings; do not run it on this host.
  - MCP client: `@modelcontextprotocol/client` (exact version as in `mcp/package.json`: 2.0.0) added to `cli/package.json`.
- Tests against a fake T3 MCP server (in-process HTTP MCP server implementing the used tools with canned responses): launch → bind → wait → terminal mapping; cancel; credential missing → typed preflight error `t3-not-connected`.

If not feasible: write the design and the blocking facts in the report; implement nothing in Part 2.

In both cases update `docs/architecture/harness-capture-contracts.md` § T3 Code and `docs/architecture/agent-delegation.md` § T3 compatibility with the verified facts.

## Agent-facing text (install verbatim)

`projects/t3-not-connected` message (`plans/agent-delegation/guidance/errors.md`); worker prompt for T3 threads = the managed preamble (`guidance/runtime-text.md` §2) with the line `876 brief: {briefId}` added after its first line.

## Scope paths

`cli/src/daemon/runtimes/**` (new), `cli/src/daemon/profiles.ts` (runtime field), `cli/src/daemon/delegations.ts` (dispatch to runtime), `cli/src/cli.ts` (`t3 connect`), `cli/package.json`, `plans/agent-delegation/decisions/D15-t3-code-compatibility.md`, the two docs above.

## Tests

As above; CLI typecheck (try once); run the daemon/runtime tests.

## Acceptance

- Part 1 questions answered with evidence.
- If Part 2 was built: a delegation with a `t3` profile never starts a local process, binds `authority: external`, and reaches a terminal state from the fake server's events.
