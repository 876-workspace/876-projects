# Phase 11 — Incident replay suite and real-harness smoke checklist

Report: `plans/agent-delegation/reports/11-incident-replay-suite-report.md`
Decisions: all. Depends on Phases 01–10. Size: M.

## Objective

Prove, with automated tests that replay the 2026-11-07/08 incidents, that the new system handles each failure the way the plan says — and leave a checklist the orchestrator runs with real harnesses.

## Required changes

### A. Fake harness kit — `cli/src/daemon/__fixtures__/fake-harness/`

Small Node scripts (no network, no model) that behave like a worker:

- `connect-then-exit-silently.mjs` (connects via a stub that calls the mocked attach, exits 0, no report)
- `never-connect-sleep.mjs` (sleeps, never connects)
- `quota-exit.mjs` (prints `RESOURCE_EXHAUSTED (429): Individual quota reached for model gemini-4-argon-medium. Resets in 160h28m`, exits 3)
- `format-whole-repo.mjs` (modifies files in and out of scope in a temp git repo, then reports final)
- `crash-sigkill.mjs` (kills itself with SIGKILL)
- `report-then-exit.mjs` (submits a final report through the mocked API, exits 0)
- `slow-worker.mjs` (runs longer than a small `maxRuntimeMs`)
  Each script reads its scenario parameters from env.

### B. Replay tests — `cli/src/daemon/__tests__/incident-replay.integration.test.ts` (+ API-side tests where noted)

Use a temp HOME/`PROJECTS_DAEMON_DIR`, a temp git repo, an in-process daemon, and a mocked API client that records calls. One test per row:

| #   | Incident                                                          | Expected                                                                                                                                                                                          |
| --- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Launch wrappers compiled during launch / OOM                      | `scripts/agent-tools/*` contain no build commands (static check); missing build → typed error, hook path exits 0 silently                                                                         |
| 2   | Stale MCP build                                                   | `checkBuildCurrency` reports `stale` after a content change, not after `touch`                                                                                                                    |
| 3   | PreToolUse denied direct launches                                 | PreToolUse for `codex exec`/`claude -p`/`agy` returns no decision; a launch intent is recorded                                                                                                    |
| 4   | Missing `node_modules`                                            | preflight `workspace-not-installed`; no process started                                                                                                                                           |
| 5   | Invalid model id                                                  | preflight `invalid-model` listing valid ids (injected model list); no process started                                                                                                             |
| 6   | `--timeout` killed workers at 4 min reported as "did not connect" | `maxRuntimeMs` kill reports end reason `max-runtime` with "killed by maxRuntimeMs after N ms"                                                                                                     |
| 7   | Worker never connects                                             | not killed at the startup window; `child.unconfirmed` posted; exit later → `startup_failed` if it never connected                                                                                 |
| 8   | Worker exits silently without report                              | recovery report within 35 s (fake timers allowed) with diff + "No checks were observed"; terminal runtime-update; `child.exited` notice produced by the API layer (API test)                      |
| 9   | Session shown live 35 min after exit                              | API: binding terminal → `agentSessionState` = `ended` immediately; heartbeat older than 180 s → `stalled`; 10 min → reconcile `lost` + server recovery report                                     |
| 10  | Quota exhausted unnoticed for 82 min                              | route suspended until parsed reset; `route.suspended` notice to orchestrators that delegated in 24 h (API test); next delegation without a target skips the route; exactly one automatic fallback |
| 11  | Repo-wide formatter run                                           | out-of-scope paths listed in the report and `scopeViolations` sent; no revert                                                                                                                     |
| 12  | Retry multiplied Briefs                                           | re-attempt on the same Brief creates attempt 2 with `continuationOfExecutionId`; no new Brief                                                                                                     |
| 13  | Parent from another Run rejected                                  | API: child in Run B with parent in Run A succeeds                                                                                                                                                 |
| 14  | Plan-only work blocked by implement grant                         | MCP: `runs_create`/`run_steps_create` pass without an implement grant                                                                                                                             |
| 15  | Report body invisible                                             | `execution_report_get` text contains the body                                                                                                                                                     |
| 16  | Daemon/supervisor crash → duplicates                              | daemon restart re-adopts live process; no second launch for the same `clientRequestId`; vanished process → `lost`                                                                                 |
| 17  | Liveness by `pgrep` matched orchestrator shell                    | `children` and `wait` derive state only from daemon/API; `wait` returns on the terminal event                                                                                                     |
| 18  | Notices delivered once                                            | MCP appender and Claude Code Stop hook deliver a notice once, not twice                                                                                                                           |
| 19  | Native launch without wrapper attaches                            | child with `PROJECTS_PARENT_SESSION` env attaches at SessionStart; child with only ancestry attaches; child that only calls `brief_context` becomes an attempt                                    |

### C. Real-harness smoke checklist — `plans/agent-delegation/smoke.md`

Step-by-step commands the orchestrator runs on this host after the orchestrator installs the wrappers (`scripts/agent-tools/install.sh`) and starts the daemon: (1) from a Claude Code session, `env | grep PROJECTS_PARENT_SESSION`; (2) native `claude -p` child with a tiny Brief → attaches, reports; (3) native `codex exec` child → attaches; (4) kill a child with SIGKILL → notice within 10 s and recovery report; (5) `eight76 delegate --task … --profile <cheap profile> --wait`; (6) `eight76 wait --any` in the background wakes the orchestrator; (7) `eight76 resume <id> --print`. Each step lists the expected observation and how to verify it without reading worker logs. Steps that consume model usage say so and use the smallest model/effort.

## Scope paths

`cli/src/daemon/__fixtures__/**`, `cli/src/daemon/__tests__/**`, API/MCP/CLI test files for rows marked API/MCP, `plans/agent-delegation/smoke.md`. Fix product code only for defects the suite exposes, minimally, and list each fix separately in the report.

## Tests

Run the whole replay suite and the package suites it touches (one at a time); MCP typecheck; CLI typecheck (try once).

## Acceptance

All 19 rows pass, or each failing row is listed with the defect and the exact remaining work.
