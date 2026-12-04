# Next Issue suggestions from dependency data

Issue: PROJ-317 · Plan: Projects statistics and insights, Phase 13 · Status: final (typecheck not run)

## Summary

The project overview, the Goal overview and My Work now show an "Unblocks the most work" tile. Orchestrators can read the same list from `GET /v1/organizations/:organizationId/suggestions/next-issues` or `projects.suggestions.nextIssues`. The endpoint only reads.

## Changes

- **API:** new `apps/api/src/modules/suggestions/` module. One recursive query walks open `blocks` relations within the scope and the caller's access, with a depth cap of 10. The service counts, ranks (unblocked count, priority, age) and groups circular dependencies.
- **Access:** the route needs the `issues` module. A session also needs `issues.view` and may ask only for its own `user` scope. A Project outside the caller's access is refused.
- **SDK:** contract in `sdk/src/suggestions.ts` (exported from `@876/projects/contracts`) and resource `projects.suggestions.nextIssues`.
- **Web:** `NextIssuesTile` and `loadNextIssues`, placed below Needs attention on the project and Goal overviews and above "Assigned to me" on My Work. `InsightList` rows take an optional `tooltip`.

## Changed files

New:

- `apps/api/src/modules/suggestions/` (`index.ts`, `suggestions.{routes,schemas,controller,service,repository}.ts`, three test files)
- `sdk/src/suggestions.ts`, `sdk/src/resources/suggestions.ts`, `sdk/src/resources/suggestions.test.ts`
- `src/design-system/insights/insight-list-tooltip-link.tsx`
- `src/features/projects/components/next-issues-tile.tsx` and its test
- `src/features/projects/load-next-issues.ts` and its test

Edited:

- `apps/api/src/http/routes.ts`
- `sdk/src/client.ts`, `sdk/src/client.test.ts`, `sdk/src/contracts.ts`
- `src/lib/clients/projects.ts`
- `src/design-system/insights/insight-list.tsx`
- `src/features/projects/overview/project-overview.tsx` and its test
- `src/features/projects/components/my-work-sections.tsx` and its test
- `src/app/(app)/my-work/page.tsx`
- `src/app/(app)/projects/[projectId]/_components/project-detail-data.tsx` and its test
- `src/app/(app)/goals/[goalId]/_components/goal-detail.tsx` and its test, `goal-detail-data.tsx`

## Verification

Tests ran with `node_modules/.bin/vitest run --config zz-wt.vitest.config.ts … --maxWorkers=1` (the worktree configs already present).

| Check | Result |
| --- | --- |
| API: `src/modules/suggestions`, `src/http/__tests__/review-11-route-access.test.ts` | observed: 4 files, 32 tests passed |
| API: `src/modules/__tests__/module-boundaries.test.ts` | observed: 1 failure, offenders are only in `agent-sessions` and `issue-claims` (not edited here) |
| SDK: `resources/suggestions.test.ts`, `boundaries.test.ts` | observed: passed |
| SDK: `client.test.ts` | observed: passed after adding `suggestions` to the expected resource list |
| Web: tile, loader, overview, My Work, Goal detail, project loader, `design-system` | observed: 388 passed, 1 failed (`ds-table-hover.test.tsx`, "expected app router to be mounted" in `DataTable`, not edited here) |
| Recursive SQL on an in-memory Postgres (PGlite), temporary script, since removed | observed: five scenarios gave the expected counts, readiness, scope and access limits and cycle. The script itself then hit Vitest's 5 s timeout, after all output was printed |
| Prettier on changed files | observed: formatted |
| `pnpm --filter @876/projects typecheck` | not run (Brief: the orchestrator runs it) |
| `pnpm --filter @876/projects-api typecheck` | not run (same) |
| Web `tsc --noEmit` | not run (same) |
| Lint | not run (same) |
| Browser check of the tile | not run |

## Deviations

- Readiness uses the `issues-blocked` definition, so an open dependency predecessor also keeps an Issue back. Counts follow `blocks` relations only, as the Brief says.
- The tile also names circular dependencies (up to three), so an empty list does not hide a loop.
- `projectKey` is `null` for a workspace Issue with no Project.
- `limit` defaults to 5 and is capped at 20.
- `chain` lists the unblocked Issues nearest first. It is not a single dependency path.
- The 876 MCP tools (`projects_context`, `execution.report`, `projects_session`) were not available in the worker session, so the Brief was read from the file and no Execution Report was filed in 876.

## Known limitations

- A circular dependency longer than 10 relations is not reported, and work more than 10 relations away is not counted.
- Counts for project and Goal scopes include only Issues inside that scope.
- A loop downstream of a ready Issue counts each of its Issues once, although resolving that Issue alone will not free them.
- The committed tests check the query text and the ranking. They do not execute the SQL, because the repository has no in-memory database dependency.
