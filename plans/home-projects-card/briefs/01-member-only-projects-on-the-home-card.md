# Member-only projects on the Home card

Issue: PROJ-660 · Plan: Home projects card limited to the user's own projects, Phase 1 · Worker: Neon high

## Objective

The Home projects card lists at most five projects, all of which the signed-in user is a member of, ordered as today. A user with no memberships sees the existing empty state.

## Where you work

The worktree your launcher gave you, branch `feat/home-projects-card`. Edit `apps/api/src/modules/home-dashboard/`, `apps/api/src/modules/projects/` (only to add a membership filter), `sdk/src/home-dashboard.ts` and `sdk/src/resources/home-dashboard.ts` only if the contract needs it, `src/features/home/home-dashboard.tsx` only if needed, their tests, and the report file. Do not commit.

## Current code

- `apps/api/src/modules/home-dashboard/home-dashboard.service.ts` calls `listProjects(organizationId, { limit: PROJECT_LIMIT }, access.actor)` (about line 104), then filters out `completed` and `canceled` after the fetch (about line 130). Because the cap is applied before that filter, the card can show fewer than five even when more qualify.
- `listProjects` is `apps/api/src/modules/projects/projects.service.ts` `list()` (line 335); it takes `ListProjectsQuery` and hides projects through `hiddenProjectIds`.
- Membership is the `ProjectMember` table (`prisma.projectMember`, used in `project-portfolio.service.ts` and `project-overview.service.ts`). Read how those match a user (user id or membership id) before writing the filter.
- The web card is `ActiveProjects` in `src/features/home/home-dashboard.tsx`; `PROJECT_LIMIT = 5` is also there and slices again.

## Target shape

1. Add a `memberUserId` option to the project list query and repository options, filtering to projects that have a `ProjectMember` for that user. Reuse the existing member-matching code; add no new table.
2. In the Home service, pass the signed-in user's id and exclude completed and canceled projects in the query when the repository supports a status filter, so the limit of five applies after filtering. If it does not, fetch a larger page and slice to five after filtering.
3. Keep the order the web card uses (most active runs, then most recently updated).
4. If the projects module is off, behaviour is unchanged.

## Behaviour table

| User memberships | Result |
| --- | --- |
| 8 open projects, member of 7 | 5 shown, all member projects |
| member of 3 open, 2 completed | 3 shown |
| member of none | empty state |
| not a member of a project with many active runs | not shown |

## Tests

Service tests for each row. Run only the home-dashboard and projects module tests you touched and the Home component test (`src/features/home`). Do not run the whole suite or a repository-wide typecheck.

## Out of scope

Other Home cards, the Projects page, deploying.

## Report

Write `plans/home-projects-card/reports/01-member-only-projects-on-the-home-card.md` with Summary, Changes, Changed files, Verification, Deviations and Known limitations.
