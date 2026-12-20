# Rex as an execution runtime

Goal: Rex as an execution runtime (`rex-execution-runtime`), project PROJ. Phase Issues PROJ-991 to PROJ-998 and the two added on 2026-12-19 (see the phase table). Related bugs PROJ-999 and the usage and offline-launch bugs listed in the runbook.
Base: `876-workspace/876-projects` `main` at `39e4415` (2026-12-18). Branch: `plan/rex-execution-runtime`.
First written 2026-12-19; rewritten the same day after the owner decided that Rex replaces the eight76 launcher. Rex 1.0.1 (API revision 31) is installed on powerhouse and hz-main.

## Summary

Rex (Superlogical's terminal, process and agent runtime) replaces the eight76 launcher. Rex starts every worker and orchestrator session, keeps it alive, shows its live terminal and reports how it ended. 876 Projects stays the agent layer above it: it knows the work (Issues, Briefs, Runs), the models, the accounts and their usage, and it gives orchestrators that information with every request so they never guess.

What is left of eight76 is a set of helper commands and one small forwarder:

- **Helper commands** read from Projects and Rex and never gate: `eight76 models`, `eight76 usage`, `eight76 fleet`, `eight76 recipe` (the launch recipe for a Brief), and `eight76 delegate`, which becomes "get the recipe, then `rex run` it".
- **The forwarder** runs on each machine, listens to `rex events` and sends start, exit, activity and machine facts to Projects. It never starts, holds or refuses anything.

Organizations that use T3 Code get the same recipe executed through T3. Machines with neither Rex nor T3 still work: the orchestrator runs the recipe itself in a shell, and the harness hooks register the session as they do today.

Rex facts are runtime-only evidence (`sdk/src/runtime/trust.ts`). A Rex exit can end a process record. It never closes work.

## Why

The launcher has been unreliable in the places it had the final say:

- It refused or queued launches on stale readings: quota it believed was gone, memory pressure that was not there. Work sat queued for about an hour on free machines, and orchestrators were told to force launches the launcher still refused.
- It reported false `startup_failed` and dropped real exits (hz-main journal, 2026-12-03; PROJ-999).
- Usage readers fail silently: on 2026-12-19 at 18:10 UTC, six of eight accounts showed `collector failing, reader-failed` with readings 15 minutes old, so agy3 looked available at 1% while it was out.
- When it cannot reach Projects it launches "offline" with standard access, so a headless worker stalls at its first edit (seen twice on 2026-12-19 for PROJ-992).
- Orchestrators are not told usage, so they ask the owner which worker to use.

Rex does process start, supervision, exit reporting, live terminals, multi-host access (`rex -S <host>`), and an agent skill and hook (`rex skill`). Every block carries `REX_BLOCK` in its environment, so any session can be tied to its block.

## Phase 1 findings that shape the design

- Exits arrive within 4 to 6 ms with codes (signals as `-1` plus `signal: killed`). Start returns in about 70 ms.
- No event replay or cursor; with `--keep-open` the exit stays readable through `rex wait` and `process.last_exit`.
- Restarting the Rex server kills every worker and restores blocks as fresh shells under the same ids (D15).
- Creation JSON has no pid; `rex block call process` gives it.
- `--env` writes values in plaintext to Rex's snapshot; the env-file route leaves nothing (D05).
- A worker's systemd scope with `OOMPolicy=continue` works inside a block; the OOM shows as exit 137 (D06).
- Licence: running Rex on our own machines, commercially, is allowed; redistributing it is not. Whether Projects driving Rex counts as a competing product under the EULA is for the owner to judge.

## Principles

1. Checks advise; they never hold. Facts that cannot go stale (model exists, account logged in) fail fast. Readings (quota, memory, worker counts) are shown with their age and never block, live memory included; per-worker OS limits protect the machine (D12, D17, D06).
2. Nothing queues unless the orchestrator asks (`--after`, which becomes `rex wait` then `rex run`).
3. Worktrees are opt-in (D13).
4. Orchestrators get usage, fleet and model context in every recipe and every `wait` result, so they choose workers from facts (Phase 9).
5. Rex, or T3, owns the process. Projects owns the work (D01, D02).

## What this plan does not do

| Proposed elsewhere | Where it belongs |
| --- | --- |
| A shared ExecutionProvider interface for Rex and T3 | After both use recipes; not needed for this Goal |
| Browser terminal, send and interrupt from Projects | Separate plan with a security review; the Rex app already gives terminals |
| Execution workspaces and templates | Separate plan, built on Rex sessions |
| Projects-run checks as verification evidence | Goal Heavy commands coordinated by the daemon (D10) |
| Program status "blocked" to Inbox items | Goal Agent questions and replies from Projects |
| Execution intelligence metrics | Goal Projects AI observability, after Rex data exists |

## Where it fits the roadmap

The roadmap is switching features off (Product modules and simplified navigation; Fleet and agent routing off by default, PROJ-824). This plan removes code rather than adding surfaces:

- No new screen, menu item or module. Phase 7 changes existing Live View and Fleet rows inside the Fleet module.
- Phase 10 deletes the launch queue, admission, spawn, pid scanning and tmux attach code.
- Rex is not a `ProjectsProviders` entry; the Provider registry Goal is unaffected.

Order against other work:

| Work | Relation | Order |
| --- | --- | --- |
| PROJ-999 exit reports rejected after the server ends an execution | The server must accept late exit facts from the forwarder too | Before Phase 4 |
| PROJ-989 model checks from the AI catalog (in review on `fix/catalog-sync-and-request-volume`) | Becomes part of the recipe | Before Phase 3 merges |
| PROJ-976 launch admitted for a logged-out account | Becomes an instant fact check in the recipe | Folded into Phase 3 |
| PROJ-109, PROJ-112 daemon-death display bugs | Replaced by the forwarder's reconcile | Read by Phase 5; closed by Phase 10 if obsolete |
| Goal Fleet context for orchestrators | Same need as Phase 9 | Phase 9 delivers it for launches and waits |
| Adaptive layer (PROJ-902) and module registry (PROJ-822) | Phase 7 UI | Phase 7 after both |
| Documentation publications (PROJ-408 stack) | Phase 8 publishes into it | Phase 8 last |

## Phases

Phase numbers are fixed once imported, so the documentation phase keeps number 8 and runs last.

| Phase | Issue | Brief | Starts after |
| --- | --- | --- | --- |
| Phase 1: Rex behaviour trial on powerhouse | PROJ-991 | `01-rex-behaviour-trial.md` | done 2026-12-19: Go with changes (`reports/01-rex-behaviour-trial.md`) |
| Phase 2: Rex runtime source in the SDK and API | PROJ-992 | `02-rex-runtime-source.md` | in review, raheemja/876-projects#121 |
| Phase 3: Launch recipes from Projects | PROJ-993 | `03-read-only-rex-observer.md` | Phase 2 |
| Phase 4: Rex launches and the event forwarder | PROJ-994 | `04-workers-in-rex-blocks.md` | Phases 1, 3; PROJ-999 |
| Phase 5: Recovery after forwarder, Rex and host restarts | PROJ-995 | `05-rex-worker-recovery.md` | Phase 4 |
| Phase 6: Our machines and orchestrators on Rex | PROJ-996 | `06-rex-on-our-fleet.md` | Phase 5 |
| Phase 7: Process state and agent activity in Live View | PROJ-997 | `07-live-view-process-and-activity.md` | Phase 4; PROJ-902; PROJ-822 |
| Phase 9: Usage and fleet context for orchestrators | PROJ-1002 | `09-orchestrator-usage-and-fleet-context.md` | Phase 3 |
| Phase 10: Remove the launcher's process code | PROJ-1003 | `10-remove-launcher-process-code.md` | Phase 6 decision |
| Phase 8: Rex runtime documentation | PROJ-998 | `08-rex-runtime-documentation.md` | Phase 10 |
| Phase 11: Offline launches keep the profile's access | PROJ-1005 | `11-offline-launch-full-access.md` | now, parallel |
| Phase 12: Failing usage readers shown as unknown | PROJ-1004 | `12-usage-reader-failures.md` | now, parallel |
| Phase 13: Projects API request timeouts | PROJ-1011 | `13-projects-api-request-timeouts.md` | now, on Codex when its window resets |
| Phase 14: Late exit facts accepted after the server ends an execution | PROJ-999 | `14-late-exit-facts-accepted.md` | now, on Duet (cloud) |
| Phase 15: Tests and typecheck errors failing on main | PROJ-1013 | `15-tests-failing-on-main.md` | now, on Codex |
| Phase 16: Codex exit cause in recovery reports | PROJ-1012 | `16-codex-exit-cause-in-recovery-reports.md` | now, on Codex Terra high |
| Phase 4b: Rex event forwarder | PROJ-994 | `04b-rex-event-forwarder.md` | now, on Codex Sol medium (split from Phase 4) |
| Phase 5a: Rex restart handling in the forwarder | PROJ-995 | `05a-rex-restart-handling.md` | now, on Codex Sol medium (split from Phase 5) |
| Phase 5b: Restarted worker as a new attempt | PROJ-995 | `05b-restarted-worker-as-new-attempt.md` | now, on Codex DeepSeek pro (after Phase 4 merged) |

Phases 2 and 9's server part can run beside Phase 1. Phase 1 is a gate for Phase 4: if Rex cannot report exits reliably or leaks secrets, stop and record why.

## Decisions

| Id | Decision | State |
| --- | --- | --- |
| D01 | Rex replaces the launcher; Projects gives recipes; eight76 keeps helpers and a forwarder | agreed (owner, 2026-12-19) |
| D02 | Rex facts are runtime-only evidence | agreed |
| D03 | Session authority for Rex sessions | agreed |
| D04 | Worker output stays on the machine and is read from Rex | recommended default, confirm in Phase 1 |
| D05 | Secrets reach a Rex block only through an env file | agreed |
| D06 | Memory caps travel inside the recipe command | recommended default, confirm in Phase 1 |
| D07 | Projects owns restarts after a Rex or host restart | agreed 2026-12-19 |
| D08 | Rex appears as a machine runtime, not a harness install | agreed |
| D09 | Any block with a Projects label or a registered session is adopted; other blocks are not workers | agreed |
| D10 | Projects-run checks are not part of this Goal | agreed |
| D11 | Supported Rex versions are pinned | agreed |
| D12 | Checks advise and never hold | agreed (owner, 2026-12-19) |
| D13 | Worktrees are opt-in | agreed (owner, 2026-12-19) |
| D14 | T3 users run the same recipe through T3; machines without either run it in a shell | agreed |
| D15 | A Rex server restart is worker loss | agreed (Phase 1 evidence) |
| D16 | The orchestrator decides the worker | agreed (owner, 2026-12-20) |
| D17 | Resource and usage readings never refuse a launch; supersedes D12's crash-floor stop, OS limits (D06) protect the machine | agreed (owner, 2026-12-20) |
| D18 | Decision-support failures never block delegation | agreed (owner, 2026-12-20) |
| D19 | Rex is the operational interface | agreed (owner, 2026-12-20) |
| D20 | Projects keeps the work record | agreed (owner, 2026-12-20) |
| D21 | Only significant activity is kept | agreed (owner, 2026-12-20) |
| D22 | One answer per agent question | agreed (owner, 2026-12-20) |
| D23 | Recommendations need independently verified usage | agreed (owner, 2026-12-20) |
| D24 | Usage is one projection per provider account | agreed (owner, 2026-12-20) |

Follow-on Goals for decision support and activity history: `plans/rex-delegation-and-activity`. Phase 10 waits for its parity audit.

## Success measures

- Over two weeks of our real work on Rex: zero launches refused or queued on a stale reading, zero false running states, zero missed exits.
- Every recipe and `wait` result carries usage for each account with its age; orchestrators stop asking the owner which worker to use.
- A forwarder or daemon restart never ends a running worker.
- Self-hosted installations without Rex can still run work by running the recipe.
- After Phase 10, the launch queue, admission, spawn and pid-scan code is gone.

## Verification

Scoped tests per phase (`pnpm --filter @876/agent-runtime test <files>`, `pnpm --filter @876/projects test <files>`, `pnpm --filter @876/projects-api test <files>`, `pnpm --filter @876/projects-mcp test <files>`); `pnpm typecheck` once at the end. Checks run on powerhouse.
