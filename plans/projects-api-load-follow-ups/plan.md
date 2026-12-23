# Projects API load after the session read work

Project: PROJ
Issue: PROJ-1207
Goal: Projects API load after the session read work

## Summary

`876-projects-api` used 8,803 CPU-s of the account's 12,902 (68%) in the 24 h to 2026-12-23 20:00 UTC. `GET /delivery/agent-sessions/:id` alone was 4,256 CPU-s (28,584 calls, 149 ms each).

PROJ-1206 (Compute used by the Projects API, plan `plans/projects-api-compute`, branches `perf/api-session-reads` and `perf/fewer-tool-calls`) is making that read cheap, adding a status view and ETag, writing only on change, and cutting calls from the CLI, hooks and MCP server. This plan covers what its Briefs leave:

- Every session read and list starts a tenant reconcile in `waitUntil`, billed to the read. Its 30 s throttle is per isolate.
- The session list (683 ms each), start (719 ms) and fleet (116 ms) build whole Run trees.
- The daemon reads each watched session separately every 15 s.

Measured CPU by route (Workers observability, 24 h):

| Route | Calls | CPU-s | ms/call |
| --- | --- | --- | --- |
| `GET /delivery/agent-sessions/:id` | 28,584 | 4,256 | 149 |
| `POST /delivery/agent-sessions/:id/update` | 11,452 | 553 | 48 |
| `GET /delivery/agent-sessions` | 409 | 279 | 683 |
| `GET /delivery/fleet` | 2,401 | 278 | 116 |
| `POST /delivery/agent-sessions` | 68 | 49 | 719 |

## Decisions

- [Session reconcile on the Worker cron](decisions/D01-session-reconcile-on-the-worker-cron.md)
- [Batched status read for the daemon](decisions/D02-batched-status-read-for-the-daemon.md)

## Phases

| Phase | Name | Issue | Brief | Starts |
| --- | --- | --- | --- | --- |
| 1 | Session reconcile on the Worker cron | PROJ-1207 | briefs/01-session-reconcile-on-the-worker-cron.md | now |
| 2 | Session reads without whole Run trees | PROJ-1210 | briefs/02-session-reads-without-run-trees.md | after PROJ-1206 is merged into `main` |
| 3 | Batched daemon session polls | PROJ-1208 | briefs/03-batched-daemon-session-polls.md | after PROJ-1206 is merged into `main` |
| 4 | Agent session polling and API load guide | PROJ-1211 | briefs/04-session-polling-guide.md | after the deploy |

Phases 1 to 3 are built by Claude Duet; Phase 4 by Gemini Neon. Each Duet phase works on `perf/projects-api-load-follow-ups-NN-<slug>` from `perf/projects-api-load-follow-ups` and opens a pull request into it. Before Phases 2 and 3, Duet merges `origin/main` into the integration branch. The orchestrator reviews and merges each phase, opens one pull request into `main`, deploys once and measures.

## Risks

- **Overlap with PROJ-1206.** Phases 2 and 3 start by reading what PROJ-1206 merged and do only what is left; each report lists what was already done.
- **Reconcile latency.** A one-minute cron is well inside the 10-minute lost threshold.
- **Presence regressions.** Cancel, quota waiting and terminal detection keep their tests.

## Verification

- Each phase runs the test files its Brief names and the typecheck of the packages it touches.
- The full typecheck runs once on the integration branch before the pull request into `main`.
- After the deploy, the orchestrator re-runs the Workers analytics and observability queries for 24 h and writes `reports/deploy-and-measure.md`.
