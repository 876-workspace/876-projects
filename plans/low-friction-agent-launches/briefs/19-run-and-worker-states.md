# Run and worker states

## Objective

Runs, sessions and Home say what is really running, finished or abandoned.

## Scope

- `apps/api/src/modules/delivery/` for the state of Runs and executions, `apps/api/src/modules/issues/`, `apps/api/src/modules/agent-sessions/`, `apps/api/src/modules/home-dashboard/`
- `cli/src/daemon/worker-file-report.ts`, `cli/src/daemon/notices.ts`
- `src/features/home/`, `src/features/agents/presence/`
- The tests beside these files

## Requirements

These were reported between 22 November and 16 December 2026, and the code has changed a lot since. For each one, first look for the cause in today's code and write a test that fails. When it is already repaired, change nothing, and name the commit or the test that shows it.

Work in this order:

1. **Closing an Issue ends live sessions.** Setting an Issue to done ended every execution on its Run, with a live orchestrator and running workers among them. An execution whose process has a live heartbeat is never ended by a change of an Issue. The answer to the change names those that still run.
2. **A Run completes while its Briefs are ready.** A Run does not complete while a Brief is ready, queued or running. Completing it by hand lists them and needs a reason. An orchestrator can reopen a Run that completed too early.
3. **Import after a Run that only planned.** After a planning session ended and its Run completed, a new Run that adopted the Plan could not import a change. `delivery.plan-import.ts` has a handover for this. Find the case it misses: the new Run adopted the Plan with `run.update`.
4. **Sessions of a machine that is gone.** When a machine's heartbeat stops, its executions become lost within 10 minutes. When its daemon starts again, those whose process is gone become lost at once.
5. **Queued sessions that nobody will start.** An execution that is queued for 24 hours, with no live launcher and no place in a machine's queue, ends as canceled with the reason "never started".
6. **Failed today on Home.** It counts what failed. Cancelled, interrupted by the owner, and out of quota are not failures, and get their own number when they are shown at all.
7. **Active agents on Home.** It counts sessions that are running or waiting with a live process. Use the function that the live view uses, not a second rule.
8. **The orchestrator's card shows a finished Issue.** It shows the Issue of the newest live worker or session update, and not one that is done.
9. **The run context fails on `changedPaths`.** Reading an execution rollup failed with `Unrecognized key: "changedPaths"` in `runtimeConfiguration`. Stored keys that the reader does not know are ignored on reading.
10. **Notice of an ended worker.** It names the execution, Issue and Brief. In a shared folder, files that the worker did not change are not counted as its own. When they cannot be told apart, the notice says "shared folder" and gives no number.

## Constraints

- Do not commit, push, stash, switch branches, merge or start agents. The orchestrator commits after a review.
- No compatibility paths, second lists or version fields.
- Follow the testing rules in `.agents/rules/code`. Write only tests that catch a realistic mistake, and never weaken one to make it pass.
- Claude Duet and other workers change this repository at the same time. Keep each change small and local, and do not reformat or move other code.
- No change of layout, spacing or colour on Home. Only numbers, states and words.
- Clean-up jobs work in small batches, and a job that runs twice changes nothing the second time.
- Phase 7 adds the outcome `blocked` and changes when an Issue moves to In review. Do not touch either.

## Out of scope

The design of Home, and a migration of old records.

## Verification

- `vitest run` on every test file you change and the existing tests of every file you change. Run packages that do not depend on each other at the same time.
- Typecheck of each package you touch, with `NODE_OPTIONS=--max-old-space-size=4096`.
- The report has one row for each of the ten: cause, change or proof that it was repaired, and the test.
- If usage runs short, finish the one you are on, and report the rest as not started.

## Deliverables

The code, the tests and `plans/low-friction-agent-launches/reports/19-run-and-worker-states.md`, with Summary, Changes, Changed files, Verification, Deviations and Known limitations.
