# Group Recently completed by closer and project over 24 hours

## Summary

The feed now returns one row per closer, model, harness and project, built from the same 24-hour set of closes as the counts. A move between two completed states, or two canceled states, keeps the existing time, and completed to completed writes no `closed` event. Nothing is committed.

- **Rollup:** groups with a `Map`, counts each issue once, ignores input order and takes five rows after grouping. The 60-minute rule is gone.
- **Query:** one attributed `day` set, `completed_at > now - 86400`. The 200-row preview is gone.
- **Completion time:** `issueLifecycle` takes the current category and timestamps. It keeps a time only when the current category equals the target one. This goes beyond the Brief's "timestamps only", because GitHub sync and imports change status without clearing the timestamps.
- **Card:** group rows are keyed by closer and project. The empty title is "No recently closed issues".

## Changed files

- `apps/api/src/modules/home-dashboard/`: `home-dashboard.closed-feed.ts`, `home-dashboard.closed-feed.repository.ts`, `home-dashboard.closed-feed.test.ts`, `home-dashboard.closed-feed.repository.test.ts` (new)
- `apps/api/src/modules/issues/`: `issue-lifecycle.ts`, `issues.service.ts`, `issue-links.service.ts`, and the tests `issue-lifecycle.test.ts`, `issues.test.ts`, `issue-links.test.ts`
- `apps/api/src/modules/work-structure/`: `team-workflow.repository.ts`, `__tests__/team-workflow.service.test.ts`
- `src/features/home/`: `recently-completed-card.tsx`, `recently-completed-card.test.tsx`, `home-dashboard.test.tsx` (old empty title)

## Verification

| Check | Result | Observed |
| --- | --- | --- |
| `cd apps/api && pnpm generate` | Passed | Yes |
| `cd apps/api && pnpm exec vitest run src/modules/home-dashboard` plus the lifecycle, issues, issue links and team workflow test files | 304 passed, 2 failed | Yes |
| The 2 failures (`planned dependency conflict`, strict and advisory) with the original `issues.service.ts` and `issue-lifecycle.ts` | Both fail the same way: no database server at `127.0.0.1:1` | Yes |
| `pnpm exec vitest run --config vitest.config.ts src/features/home` | 17 passed | Yes |
| `cd apps/api && pnpm exec tsc --noEmit` | Did not finish: out of memory at the default and 4608 MB heap, killed at 5120 MB | No result |
| `tsc -p` on a temporary config listing only the changed API files and their imports | 2 errors, both in unchanged files (`http/shared-cache.ts`, `providers/hosted-package.ts`); none in changed files | Yes |
| `eslint` on changed files | 3 `no-explicit-any` errors on unchanged mock lines in `team-workflow.service.test.ts` | Yes |
| `git diff --check` | Passed | Yes |
| Full web typecheck | Left to the orchestrator | Not run |
| Feed SQL against real data | Left to the orchestrator; only the generated SQL text and values are tested | Not run |

Prettier was applied only to changed files that were already formatted. Files that were unformatted before this change were left alone.

## Left open

- Run the full API typecheck on a machine with more memory, or rely on CI.
- GitHub sync and imports (`updateIssueForIntegration`) set status without setting or clearing `completed_at`. An issue closed that way does not get a new completion time, so the feed can miss it. This predates the change and is outside the Brief.
