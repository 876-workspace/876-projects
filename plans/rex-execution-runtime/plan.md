# Rex as an execution runtime

Goal: Rex as an execution runtime (`rex-execution-runtime`), project PROJ. Phase Issues PROJ-991 to PROJ-998. Related bug PROJ-999.
Base: `876-workspace/876-projects` `main` at `39e4415` (2026-12-18). Branch: `plan/rex-execution-runtime`.
Written 2026-12-19. Rex 1.0.1 (API revision 31) installed on powerhouse the same day; see `research/rex-on-powerhouse.md`.

## Summary

Rex (Superlogical's terminal and process server) becomes a second external runtime in the eight76 daemon, beside T3. Rex starts the worker in its own terminal block and reports start and exit as events. The daemon keeps everything else: admission and queueing, quota and auth preflight, account installs, worktrees, delegation tokens, report handoff, exit classification, the journal and the outbox. Rex is optional and off by default. Installations without Rex, and sessions people start by hand (tracked by hooks), see no change.

Rex facts are runtime-only evidence. `sdk/src/runtime/trust.ts` already bars runtime telemetry from satisfying verification, acceptance, review, Task completion or Run completion. A Rex exit can end a process record. It never closes work.

## Why

The launcher fails where it detects a start and an exit. hz-main's daemon journal, 2026-12-01 to 2026-12-19:

- 2026-12-01: workers ended `startup_failed oom` (memory at startup).
- 2026-12-03: six workers marked `startup_failed` by the server; their real exits arrived later and were dropped (PROJ-999).
- 22 exit reports rejected because the server had already ended the execution (PROJ-999).
- Earlier launch Issues: PROJ-104, PROJ-128, PROJ-283, PROJ-683 (foxy-boxy, canceled with the machine).

Rex reports a block's start (creation result) and its child's exit code as an event. Verified on powerhouse: `rex run --wait --shell=none -- sh -c "exit 3"` returned 3.

## What this plan does not do

The two earlier proposals (an orchestrator plan and a 30-phase modernization brief) asked for more. These stay out of this Goal and need their own plans after Phase 6 proves Rex:

| Proposed elsewhere | Where it belongs |
| --- | --- |
| Replace or slim the daemon to a "connector" | Not planned. The daemon's coordination is what prevents OOMs and duplicate launches. |
| ExecutionProvider interface and registry for native, Rex and T3 | After two real adapters exist (T3 and Rex). Not this Goal. |
| Terminal capture, send, interrupt and a browser terminal | Separate plan with its own security review. |
| Execution workspaces and templates | Separate plan. |
| Port and service discovery | Already exists: `cli/src/daemon/ports.ts`. |
| Projects-run verification checks as evidence | Goal Heavy commands coordinated by the daemon, plus Decision D10. |
| Program status "blocked" to an Inbox item | Goal Agent questions and replies from Projects, and My Work and Inbox. |
| Execution intelligence metrics | Goal Projects AI observability (PR #427) once Rex data exists. |
| Automations triggered by runtime events | Existing automation contracts, separate plan. |

## Where it fits the roadmap

The roadmap is switching features off rather than adding surfaces (Product modules and simplified navigation: a new organization sees a focused project management app; Fleet, usage dashboards and agent routing are off by default, PROJ-824 done). This plan follows that:

- Phases 1 to 6 add no screen, menu item or module. They are daemon, SDK and API changes, used only when a launch profile says `runtime: 'rex'`.
- Phase 7 changes existing Live View and Fleet rows only. Both sit inside the Fleet module, so an organization with Fleet off sees nothing new.
- Rex is not a `ProjectsProviders` entry (Goal Provider registry without hosted-specific code is unaffected). It is a per-machine runtime, like T3.
- If a later decision removes Fleet or agent routing outright, Phases 1 to 6 still stand (they serve the CLI and the daemon); only Phase 7 would be dropped.

Order against work already in motion:

| Work | Relation | Order |
| --- | --- | --- |
| PROJ-999 daemon exit reports rejected after the server ends an execution | Same failure class; Rex exits would be dropped the same way | Before Phase 4 |
| PROJ-976 delegate admits a launch whose account is not logged in | Launch correctness, independent | Any time; before Phase 6 |
| PROJ-109, PROJ-112 executions shown ended or connected wrongly after daemon death | Phase 5 must read both and not duplicate them | Before or with Phase 5 |
| PROJ-256 Fleet misses agents started outside eight76 | Phase 3 covers Rex blocks only | Independent |
| PR #427 metadata-only AI telemetry | Sets the privacy line for runtime data | Read before Phase 3 |
| Branch `wip/launch-holds-partial` | Launch admission that Rex launches pass through | Check before Phase 4 |
| Adaptive layer in 876 Projects (PROJ-902; PRs #431, #433, #434, #437, #440, #441; paused for Claude usage) | Phase 7 builds on its components | Phase 7 after it merges |
| Product module registry PROJ-822, navigation PROJ-823 | Phase 7 rows live in the Fleet module | Phase 7 after PROJ-822 |
| Documentation publications stack (PROJ-408; PRs #428 to #443, running on Duet) | Phase 8 publishes into it | Phase 8 after it merges |

Phases 1 and 2 touch nothing the open PRs touch and can start now.

## Phases

| Phase | Issue | Brief | Starts after |
| --- | --- | --- | --- |
| Phase 1: Rex behaviour trial on powerhouse | PROJ-991 | `01-rex-behaviour-trial.md` | now |
| Phase 2: Rex runtime source in the SDK and API | PROJ-992 | `02-rex-runtime-source.md` | now |
| Phase 3: Read-only Rex observer in the daemon | PROJ-993 | `03-read-only-rex-observer.md` | Phases 1, 2 |
| Phase 4: Workers launched in Rex terminal blocks | PROJ-994 | `04-workers-in-rex-blocks.md` | Phase 3, PROJ-999 |
| Phase 5: Rex worker recovery | PROJ-995 | `05-rex-worker-recovery.md` | Phase 4 |
| Phase 6: Rex on our fleet | PROJ-996 | `06-rex-on-our-fleet.md` | Phase 5 |
| Phase 7: Process state and agent activity in Live View | PROJ-997 | `07-live-view-process-and-activity.md` | Phase 3, adaptive layer, PROJ-822 |
| Phase 8: Rex runtime documentation | PROJ-998 | `08-rex-runtime-documentation.md` | Phase 6, docs publications |

Phase 1 is a gate. If it shows Rex cannot report exits reliably, or leaks secrets, stop after Phase 3 and record why.

## Decisions

| Id | Decision | State |
| --- | --- | --- |
| D01 | Rex is a runtime adapter inside the daemon, not its replacement | agreed |
| D02 | Rex facts are runtime-only evidence | agreed |
| D03 | Session authority for Rex workers | agreed, confirm in Phase 3 |
| D04 | Worker output path under Rex | recommended default, confirm in Phase 1 |
| D05 | Secrets reach a Rex block only through an env file | agreed |
| D06 | Memory caps for Rex workers | recommended default, confirm in Phase 1 |
| D07 | OPEN: who restarts a harness after a Rex or host restart | open, decided in Phase 5 |
| D08 | Rex appears as a machine runtime, not a harness install | agreed |
| D09 | Rex blocks Projects did not launch never count as workers | agreed |
| D10 | Projects-run checks are not part of this Goal | agreed |
| D11 | Supported Rex versions are pinned | agreed |

## Success measures

Copied from the Goal:

- On powerhouse and hz-main, Rex-launched workers show zero false running states and zero missed exits over two weeks of real delegated runs.
- A daemon restart never ends a running Rex worker.
- With Rex absent, the daemon behaves exactly as before.
- Self-hosted installations without Rex see no change.

## Verification

Each phase runs the scoped tests for its files (`pnpm --filter @876/agent-runtime test <files>`, `pnpm --filter @876/projects test <files>` or the API equivalent) and `pnpm typecheck` once at the end of the delivery. Checks run on powerhouse, not hz-main.
