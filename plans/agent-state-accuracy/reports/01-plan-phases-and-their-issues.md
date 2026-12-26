# Plan phases and their Issues

Result: completed, with the limitations below. Issues: PROJ-1438, PROJ-1437. Not committed.

## Summary

A plan phase now keeps the Issue its plan names, also from another project, when the importer may read it. A phase whose Issues are closed, with at least one Done, is completed with its Briefs and Run step, both when the last Issue closes and at import.

## Cause

- PROJ-1437: `resolvePhaseIssues` kept an Issue only when `resolved.data?.projectId === projectId` (`apps/api/src/modules/delivery/delivery.plan-import.ts:602` before this change). The phase had no link, so its worker took the Issue of the whole plan. `validateIssueLinks` in `plans/plan-phases.service.ts` refused such a link too.
- PROJ-1438: a phase was completed only through its Briefs (`cascadeBriefTerminal`, `delivery.status-cascade.ts:269`), which followed a final report (`cascadeExecutionReportFinal`, `:397`). Closing an Issue changed no phase.

## Changes

In `apps/api/src/modules`:

- `delivery/delivery.plan-import.ts`: links a readable Issue of any project. An unreadable and a missing Issue give the same problem line. Applies the completion rule after all Briefs and reports are written.
- `delivery/delivery.status-cascade.ts`: `cascadePhaseIssuesClosed` and its wrappers. Completing a Run step now has one function, shared with the Brief cascade.

Outside the Brief's Scope:

- `plans/plan-phases.service.ts`: accepts checked Issues from other projects. Replacing a phase's links may keep the ones it already holds.
- `delivery/delivery.run-auto-close.ts`: `closeRunsForIssuesSafely` completes phases first, then closes Runs.
- `delivery/delivery.controller.ts`, `delivery/delivery.run-finalize.ts`, `workflows/workflows.controller.ts`: pass the importer's read check (`canReadIssueForRequest`).
- `delivery/delivery.execution-service.ts`: an explicit launch may name an Issue of its Brief's phase from another project.
- `agent-sessions/agent-session.service.ts`: a session's todo list may name its own assigned Issue from another project.
- Tests: new `delivery/__tests__/delivery.phase-issues.integration.test.ts`, listed in `vitest.delivery-db.config.ts`; expectations or mocks updated in three test files.

`issues/issues.service.ts` and `run-tasks` needed no change.

## Decisions made

- "Run task" in requirement 4 is the phase's Run step. Phases have no `RunTask` records.
- "Closed" means `completedAt` or `canceledAt`, the same test the Run auto-close uses.
- A failed Brief keeps its ending when its phase is completed (added in review).
- A phase already `done` or `canceled` is left alone, so a follow-up Brief added to a done phase is not completed by old Issues.
- The read check also applies to Issues of the plan's own project.
- Without a read check (a direct service call), only the plan's project links.

## Checks

| Command (in `apps/api`) | Result |
| --- | --- |
| `vitest run` of the new test and `delivery.run-auto-close.integration.test.ts`, temporary config, scratch database on 127.0.0.1:55439 | 8 of 8 passed |
| `vitest run` of 14 related unit test files | 333 of 336 passed; the 3 failures were old expectations, then updated |
| The changed unit test files after those updates | plan import 86 of 86, run attribution 7 of 7, run finalize 34 of 34 |
| `pnpm run typecheck` | exit 0 |
| `eslint` on changed files | 1 error at `delivery.run-finalize.ts:150`, present before at line 146; 12 warnings |
| `prettier --check` on changed files | 3 files were unformatted before and were left so |

Some tests, two in `plan-phases` among them, timed out at the default timeout and passed with `--testTimeout=90000`.

## Not run

- `eight76 check --changed`: the launch prompt asks for it and `guidance/01-worker-rules.md` forbids it; the worker rules were followed.
- The full suite, a build, `pnpm test:delivery-db` (it needs port 55438).

## Known limitations

- A plain worker's token still cannot read, comment on or move an Issue in another project (`software/project-access.ts`, delegated project bound; `delivery.worker-authorization.ts`). The launch claims the Issue and moves it to In progress, but the worker's own later calls on it are refused. Widening this changes a permission boundary and needs a decision.
- A launch does not check that the launcher may read a phase's Issue in another project; only the importer is checked.
- Anyone who can read the plan sees the key and title of a linked Issue from a project they may not read.
- A phase whose worker ends without a completed report, after its Issues closed, stays open until the plan is imported again.
- Phases already stuck are not rewritten. Importing the plan again completes them, unless the plan is already completed.
- Linking an already closed Issue through the phase API, or removing a link, does not complete the phase by itself.
