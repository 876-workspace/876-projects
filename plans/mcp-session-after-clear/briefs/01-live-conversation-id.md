# Live conversation id in the MCP server

Issue: PROJ-278
Report: `plans/mcp-session-after-clear/reports/01-live-conversation-id-report.md`
Checkout: `/root/wt/mcp-session-clear` (branch `fix/mcp-session-after-clear`, repository `raheemja/876-projects`). Work only here.

## Objective

After Claude Code clears or resumes a conversation inside the same process, the 876 MCP server binds sessions to the new conversation and opens no second session.

## Current behaviour

- `mcp/src/work-session.ts` (`withWorkSession`, `nativeWorkSessionKey`) takes the native id from the request `threadId` or from `nativeSessionIdFromEnv()`. The environment of a long-lived MCP process keeps the first conversation's id.
- The SessionStart hook (`cli/src/integration/hook-run.ts`, `registerPid`) rewrites `~/.876/pids/<harness pid>.json` with the new `nativeSessionId` on `clear`. Helpers: `sdk/src/agent-lineage.ts` (`findHarnessPid`, `readPidEntry`, `processStartTime`, injectable `ProcessIO`).
- `mcp/src/agent-session-tools.ts` caches the current session and the pid entry (`adoptPidSession`, `adoptSessionForRequest`, `setCurrentSession`, the `session.start` handler).

## Requirements

1. For Claude Code, when the pid entry of this MCP server's own Claude Code ancestor process is valid (pid and start time match) and names a different `nativeSessionId` than the environment, the entry's id is the native id everywhere the MCP server uses one: work authorization, local session state, `session.start`, delegation and guidance keys.
2. The entry can change while the server runs. Read it when a request needs the native id, not only at startup. It may not exist yet when the server starts.
3. When the native id changes, drop the process-wide current session and the per-connection caches tied to it, so the next call adopts the new conversation's session. Do not end the earlier session.
4. After a change, `session.start` naming an Issue reuses or moves the session the hook already opened for the new conversation, following the existing bucket rules. It never creates a second root session for that conversation. The reported model comes from the new conversation.
5. Keep the given identity, with no pid entry override, when: the request carries a `threadId`; the environment id comes from Codex or Muse variables; `PROJECTS_EXECUTION_ID`, `PROJECTS_CALLER_EXECUTION_ID` or `PROJECTS_DELEGATION_TOKEN` is set; a bound principal is configured; or the harness is not Claude Code.
6. Keep the environment id when the entry is missing, unreadable, stale, for another harness, or holds a placeholder that is not a conversation id (an `agex_` id).
7. Reuse the existing helpers. Add no new registry file, no new environment variable and no compatibility path.

## Tests

Use a temporary home directory and an injected `ProcessIO`; never read the real `~/.876`. Cover: a changed pid entry is picked up between two calls; each exclusion in requirement 5; each fallback in requirement 6; the cached current session is dropped on change; `session.start` with an Issue after a change creates no second root session.

## Scope

- `mcp/src/**`
- `sdk/src/agent-lineage.ts`, `sdk/src/agent-session-state.ts` and their tests
- `.changeset/mcp-session-after-clear.md` (patch for each package you change)
- `plans/mcp-session-after-clear/reports/**`

Forbidden: `cli/**`, `apps/**`, `sdk/src/guidance/**`, `AGENTS.md`, `.agents/**`, every other file.

## Constraints

Use pnpm only. Do not commit, push, switch branches, stash, reset or deploy. Add no agent-facing text; where one is needed, leave `TODO(guidance)` with its purpose and list it in the report. Do not create run logs.

The host is short of memory. Run one command at a time, each through `eight76 heavy --class test --memory 1800M --max-wait 15m -- <command>`, with `NODE_OPTIONS=--max-old-space-size=1536` and `--maxWorkers=1` for tests.

## Verification

- `pnpm --filter @876/projects-mcp exec vitest run --maxWorkers=1 src/work-session src/agent-session-tools src/gateway src/server src/client-identity`
- `pnpm --filter @876/projects exec vitest run --maxWorkers=1 src/agent-lineage src/agent-session-state`
- `pnpm --filter @876/projects-mcp typecheck`

Two tests in that MCP set already fail on `main`: `server.test.ts` "registers an inputSchema for every operation with rich metadata" and `gateway/session.test.ts` "lets a parent end its own direct child it did not start once no child process runs (PROJ-218)". Report them and leave them.

## Report

Write the report file with: summary, how it works now, changed files, each check as command, result, and observed, not-run or could-not-run-here, and known limitations.
