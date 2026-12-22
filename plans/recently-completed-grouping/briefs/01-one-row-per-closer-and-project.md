# Group Recently completed by closer and project over 24 hours

Issue: PROJ-1149 · Report: `plans/recently-completed-grouping/reports/01-one-row-per-closer-and-project.md`

## Objective

The Home Recently completed feed returns one row per closer, model, harness and project for the last 24 hours, with counts and rows from the same closes, and an issue's completion time changes only when it is really completed.

## Read first

- `plans/recently-completed-grouping/plan.md` and `decisions/D01-one-row-per-closer-and-project.md`
- `apps/api/src/modules/home-dashboard/home-dashboard.closed-feed.ts`, `.closed-feed.repository.ts`, `.service.ts` (`loadClosedFeed`), and their tests
- `apps/api/src/modules/issues/issue-lifecycle.ts`, `issues.service.ts` (around lines 1640 to 1740), `apps/api/src/modules/work-structure/team-workflow.repository.ts` (`archiveTeamState`)
- `src/features/home/recently-completed-card.tsx` and its test

## Current code

- `rollUpClosedIssues(newestFirst)` compares each close only with `rows.at(-1)` and a 3600-second gap, and stops at the sixth row.
- `readClosedFeed` has a `recent` CTE (`LIMIT 200`, no lower time bound) for rows and a `day` CTE for counts.
- `issueLifecycle(category, timestamp)` always returns `timestamp` for a completed state. The issue update path also pushes a `closed` event whenever the target state is completed.
- The card keys each row by `row.issues[0]?.id`, so an open group remounts and collapses when a newer issue joins it.

## Requirements

1. **Rollup.** Rewrite `rollUpClosedIssues` with a `Map` keyed by actor key plus project id.
   - Actor key stays as it is: person by user id; agent by model key and harness key. Different models never merge.
   - Skip an issue id already seen, anywhere in the input. Keep its newest close.
   - A close with no actor or no project is its own row.
   - `completedAt` is the group's newest close. Issues inside a group are newest first. `kind` is `group` when `count` is 2 or more. `count` equals `issues.length`.
   - Build all groups first, then sort by `completedAt` descending with a stable tie-break (first issue id, descending, to match the SQL), then take five. Do not depend on input order. Remove the gap rule.
2. **One set of closes.** In `readClosedFeed`, remove the `recent` CTE and `MAX_CLOSED_ISSUES`. Attribute `day` once and use that one CTE for both the counts and the issues. Keep the visibility rules, the upper bound `completed_at <= now`, and the attribution joins unchanged. The window is `completed_at > now - 86400`: a close exactly 24 hours old has expired.
3. **Completion time.** Moving from one completed state to another keeps the existing `completedAt` (same for canceled to canceled and `canceledAt`) and does not write a `closed` event; it still writes `status-changed`. Reopening clears it, and closing again sets a new time and event, as today. Put the rule in `issueLifecycle` by passing the issue's current terminal timestamps, and use it in every caller that updates an existing issue, including `archiveTeamState` (select the timestamps it needs) and `issue-links.service.ts`. If an issue in a completed state has a null `completedAt`, use the current time.
4. **Card.** Key a group row by its closer and project, and a single row by its issue id, so an open group stays open when refreshed data adds an issue. The card must keep replacing its snapshot on refresh. No visual change. The empty state title "No closed issues yet" becomes wrong with a 24-hour feed; change it to "No recently closed issues".
5. **Contract.** Do not change the SDK schema. Do not add version fields or compatibility code.

## Tests

Follow the existing test files' style.

| Case | Where |
| --- | --- |
| CRM ×9, Invoice ×2, CRM ×11 from one model gives CRM 20 and Invoice 2 | rollup |
| Same model and project hours apart gives one row | rollup |
| The same issue id twice is counted once, with the newest time | rollup |
| Two overlapping batches give a deduplicated count | rollup |
| Two models in one project stay apart; one model on two harnesses stays apart | rollup |
| Same input shuffled, and run twice, gives the same output | rollup |
| A group whose newest close is newest sorts first; a sixth group is dropped after grouping, and a late close for a shown group is still counted | rollup |
| Unknown closer and missing project stay single rows | rollup |
| Query uses one attributed 24-hour set for counts and rows, has no 200 limit, excludes a close exactly 24 hours old | repository (inspect the generated SQL and values with a mocked `$queryRaw`) |
| Every scope (everyone, projects, mine) uses that same path | repository or service |
| Completed to completed keeps the time and writes no `closed` event; reopen then close sets a new time and event; editing a title leaves it alone | issue lifecycle and issue service tests |
| Archiving a completed state into another completed state keeps the time | team workflow test |
| Rerender with a new snapshot replaces rows, never repeats one, and keeps an expanded group open | card |

Update the old rollup tests that assert the 60-minute gap; delete what no longer applies.

## Scope

`apps/api/src/modules/home-dashboard/`, `apps/api/src/modules/issues/issue-lifecycle.ts`, `issues.service.ts` and `issue-links.service.ts` (only the lifecycle and `closed` event lines), `apps/api/src/modules/work-structure/team-workflow.repository.ts`, `src/features/home/recently-completed-card.tsx`, and the tests for these.

## Constraints

- Work only in `/root/wt/recently-completed` on branch `fix/recently-completed-grouping`. Do not commit, push, deploy or change any database.
- No migration. No UI-only workaround.
- Finish the whole Brief without stopping for confirmation. If something is blocked, finish the rest and report it.

## Verification

Run one at a time, only the test files you touched:

- `cd apps/api && pnpm exec vitest run <files>`
- `pnpm exec vitest run --config vitest.config.ts src/features/home` from the root
- API typecheck: `cd apps/api && pnpm generate && pnpm exec tsc --noEmit`

The orchestrator runs the full web typecheck and checks the SQL against production data.

## Deliverables

The change, its tests, and the report at the path above: Summary, Changed files, a Verification table with real results, and anything left open.
