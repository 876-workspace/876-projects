# Finish the cheap agent session read

Project: PROJ
Issue: PROJ-1213
Goal: Projects API load after the session read work

## Summary

`876-projects-api` used 8,803 CPU-s of the account's 12,902 (68%) in the 24 h to 2026-12-23 20:00 UTC. `GET /delivery/agent-sessions/:id` alone was 4,256 CPU-s (28,584 calls, 149 ms each).

Two pieces are already live in `main` (#572, deployed as version `0e0faf64`): the reconcile on a one-minute cron, and bounded session list, start and fleet reads. #571 also added `sessionById()` in `apps/api/src/modules/agent-sessions/agent-session.service.ts`, which reads one session, its lineage and its children without the rest of its Run.

PROJ-1206 started the rest with two workers. Their unfinished, unreviewed changes are on two seed branches, snapshotted on 2026-12-23 at about 23:05 UTC:

| Seed branch | From | Contents | State |
| --- | --- | --- | --- |
| `wip/session-reads-api` | PROJ-1206 API worker (`/root/wt/pc-api`) | `view=status` and ETag on the single read, a runtime repository, runtime ingest and heartbeat write changes, measurement harness in `apps/api/src/__measure__/` | Unfinished; no report; based on `a06c10159`, before #571 and #572 |
| `wip/session-reads-cli` | PROJ-1206 CLI worker (`/root/wt/pc-cli`) | Shared hook cache, combined session updates, daemon worker reads every 120 s, one token store, 5-minute configuration cache | Partial report: 59% fewer requests in a modelled hour (target 70%), idle start up to 60 s |

Claude Duet builds every phase of this plan, start to finish.

## Decisions

- [Idle machine start time](decisions/D01-idle-machine-start-time.md)
- [Seed branches as starting points](decisions/D02-seed-branches-as-starting-points.md)

## Phases

| Phase | Name | Issue | Brief |
| --- | --- | --- | --- |
| 1 | Cheap agent session read | PROJ-1213 | briefs/01-cheap-session-read.md |
| 2 | Fewer calls from the CLI, hooks and MCP server | PROJ-1214 | briefs/02-fewer-tool-calls.md |
| 3 | Agent session polling and API load guide | PROJ-1211 | briefs/03-session-polling-guide.md |

Phase 2 starts after Phase 1's pull request is open: it rebases on the Phase 1 branch so the CLI can use the status view. Phase 3 is written from the merged code of Phases 1 and 2.

Branches: the integration branch is `perf/session-reads-finish`, from `main`. Each phase works on `perf/session-reads-finish-NN-<slug>` and opens a pull request into it. The orchestrator reviews and merges each, opens one pull request into `main`, deploys once and measures.

## Risks

- **Seed code is unreviewed.** Both seed branches are partial worker output. Each phase reviews what it takes, keeps what is right and deletes the rest.
- **Conflicts with `main`.** The API seed predates #571 and #572 and touches the same service, repository and usage-history files. Phase 1 merges `main` into it first and resolves by keeping #571's loaders.
- **Presence regressions.** Cancel, quota waiting, terminal detection and lost timing keep their tests in every phase.
- **Later updates.** The activity line can arrive up to 60 s later and a server cancel up to 30 s later (CLI seed); D01 bounds idle start at 60 s.

## Verification

- Each phase runs the test files its Brief names and the typecheck of the packages it touches.
- The full API, SDK, CLI and MCP typecheck runs once on the integration branch before the pull request into `main`.
- After the deploy, the orchestrator re-runs the Workers analytics and observability queries for 24 h and writes `reports/deploy-and-measure.md`.
