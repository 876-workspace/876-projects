# Phase 11 report — Incident replay suite and smoke checklist

Status: complete (all 19 rows pass; smoke checklist not run)

## Summary

Added the fake harness kit and one CLI replay file covering rows 1–7, 8 (daemon half), 10 (delegation half), 11, 16, 17, 18 (hook half) and 19 (env and ancestry halves). Rows decided by the API, MCP or SDK were already replayed by existing tests; I ran them and mapped them below instead of copying them. Added one MCP test for row 18. No product code needed fixing.

## Row map

| #   | Where it is replayed                                                                                                                                                                                                                                                                                                                 |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | CLI replay: static check of `scripts/agent-tools/{eight76,876-projects-mcp,install.sh}`; missing build → hook exits 0 silent, other command exits 1 `no build at`                                                                                                                                                                    |
| 2   | CLI replay: `checkBuildCurrency` current after `utimes`, stale after a content change                                                                                                                                                                                                                                                |
| 3   | CLI replay: PreToolUse for `codex exec`, `claude -p`, `agy` returns `''`; three launch intents recorded; no session started                                                                                                                                                                                                          |
| 4   | CLI replay: `delegation.start` → `workspace-not-installed`, `startup_failed`, zero processes                                                                                                                                                                                                                                         |
| 5   | CLI replay: `invalid-model` with the valid ids in the message, zero processes                                                                                                                                                                                                                                                        |
| 6   | CLI replay: `slow-worker.mjs` with `maxRuntimeMs` 300 → `max-runtime`, "killed by maxRuntimeMs after 300 ms"                                                                                                                                                                                                                         |
| 7   | CLI replay: `never-connect-sleep.mjs`; `startupUnconfirmed` posted while still running; later exit → `startup_failed`                                                                                                                                                                                                                |
| 8   | CLI replay: recovery report with the diff and "No checks were observed", well under 35 s. API: `delivery.notices.integration` "child.exited notice" (observed passing)                                                                                                                                                               |
| 9   | SDK `agent-sessions.test.ts` (terminal → `ended`, heartbeat ≥180 s → `stalled`; 5 passed). API `delivery.agent-delegation-lifecycle.integration` 10-min heartbeat → `lost` + server recovery report (observed passing)                                                                                                               |
| 10  | CLI replay: quota fixture → route suspended to the parsed reset (>160 h), one fallback, next untargeted delegation uses the other profile. API: `delivery.notices.integration` "route.suspended" to orchestrators with a child in 24 h (observed passing)                                                                            |
| 11  | CLI replay: `format-whole-repo.mjs` → `scopeViolations` lists `docs/x.md`, `secrets/k.txt` (not `src/a.ts`); files left as written                                                                                                                                                                                                   |
| 12  | API: `delivery.managed-delegations.integration` "chains continuationOfExecutionId…" and "idempotent by clientRequestId" (observed passing)                                                                                                                                                                                           |
| 13  | API: `delivery.agent-delegation-lifecycle.integration` "child execution in Run B with parent in Run A" (observed passing)                                                                                                                                                                                                            |
| 14  | MCP: `work-authorization.test.ts` "allows planning and tracking tools without an implement grant" (observed passing)                                                                                                                                                                                                                 |
| 15  | MCP: `handlers.delivery.test.ts` "execution_report_get retrieves the report" asserts the body text (observed passing)                                                                                                                                                                                                                |
| 16  | CLI replay: restart re-adopts a live worker (no second `starting`), then cancels it. "vanished while down → lost" is `daemon.integration.test.ts` (passing). Same-`clientRequestId` no-duplicate is the API idempotency test in row 12                                                                                               |
| 17  | CLI replay: `commands.ts` has no `pgrep`/`ps`; `wait` returns on the terminal event; `children` lists from the daemon                                                                                                                                                                                                                |
| 18  | CLI replay: hook delivers once across PostToolUse and Stop. MCP: new `notice-appender.test.ts` case, shared store, second call shows nothing                                                                                                                                                                                         |
| 19  | CLI replay: `resolveLineage` by `PROJECTS_PARENT_SESSION` and by process ancestry; SessionStart attach is `hook-lineage.test.ts`. A child that only calls `brief_context` becoming an attempt: API `delivery.agent-delegation-lifecycle.integration` "starts a session on a Brief through the same attempt rules" (observed passing) |

## Changes

| Path                                                           | Change                              |
| -------------------------------------------------------------- | ----------------------------------- |
| `cli/src/daemon/__fixtures__/fake-harness/*.mjs`, `README.md`  | The seven fake workers (env-driven) |
| `cli/src/daemon/__tests__/incident-replay.integration.test.ts` | 14 replay tests                     |
| `mcp/src/notice-appender.test.ts`                              | Row 18 case                         |
| `plans/agent-delegation/smoke.md`                              | Real-harness checklist              |

## Product fixes

None.

## Verification

| Command                                                                                                                                           | Result         | Observed |
| ------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- | -------- |
| `vitest run src/daemon/__tests__` (cli), 3 runs                                                                                                   | 14 passed each | observed |
| `tsc --noEmit` (cli)                                                                                                                              | clean          | observed |
| `vitest run notice-appender work-authorization handlers.delivery` (mcp)                                                                           | 64 passed      | observed |
| `tsc --noEmit` (mcp)                                                                                                                              | clean          | observed |
| `vitest run --config vitest.delivery-db.config.ts` for notices, agent-delegation-lifecycle, managed-delegations (api, scratch `delivery_test` DB) | 8, 6, 6 passed | observed |
| `vitest run src/types/agent-sessions.test.ts` (sdk)                                                                                               | 5 passed       | observed |
| Smoke checklist on real harnesses                                                                                                                 | not run        | not-run  |

## Notes

- Replay file sets a 20 s test timeout and retries temp-dir removal: the daemon can still be writing under its directory when `stop()` returns, which showed up as one `ENOTEMPTY` in cleanup (here and in `daemon.integration.test.ts`).
- Smoke step 7 depends on `eight76 resume`, added in Phase 09 part C; the real-harness check itself is still to run.
- Row 9 and 10 API halves, and rows 12/13, were not re-implemented in the replay file; they are asserted by the existing DB-backed tests listed above.
