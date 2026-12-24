# Work-first rows grouped by goal or project

Plan: Recently completed card that leads with the work, Phase 1. Decisions D01, D02, D03, D07, D09, D14.

## Objective

The Home Recently completed card shows rows that lead with the completed work, grouped by goal, else project, else issue, with the project mark in place of the tick, contributors and team on the right, time and model on the left, and no harness mark. One project and model under two harnesses gives one row, not two.

## Scope

Edit only:

- `apps/api/src/modules/home-dashboard/home-dashboard.closed-feed.ts`, `home-dashboard.closed-feed.repository.ts`, `home-dashboard.closed-feed-actors.ts`, `home-dashboard.service.ts` and their tests in the same folder
- `sdk/src/home-dashboard.ts`, `sdk/src/resources/home-dashboard.test.ts` if it covers the schema, one new `.changeset/*.md`
- `src/features/home/recently-completed-card.tsx`, a new `src/features/home/recently-completed-row.tsx`, `src/features/home/home-dashboard.test.tsx` (or the card's existing test), `src/app/(app)/_components/home-data.tsx` only for the empty fallback shape
- `plans/recently-completed-refinement/reports/01-work-first-rows-grouped-by-goal-or-project.md`

Do not commit. Do not touch tabs or scopes (Phase 2) or goal and release rows (Phase 3).

## Current code

- `home-dashboard.closed-feed.repository.ts` `readClosedFeed` runs one SQL snapshot: `eligible` issues (completed state, `completed_at` set, visibility), `day` (last 86400 s), `attributed` via `closerProjection` (newest `closed` event; execution by actor id, or for `run-finalize` a completed execution assigned to the issue or its Run's issue; launch provenance), then counts and a JSON array of every issue in the window. It selects `i.id, tenant_id, identifier, title, completed_at, project_id` only; no `goal_id` or `team_id`. The project JSON has `id, key, name`, no identity.
- `home-dashboard.closed-feed.ts` `rollUpClosedIssues` groups by `actorKey(actor)` (person id, or model key plus harness key) and project id, slices to five rows. This is the twin-row cause.
- `home-dashboard.service.ts` `loadClosedFeed` resolves people with one `client.users.retrieve` call per person (`loadClosingPeople`), models with `resolveClosingModel`, then calls `rollUpClosedIssues`.
- `sdk/src/home-dashboard.ts` `recentlyCompletedSchema`: rows have `kind: 'issue' | 'group'`, `actor` (person or agent with model and harness), `project {id,key,name}`, `completedAt`, `count`, `issues` (all of them).
- `recently-completed-card.tsx`: `ClosedRow` renders `CheckCircle2`, title or "{who} closed {n} issues in {project}", `ActorMark` (avatar, or `ModelName` with `HarnessMark` as `afterIcon`), and the time on the upper right. Count line "{total} closed in the last 24 hours · {agents} by agents".
- Reusable parts: `ProjectMark` (`src/features/projects/project-mark.tsx`, props `name`, `identity`), `AvatarGroup`, `AvatarGroupCount`, `Avatar` (`src/design-system/primitives/avatar.tsx`), `ModelName` (`src/ai/catalog/model-name`), `projectIdentitySchema` (`sdk/src/project-identity.ts`).

## Target contract

```ts
const attributionSchema = z.object({
  people: z.array(homeCloserPersonSchema).max(3),
  peopleCount: count,
  models: z.array(homeCloserCatalogEntitySchema).max(3),
  modelCount: count,
  team: z.object({ id: z.string(), name: z.string(), icon: z.string().nullable(), color: z.string().nullable() }).nullable(),
  teamCount: count,
})
const completedProjectSchema = z.object({ id: z.string(), key: z.string(), name: z.string(), identity: projectIdentitySchema.optional() })
const goalRefSchema = z.object({ id: z.string(), key: z.string(), name: z.string() })
const rowBase = { key: z.string(), project: completedProjectSchema.nullable(), completedAt: count, attribution: attributionSchema }

export const completedRowSchema = z.discriminatedUnion('type', [
  z.object({ ...rowBase, type: z.literal('issue'), issue: closedIssueSchema }),
  z.object({ ...rowBase, type: z.literal('rollup'), goal: goalRefSchema.nullable(), count, issues: z.array(closedIssueSchema).min(3).max(10) }),
])
// recentlyCompletedSchema: windowSeconds 86400, scope, counts { issues, agents, people }, rows: completedRowSchema[] max 5
```

`counts.total` is renamed `counts.issues`. Keep `completedScopeSchema` unchanged in this phase. Add a changeset (`@876/projects` minor) describing the new row shape.

## Requirements

1. SQL: select `i.goal_id`, `i.team_id` and `i.assignee_user_id` in `eligible`. Return `goal {id,key,name}` (join `projects_goals`, not deleted), `team {id,name,icon,color}` (join `projects_teams`), and the project identity fields that `projectIdentitySchema` needs (read how `listProjects` builds `identity` and reuse that mapper in TypeScript, not SQL, if simpler). Return `runCreatedByUserId` from the closing execution's Run (`projects_runs.created_by_user_id`).
2. Closer fallback (D09): in `closerProjection`, when the close is `system`/`run-finalize` and no execution matched, take the newest `projects_issue_events` row for the issue with `actor_type = 'agent'`, `created_at <= i.completed_at`, and use its `actor_id` as the execution id. Add a repository test with a CORE-181-shaped fixture (finalize close; agent `status-changed` event earlier; execution assigned to another issue) that now yields a model.
3. Grouping (D01) in a pure function `rollUpCompletedIssues(closes)`: key `goal:<id>`, else `project:<id>`, else `issue:<id>`; dedupe by issue id newest first (keep today's tie-break `compareNewest`); groups of 1 or 2 become `issue` rows; 3 or more become one `rollup` row with `count` = group size and `issues` = newest 10. Sort rows by newest `completedAt`, then key; return at most 5. Row `key` is the group key for rollups and `issue:<id>` for issue rows.
4. Attribution (D03) per row, built from the group's closes:
   - `people`: distinct closing persons, then distinct `runCreatedByUserId`, newest first, resolved to name and avatar; first 3; `peopleCount` is the distinct total.
   - `models`: distinct resolved models newest first; first 3; `modelCount` total. Harness is not returned in attribution.
   - `team`: the single team when all closes share one; `teamCount` distinct non-null teams.
5. People lookup: collect every person id for the whole feed first and resolve them in one batch. If the platform client has a list or batch read by ids, use it; otherwise keep `users.retrieve` but call it once per distinct id across the feed (not per row). Unresolved people are omitted, never shown as ids.
6. Card (D02): split the row into `recently-completed-row.tsx`. Layout per row:
   - Leading 20 px mark: `ProjectMark` with the project's name and identity; no project, a neutral issue icon. No `CheckCircle2`.
   - Line 1: issue row, issue title link (two-line clamp). Rollup with goal: goal name as a disclosure button. Rollup without goal: "{count} issues completed in {project.name}" as the disclosure button.
   - Line 2: issue row, `{identifier} · {project.name}`. Rollup: `Including "{issues[0].title}"` plus ` + {count-1} more`, one line, truncated.
   - Line 3: a flex row. Left (`shrink-0` time, then `min-w-0` model): relative time, then `ModelName` with `size={14}`, `showEffort={false}`, no `afterIcon`, plus ` +{modelCount-1}` when more than one. Right (`min-w-0 justify-end`): `ContributorStack` (wraps `AvatarGroup` with up to three 18 px avatars and `AvatarGroupCount` "+N"; accessible name "Raheem McDonald and 2 others"), or a team mark (initial on the team colour) when there are no people; then the label, `truncate`: `{teamCount} teams`, else team name, else first person's name. The right label truncates before the left side shrinks; the meta line never wraps.
   - Expanded rollup: list the issues (title link and key); when `count > issues.length`, a final link "View all {count}" to `/issues?status=completed&project={key}` (or `&goal={key}` when the Issues list supports a goal filter; check `src/app/(app)/issues` search params and use what exists).
7. Count line: "{issues} issues completed in the last 24 hours"; zero, "Nothing completed in the last 24 hours". No "by agents".
8. Footer: remove See all from the header; add "View completed activity" as a link at the bottom of the card to the current destination (`/issues?status=completed`).
9. Remove `ActorMark`, the `HarnessMark` and `resolveAiIdentity` imports from the card, and the old `rowKey`. Rename "closed" to "completed" in card copy and the empty state ("Nothing completed yet").

## Behaviour table

| Case | Result |
| --- | --- |
| 16 closes in one goal | one rollup row titled with the goal, "16 issues completed" in context |
| 16 closes in one project, no goal, same model under two harnesses | one rollup row, one model shown |
| 2 closes in one project, no goal | two issue rows with titles |
| 3 closes, 2 in goal A and 1 with no goal in the same project | two issue rows for goal A, one issue row for the project |
| Close with no project and no goal | its own issue row |
| CORE-181 shape (finalize close, earlier agent event) | issue row with the agent's model |
| Rollup of 14 | 10 issues in `issues`, `count` 14, "View all 14" in the expanded list |
| Two models in one group, both Claude | one logo, "Claude Opus 5.6 +1" |
| Issue in a project the viewer cannot read | absent from rows, faces and counts |

## Constraints

- Keep the card's `Section`, `Card`, spacing, two-line clamp and tab refetch behaviour.
- No new tables, no new polling, no new dependencies.
- Design tokens only; light and dark must both read correctly.

## Verification

Run only: `pnpm vitest run apps/api/src/modules/home-dashboard`, the SDK home-dashboard test, `pnpm vitest run src/features/home`. Add tests for: same model under two harnesses gives one row; two completions stay separate; three collapse; goal before project; the D09 fallback; a hidden project never appears in rows, faces or counts; the card renders no harness mark and no tick. Do not run the whole suite or a repository-wide typecheck; run `pnpm exec tsc --noEmit -p` only for the packages you changed if a project config exists for them.

## Out of scope

Tabs and scopes, goal and release rows, the quiet-day window, preferences.

## Deliverables

The code above and `plans/recently-completed-refinement/reports/01-work-first-rows-grouped-by-goal-or-project.md` with Summary, Changes, Changed files, Verification (commands and results), Deviations and Known limitations.
