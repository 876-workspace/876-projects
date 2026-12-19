# Projects API request timeouts

Issue: PROJ-1011
Repository: 876-projects, branch `fix/projects-api-timeouts` from `origin/main`. Do not commit.

## Objective

No caller of the Projects API waits forever. When the API accepts a connection but does not answer (2026-12-19 outage), `eight76 delegate`, `wait`, hooks, the daemon and the MCP all hung until the owner stepped in.

## Current code (origin/main)

- `sdk/src/http.ts`: the request helper uses `init.signal` only when the caller gives one (around :195); retries in `waitForRetryDelay` (:224, :260). No default timeout, no total cap.
- Callers in `cli/src` and `mcp/src` mostly pass no signal. Direct `fetchImpl(...)` calls without a signal include `cli/src/api-version.ts:33,77`, `cli/src/projects.ts:280`, `cli/src/operator/catalog.ts:264`, `cli/src/daemon/runtimes/t3-connect.ts:14`, `cli/src/integration/*`. Search for every `fetch(`/`fetchImpl(` that reaches the Projects API (`rg -n "fetchImpl\(|await fetch\(" cli/src mcp/src sdk/src`).

## Target behaviour

| Case | Result |
| --- | --- |
| Caller gives no signal | Each attempt aborts after a default per-attempt timeout (15 s; hooks 5 s where they already have a budget) |
| Caller gives a signal | Both apply: whichever ends first (`AbortSignal.any`) |
| Retries | A total deadline across attempts (default 45 s); no retry starts after it |
| Timeout fires | Error says `Projects API did not answer within N s (<method> <path>)`, typed so callers can tell a timeout from a 5xx |
| Override | `PROJECTS_API_TIMEOUT_MS` env sets the per-attempt default; invalid values are ignored with one warning |

Callers that already fall back when the API is unreachable (offline launch, guidance defaults) must treat a timeout the same as unreachable. Daemon loops (sync, outbox) must not block their tick on one request.

## Tests

Vitest in `sdk/src/http.test.ts`: never-answering fetch times out at the default; caller signal still wins; total deadline stops retries; env override. One CLI test that `delegate` fails or falls back within the budget against a hanging fake API. Run the touched test files and `tsc --noEmit` in sdk, cli and mcp.

## Report

`plans/rex-execution-runtime/reports/13-projects-api-request-timeouts.md` in your worktree: callers changed, defaults chosen, test output.
