# Keep the Run creator as launcher for ordinary sessions

## Objective
Correct the uncommitted #221 change in `apps/api/src/modules/software/project-access.ts` (see `git diff` and `reports/01-session-project-scope-report.md`).

## Problem
In `resolveAgentLauncher`, a non-delegated session without `x-actor-user-id` or membership is now denied (`deniedLauncher()`). The MCP and SDK send `x-actor-user-id` only on a few resources, so ordinary agent sessions would lose all access after release.

## Requirements
1. When `scopeToRunProject` is false, keep `delegatedProjectId` null (project-wide access) but fall back to `execution.run.createdByUserId` as the launcher when no launcher header is sent. Deny only when there is neither a header nor a Run creator.
2. Update `review-11-core-access.test.ts`: a session with no launcher header resolves to the Run creator and sees every project that person can access; a session whose Run has no creator and no header is denied.
3. Run the same scoped tests as the first report through `eight76 heavy --class test -- … --maxWorkers=1`.

## Constraints
Don't commit or switch branches. Touch only those two files and the report.

## Deliverables
Append a "Correction" section to `reports/01-session-project-scope-report.md` with the verification table. Then exit.
