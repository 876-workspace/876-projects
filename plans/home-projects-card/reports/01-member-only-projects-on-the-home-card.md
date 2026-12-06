# Member-only projects on the Home card

## Summary

Limited the Home dashboard projects query to projects where the signed-in user has a `ProjectMember` roster entry, capped at five open projects after filtering out `completed` and `canceled` projects. Existing Home card ordering (most active runs, then most recently updated), empty state for users with no memberships, and behavior when the `projects` module is disabled are preserved.

## Changes

- **Projects module membership filter** (`apps/api/src/modules/projects/`):
  - Added optional `memberUserId` to `listProjectsQuerySchema` (`apps/api/src/modules/projects/projects.schemas.ts`).
  - Added optional `memberUserId` and `memberMembershipId` to `ListProjectsOptions`, `CountProjectsOptions`, and `buildWhereClause` in `apps/api/src/modules/projects/projects.repository.ts`, reusing `rosterPersonWhere` from `project-roster.ts` to filter by `members: { some: { tenantId, OR: memberKeys } }`.
  - Updated `projects.service.ts` `list()` to forward `query.memberUserId` (and `actor.membershipId` when the actor's user/attested user matches `query.memberUserId`) to both `repository.list` and `repository.count`, keeping `hiddenProjectIds` intact.
- **Home dashboard service** (`apps/api/src/modules/home-dashboard/home-dashboard.service.ts`):
  - Resolved `memberUserId` from `access.actor?.userId ?? access.actor?.attestedUserId ?? query.assigneeUserId`.
  - Passed `{ limit: PROJECT_FETCH_LIMIT, memberUserId }` (`PROJECT_FETCH_LIMIT = 100`) to `listProjects`, because `projects.repository.ts` only supports single-status equality filtering rather than excluding multiple statuses.
  - Filtered out `completed` and `canceled` projects, sorted by `updatedAt` descending, and capped the returned list at `HOME_PROJECT_LIMIT = 5` (down from 8).
  - Kept behavior unchanged when the `projects` module is off.
- **Tests**:
  - Added `apps/api/src/modules/projects/__tests__/projects.repository.test.ts` covering `buildWhereClause`, `list`, and `count` with no filter, `memberUserId`, and `memberUserId` + `memberMembershipId`.
  - Extended `apps/api/src/modules/projects/__tests__/projects.test.ts` to cover schema parsing and `service.list` forwarding of `memberUserId` and matching actor `membershipId`.
  - Extended `apps/api/src/modules/home-dashboard/home-dashboard.service.test.ts` with tests for each row of the behaviour table (7 of 8 open projects capped at 5; 3 open + completed/canceled returning 3; 0 memberships returning empty; non-member busy project excluded with signed-in actor precedence).
  - Extended `src/features/home/home-dashboard.test.tsx` to cover the Projects card empty state, cap of 5, ordering by active runs then `updatedAt`, and exclusion of non-member projects with active runs.

## Changed files

- `apps/api/src/modules/projects/projects.schemas.ts`
- `apps/api/src/modules/projects/projects.repository.ts`
- `apps/api/src/modules/projects/projects.service.ts`
- `apps/api/src/modules/projects/__tests__/projects.test.ts`
- `apps/api/src/modules/projects/__tests__/projects.repository.test.ts`
- `apps/api/src/modules/home-dashboard/home-dashboard.service.ts`
- `apps/api/src/modules/home-dashboard/home-dashboard.service.test.ts`
- `src/features/home/home-dashboard.test.tsx`
- `plans/home-projects-card/reports/01-member-only-projects-on-the-home-card.md`

## Verification

| Check | Command | Result | Status |
| --- | --- | --- | --- |
| Prisma client generate (fresh worktree setup) | `pnpm --filter @876/projects-api generate` | Passed (exit 0) | observed |
| Home dashboard & projects unit tests | `pnpm --filter @876/projects-api exec vitest run --config vitest.config.ts --maxWorkers=1 src/modules/home-dashboard/home-dashboard.service.test.ts src/modules/projects/__tests__/projects.test.ts src/modules/projects/__tests__/projects.repository.test.ts` | Passed (3 files, 36 tests) | observed |
| Remaining touched module unit tests | `pnpm --filter @876/projects-api exec vitest run --config vitest.config.ts --maxWorkers=1 src/modules/home-dashboard/home-dashboard.recent-work.test.ts src/modules/projects/__tests__/projects.routes.test.ts` | Passed (2 files, 14 tests) | observed |
| Home dashboard component tests | `pnpm exec vitest run --config vitest.config.ts --maxWorkers=1 src/features/home/home-dashboard.test.tsx` | Passed (1 file, 11 tests) | observed |
| ESLint on changed API files | `pnpm --filter @876/projects-api exec eslint --config eslint.config.mjs src/modules/home-dashboard/home-dashboard.service.ts src/modules/home-dashboard/home-dashboard.service.test.ts src/modules/projects/projects.schemas.ts src/modules/projects/projects.repository.ts src/modules/projects/projects.service.ts src/modules/projects/__tests__/projects.test.ts src/modules/projects/__tests__/projects.repository.test.ts` | Passed (exit 0) | observed |
| ESLint on changed web test file | `pnpm exec eslint src/features/home/home-dashboard.test.tsx` | Passed (exit 0) | observed |
| Full test suite / repo-wide typecheck | — | — | not run (explicitly excluded by Brief) |

## Deviations

- No changes were required in `sdk/src/home-dashboard.ts`, `sdk/src/resources/home-dashboard.ts`, or `src/features/home/home-dashboard.tsx`: the contract already accepts `assigneeUserId` (and the API resolves the signed-in actor via `attachOrganizationProjectScope()`), and `ActiveProjects` already sorts by active runs then `updatedAt`, slices to `PROJECT_LIMIT = 5`, and renders the empty state when `projects` is empty.
- `projects.repository.ts` only supports single-status equality filtering (`status?: string`), and scope limited edits in `apps/api/src/modules/projects/` to adding the membership filter; per Target shape item 2, `home-dashboard.service.ts` fetches a page of 100 member projects and slices to 5 after filtering out `completed` and `canceled` statuses.

## Known limitations

- If a user is a member of more than 100 projects, only the 100 most recently created member projects are fetched before filtering out `completed`/`canceled` and sorting by `updatedAt`.
- Because `home-dashboard.service.ts` slices to 5 by `updatedAt` before the web client combines projects with separately fetched live `agentSessions`, a member project with active runs that is outside the user's 5 most recently updated open projects will not be included in the Home card payload.
- 876 Projects `docs.check` workflow returned an authorization error (`You may not check docs: project is outside the authorized scope`) when invoked with `project: "PROJ"` under the delegated credential; `projects_context` reported no existing documentation pages and no predicted docs requirements for the changed paths (`docs gate: off`).
