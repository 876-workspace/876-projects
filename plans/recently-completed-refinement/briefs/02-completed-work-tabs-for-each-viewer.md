# Completed work tabs for each viewer

Plan: Recently completed card that leads with the work, Phase 2. Depends on Phase 1. Decisions D04, D05, D07, D10, D11, D14.

## Objective

Each viewer gets the tabs that match them: admins Everyone, Mine and their teams; members For you, Mine and their teams. Extra teams, My projects and (for members) Everyone sit in an overflow menu. Pins and the default tab are stored in `views.personal` under `home.completed`. Mine includes work closed by the viewer or by an agent run the viewer started.

## Scope

Edit only:

- `sdk/src/home-dashboard.ts` and its test, a `.changeset/*.md`
- `apps/api/src/modules/home-dashboard/home-dashboard.closed-feed.repository.ts`, `home-dashboard.service.ts` and tests in that folder
- `src/app/api/home/recently-completed/route.ts` and its test
- `src/app/(app)/_components/home-data.tsx`
- `src/features/home/recently-completed-card.tsx` and its test
- `plans/recently-completed-refinement/reports/02-completed-work-tabs-for-each-viewer.md`

Reuse, do not change: `listMyWorkTeamScope` (`apps/api/src/modules/teams/teams.service.ts`, returns `{ readable, member }` team ids for a principal), the view preference route `src/app/api/view-preferences/[resource]/route.ts`, `sdk/src/preferences/view-preferences.ts`, the view selector in `src/design-system/data/view-heading.tsx` for menu and pin patterns. Do not commit.

## Running beside Phase 1

Owner, 2026-12-24: Phases 1 and 2 run in parallel on separate branches; the orchestrator merges this branch onto Phase 1 afterwards. So:

- Do not change the row shape, grouping, attribution or row rendering; Phase 1 owns them. Touch only the scope schema, the `scopes` list, scope filters, the route, `home-data.tsx` and the card's tab row and preference handling.
- Phase 1 adds `runCreatedByUserId` and `personId` to the attributed SQL rows. If they are not there on your branch, add `run_created_by_user_id` to `closerProjection` yourself (join `projects_runs` on the closing execution's `run_id`) with the same name, so the merge is a duplicate, not a conflict.
- Keep the tab row and preference code in their own component (`src/features/home/recently-completed-tabs.tsx`) so the card file changes as little as possible.

## Current code

- `completedScopeSchema = z.enum(['everyone','projects','mine'])`. `visibility()` in the repository adds `i.assignee_user_id = :user` for `mine` and an `EXISTS projects_project_members` check for `projects`.
- `home-dashboard.service.ts` knows whether the viewer is unrestricted (`access.scope.unrestricted`) and computes `readableTeamIds` with `readableTeamIdsFor`.
- `home-data.tsx` parses `?completed=` with `completedScopeSchema`, defaulting to `everyone`. The card holds `scope` state, pushes `?completed=` and refetches through the route.
- After Phase 1 the attributed rows already carry `personId` and `runCreatedByUserId`.

## Requirements

1. Contract:

   ```ts
   export const completedScopeSchema = z.union([
     z.enum(['for-you', 'everyone', 'mine', 'projects']),
     z.templateLiteral(['team:', z.string().min(1)]),
   ])
   const completedScopeOptionSchema = z.object({ value: completedScopeSchema, label: z.string(), placement: z.enum(['tab', 'overflow']) })
   // recentlyCompletedSchema gains: scopes: z.array(completedScopeOptionSchema)
   ```

   `homeDashboardQuerySchema.completedScope` becomes optional with no static default; the server picks the default (requirement 3). If `z.templateLiteral` is not in the repo's Zod version, use `z.string().regex(/^team:[A-Za-z0-9_-]+$/)` in the union.
2. Scope filters in the repository, applied to `attributed` rows (after the closing event and execution join), not to `eligible`:
   - `mine`: `assignee_user_id = :viewer OR person_id = :viewer OR run_created_by_user_id = :viewer` (D11).
   - `team:<id>`: `team_id = :id`.
   - `projects`: today's project-member check, plus projects linked to one of the viewer's member teams through `projects_project_teams`.
   - `for-you`: `mine` OR `team_id IN (:memberTeams)` OR the `projects` condition.
   - `everyone`: no extra filter.
   Counts must use the same filtered set as rows.
3. Tab list (D04), built in the service from `access.scope.unrestricted` and `listMyWorkTeamScope`:
   - Admin: tabs Everyone, Mine, then member teams; default Everyone.
   - Member: tabs For you, Mine, then member teams; default For you.
   - The first two teams are `tab`; further teams, My projects, and Everyone for members are `overflow`.
   - Labels: "For you", "Mine", "Everyone", "My projects", team name.
4. Validation: a `team:<id>` the viewer cannot read, or `everyone` for a viewer the server does not offer it to, returns 422 from the route ("Choose a valid completed-work view."). Never trust the URL. Old `?completed=projects` links keep working.
5. Preferences (D05): the card reads `GET /api/view-preferences/home.completed` once on mount (not on every tab change) and applies it: `pinnedViewRefs` reorders and promotes tabs (refs `system:for-you`, `system:mine`, `system:everyone`, `system:projects`, `system:team-<id>`); `defaultViewRef` picks the tab when the URL has no `?completed=`. Refs the viewer cannot pick are skipped. The overflow menu offers Pin, Unpin and Set as default for each option, written back with the existing route. With no stored value the server default applies. The server-rendered first paint uses the URL or the server default; applying the stored default may refetch once.
6. Tab row: one line, horizontally scrollable on phones, never wraps; 44 px tall targets; selected tab uses today's `secondary` button variant; overflow is a menu button at the end. Tab group `role="tablist"` semantics or the existing `aria-pressed` group, whichever the view heading already uses.
7. Empty states: Mine with nothing, "Nothing of yours in the last 24 hours" and a button to the first team tab or For you; a team tab with nothing, "Nothing completed by {team} in the last 24 hours".
8. Community edition and no teams (D10): no team tabs, no hard-coded product or team names.

## Behaviour table

| Viewer | Tabs | Overflow | Opens on |
| --- | --- | --- | --- |
| Admin, no teams | Everyone, Mine | My projects | Everyone |
| Member on teams A and B | For you, Mine, A, B | My projects, Everyone | For you |
| Member on teams A, B, C | For you, Mine, A, B | C, My projects, Everyone | For you |
| Member, no team | For you, Mine | My projects, Everyone | For you |
| Member pinned team B first, default B | B, For you, Mine, A | … | B |
| Forged `?completed=team:xyz` | — | — | 422 from the route; page falls back to default |
| Old `?completed=projects` link | — | — | My projects selected |
| Agent closed an unassigned issue from a Run the viewer started | appears in Mine | | |

## Constraints

No new storage, no new polling, no new dependencies. Keep the existing refetch-on-change behaviour with old rows visible while loading.

## Verification

Run only the home-dashboard API module tests, the route test, the SDK home-dashboard test and `pnpm vitest run src/features/home`. Add tests for each behaviour table row (admin, member on two teams, member with three teams, member with none, forged team id, old `projects` link, the wider Mine) and a leak test: a team tab for a readable team never includes issues from an unreadable project.

## Out of scope

Organization locks on tabs, a settings panel, goal and release rows.

## Deliverables

The code above and `plans/recently-completed-refinement/reports/02-completed-work-tabs-for-each-viewer.md` with Summary, Changes, Changed files, Verification, Deviations and Known limitations.
