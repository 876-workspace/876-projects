# Goal of another project in the answer report

## Summary

Complete. Creating or updating an Issue with a Goal that exists in another project now returns `projects/goal-in-another-project` with HTTP 422 and the message "This Goal belongs to another project. Choose a Goal of the Issue's own project, or leave it out." An unknown Goal keeps `projects/goal-not-found` with HTTP 404.

## Changes

- Added `projects/goal-in-another-project` beside `projects/goal-not-found` in `PROJECTS_ERRORS`, with status 422 and the required message.
- Split the combined Goal check in `create` and `updateWithoutOutbound`: a missing Goal returns `projects/goal-not-found`; a Goal whose project differs from the Issue's target project returns `projects/goal-in-another-project`. The transaction check in `lockLiveGoal` is unchanged.
- Added regression coverage for create with another-project Goal, create with an unknown Goal, and update with another-project Goal without changing the Issue or starting a transaction. Updated the existing bulk-link expectation to the new code.
- Checked for an exhaustive error-code list or API-description test; none exists. `src/http` does not enumerate `PROJECTS_ERRORS`, and the checked-in OpenAPI fixture covers integration endpoints only.

## Changed files

- `apps/api/src/http/errors.ts`: added the new error code and 422 definition.
- `apps/api/src/modules/issues/issues.service.ts`: split the create and update Goal checks.
- `apps/api/src/modules/issues/__tests__/issues.test.ts`: added and updated regression coverage.

## How it works now

`create` and `updateWithoutOutbound` resolve `goalId` within the tenant. When resolution returns nothing, they return `projects/goal-not-found` (404). When it returns a Goal whose `projectId` does not match the Issue's target project, they return `projects/goal-in-another-project` (422). Update rejects before calling `repository.transaction`, so the Issue, events and related state stay unchanged. The transactional `lockLiveGoal` guard stays as it was.

## Verification

| Check | Result | Observation |
| --- | --- | --- |
| Before fix: `pnpm --filter @876/projects-api exec vitest run src/modules/issues/__tests__/issues.test.ts --maxWorkers=2` | Failed | Observed exit 1: 2 failed, 140 passed. Both new another-project Goal tests received `projects/goal-not-found`. |
| After implementation, before updating the existing bulk-link expectation: same command | Failed | Observed exit 1: 1 failed, 141 passed. The existing bulk-link test still expected `projects/goal-not-found`. |
| After final edits: same command | Passed | Observed exit 0: 1 file passed, 142 passed. |
| Brief: `pnpm --filter @876/projects-api exec vitest run src/modules/issues src/http --maxWorkers=2` | Passed | Observed exit 0: 43 test files passed, 7 skipped (50); 532 tests passed, 47 skipped (579); 101.85s. |
| `pnpm --filter @876/projects-api exec eslint --config eslint.config.mjs src/http/errors.ts src/modules/issues/issues.service.ts src/modules/issues/__tests__/issues.test.ts` | Passed | Observed exit 0 with the existing "Pages directory cannot be found" warning. |
| Typecheck | Not run | The Brief names no typecheck; the orchestrator runs the lane typecheck. |
| Full test suite and build | Not run | Worker rules forbid them. |

## Deviations

- 876 `projects_workflow` `docs.check` was refused with `auth/forbidden-capability`: the delegated credential lacks `documentation.read` for project `PROJ`. The predicted requirements (`module:apps/api/seed-service-apps-api` and `error:apps/api/seed-service-apps-api`) remain unresolved on the Run for the orchestrator or a successor. The code change stays within the Brief's scope.

## Known limitations

- The partial Next.js status table in `src/app/api/_lib/error-status.ts` does not map the new code and falls back to 400. That adapter file is outside the Brief's scope.

## Follow-up actions

- Orchestrator: resolve the 876 documentation requirements if required, run the lane typecheck, and decide whether the browser adapter's partial status table should map the new code to 422.
