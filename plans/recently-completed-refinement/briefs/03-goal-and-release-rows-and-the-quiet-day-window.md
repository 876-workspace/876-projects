# Goal and release rows and the quiet-day window

Plan: Recently completed card that leads with the work, Phase 3. Depends on Phase 1 (and runs after Phase 2 because it shares files). Decisions D06, D07, D08, D14.

## Objective

Completed goals and released releases appear as their own rows with up to two reserved places; a goal row replaces its issue rows; a quiet day widens the window to seven days and says so; a newly arrived row gets one shimmer pass.

## Scope

Edit only:

- `sdk/src/home-dashboard.ts` and its test, a `.changeset/*.md`
- `apps/api/src/modules/home-dashboard/` closed-feed files, the service and their tests; a new `home-dashboard.completed-highlights.repository.ts` for goal and release reads
- `src/features/home/recently-completed-card.tsx`, `recently-completed-row.tsx` and their tests
- `plans/recently-completed-refinement/reports/03-goal-and-release-rows-and-the-quiet-day-window.md`

Do not commit.

## Current code

- `Goal` (`apps/api/prisma/schema/work-structure.prisma`): `completedAt`, `status`, `deletedAt`, `projectId`, `teamId`, `key`, `name`. Cascade completion records no person.
- `Release` (`release.prisma`): `status` (`draft | candidate | released | withdrawn`), `releasedAt`, `name`, `version`, `projectId`, `approvedByUserId`. Production has no releases yet.
- Read checks: find how the goals and releases list endpoints check read access and module enablement (`apps/api/src/modules/goals*`, `apps/api/src/modules/releases*`) and apply the same rules; do not invent new ones.
- After Phases 1 and 2, `readClosedFeed` returns attributed closes for the chosen scope and `rollUpCompletedIssues` builds issue and rollup rows.

## Requirements

0. Meta line fixes from the Phase 1 and 2 screenshots (390 px), in `recently-completed-row.tsx` `RowMeta` and `ContributorStack`:
   - The model name must never truncate: today "Claude Opus 5.6" shows as "Claude Opus …" when a row has faces, losing the version. Make the time and the model block `shrink-0`; let the right side shrink first: its label truncates to nothing (`min-w-0`), the faces stay whole. Only if the model and faces still cannot fit may the faces drop the label entirely.
   - Overlapping 18 px avatars clip each other's initials ("RI", "JI"). Use a smaller overlap (about `-space-x-1`) and a 1 px ring in the card background colour so each initial reads.
   - Add a card test at 390 px-equivalent markup asserting the model name element has no truncate class and the label does.

1. Contract: add to `completedRowSchema`

   ```ts
   z.object({ ...rowBase, type: z.literal('goal'), goal: goalRefSchema, issueCount: count }),
   z.object({ ...rowBase, type: z.literal('release'), releaseId: z.string(), name: z.string(), version: z.string() }),
   ```

   `windowSeconds: z.union([z.literal(86400), z.literal(604800)])`; `counts` gains `goals` and `releases`.
2. Goal rows: goals in the viewer's readable projects with `completedAt` in the window, `status = 'completed'`, `deletedAt IS NULL`, filtered by the same scope as issues (Mine: owner is the viewer or any of its issues is in Mine; team tab: goal `teamId` or its issues' team; For you: union). `issueCount` is its completed issues. Attribution people and models come from its issues' closes (D03); team from the goal's team.
3. Release rows: `status = 'released'`, `releasedAt` in the window, readable project, releases module enabled. Person from the release activity event if one exists, else `approvedByUserId`.
4. Absorption: when a goal row is present, drop that goal's issue rows and its rollup before selection.
5. Selection:

   ```ts
   const ROWS = 5, RESERVED = 2
   export function selectRows(work: Row[], highlights: Row[]) {
     const lead = highlights.slice(0, RESERVED)
     const body = work.slice(0, ROWS - lead.length)
     const spare = highlights.slice(RESERVED, RESERVED + ROWS - lead.length - body.length)
     return [...lead, ...body, ...spare].sort(compareNewestRow)
   }
   ```

   Pure function with tests.
6. Quiet day (D06): when the 24-hour window yields fewer than three rows after absorption, rerun with 604800 s and return `windowSeconds: 604800`. Counts follow the same window. Keep it to one extra query at most.
7. Card: goal rows use a goal icon as the leading mark, title the goal name, context "Goal completed · {issueCount} issues · {project}"; release rows a package icon, title `name`, context "Release · {version} · {project}". Count line: "{n} issues completed in the last 24 hours" or "… 7 days", plus " · 1 goal" / " · {g} goals" and " · 1 release" / " · {r} releases" when non-zero. Never sum them.
8. Shimmer: a row whose `key` was not in the previous snapshot gets one shimmer pass (reuse an existing shimmer utility or class if one exists in `src/`; otherwise a CSS keyframe in the row module). None under `prefers-reduced-motion`. No new polling: rows arrive only through existing refreshes.

## Behaviour table

| Case | Result |
| --- | --- |
| Goal completed 42 min ago with 16 issues closed today | one goal row; no rollup or issue rows for that goal |
| Release published 5 h ago | one release row with version |
| 3 goals and 1 release in window, 10 rollups | 2 highlights lead, then 3 work rows, sorted newest first |
| Quiet day: 1 issue in 24 h, 9 in 7 days | window 7 days, count line says 7 days |
| Goal in a project the viewer cannot read | not shown, not counted |
| Release with releases module off | not shown, not counted |
| Draft or withdrawn release | not shown |
| Reduced motion | no shimmer |

## Verification

Run only the home-dashboard API module tests, the SDK test and `pnpm vitest run src/features/home`. Add leak tests for goals and releases, the absorption rule, `selectRows`, and the quiet-day widening.

## Out of scope

Projects, initiatives and cycles; GitHub release sync; a completed activity page.

## Deliverables

The code above and `plans/recently-completed-refinement/reports/03-goal-and-release-rows-and-the-quiet-day-window.md` with Summary, Changes, Changed files, Verification, Deviations and Known limitations.
