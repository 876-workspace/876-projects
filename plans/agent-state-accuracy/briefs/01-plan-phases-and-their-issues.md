# Plan phases and their Issues

Issues: PROJ-1438, PROJ-1437. Report: `reports/01-plan-phases-and-their-issues.md`

## Objective

A phase keeps the Issue its plan names, also in another project, and is completed when its Issues are Done. Follow D01 and `guidance/01-worker-rules.md`.

## Scope

- `apps/api/src/modules/delivery/delivery.plan-import.ts`
- `apps/api/src/modules/delivery/delivery.status-cascade.ts`
- `apps/api/src/modules/issues/issues.service.ts`
- `apps/api/src/modules/run-tasks`

## Today

- `resolvePhaseIssues` in `delivery.plan-import.ts` (near line 583) drops an Issue whose `projectId` is not the plan's and adds the problem "The Issue belongs to another Project." The worker of that phase then shows and claims the Issue of the whole plan.
- Statuses follow a final report (`cascadeExecutionReportFinal`). When an Issue becomes Done without one, the phase stays planned and its Brief ready. The same happens when an Issue was already Done at import.

## Requirements

1. `resolvePhaseIssues` links an Issue of any project in the same organization. The person or agent importing must be allowed to read it: use the check other cross-project links use. An Issue they may not read, or that does not exist, stays a problem line that does not reveal which of the two it is.
2. The Issue of the whole plan (`input.issue`, near line 826) must still belong to the plan's project.
3. Follow every reader of a phase's `issueIds`. A worker launched on such a phase shows the phase's Issue, claims it, and moves it to In progress. The Run stays in the plan's project. Look for joins and filters that compare the Issue's project with the Run's.
4. When the last open Issue of a phase becomes Done, the phase, its Run task and its Brief are completed. A Canceled Issue counts as closed, but a phase whose Issues are all Canceled is not completed.
5. An import applies the same rule to a phase whose Issues are already closed. Importing twice changes nothing the second time.
6. A phase with a running worker is not completed by its Issue. The worker's final report settles it.
7. Reopening an Issue does not reopen the phase.

## Cases to test

| Case | Result |
| --- | --- |
| Phase names an Issue of another project the importer may read | Linked, no problem line |
| The same, not readable | Problem line, not linked |
| Two Issues, one Done | Phase stays planned |
| Second one Done | Phase and Brief completed |
| Import with all Issues already Done | Completed at import, unchanged at the next |
| Issue Done while a worker runs | Phase stays in progress |

## Verification

The changed tests, and the typecheck of `apps/api`.
