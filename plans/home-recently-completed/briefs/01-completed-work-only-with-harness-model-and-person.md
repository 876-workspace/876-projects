# Completed work only, with harness, model and person

Issue: PROJ-661 · Plan: Home recently completed card for organization-wide finished work, Phase 1 · Worker: Neon high

## Objective

The Recently completed card on Home lists only executions whose outcome is `completed`, for the whole organization, with the Issue identifier and title, the Issue summary, relative time and changed paths as today, plus the harness icon and name, the model icon and name, and the team member. It shows no outcome tag and no effort.

## Where you work

The worktree your launcher gave you, branch `feat/home-recently-completed`. Edit `apps/api/src/modules/home-dashboard/`, `apps/api/src/modules/delivery/delivery.report-service.ts` and `delivery.report-repository.ts` (the finished-work query), `sdk/src/home-dashboard.ts`, `src/features/home/home-dashboard.tsx`, their tests, and the report file. Do not commit. Another worker edits the same Home files for a separate Issue (the projects card); keep your edits to the recent-work parts so the merge is clean.

## Current code

- `apps/api/src/modules/home-dashboard/home-dashboard.recent-work.ts` `buildRecentWork` loops `finished` rows, counts `cancelledBeforeStart`, de-duplicates by brief, and calls `outcomeOf(work, report)` for the outcome (`completed`, `partial`, `failed`, `cancelled`, `killed`) and `workerOf(work)` for a text label.
- `home-dashboard.service.ts` calls `listRecentFinishedWork(organizationId, { limit: FINISHED_WINDOW, readableProjectIds })` and passes `scope.readableIds` when the viewer's scope is not unrestricted. `FINISHED_WINDOW` is 40.
- `listRecentFinishedExecutions` in `delivery.report-repository.ts` (line ~397) selects `status`, `terminationReason`, `harnessKey`, `modelKey` and reports, filtered by `FINISHED_EXECUTION_STATUSES`. It does not select a person.
- `homeRecentWorkSchema` and `HOME_RECENT_WORK_OUTCOMES` are in `sdk/src/home-dashboard.ts` (line ~36).
- The card is `RecentWork` in `src/features/home/home-dashboard.tsx` (around line 360). It renders a `Badge` from `OUTCOME_TONES`, `outcomeLabel`, `work.worker` and the changed paths.
- Harness and model icons: `src/ai/branding/react/ai-brand-icon.tsx`, used in `src/features/delivery/components/catalog-usage.tsx` and `execution-runtime-snapshot.tsx`. Read how they resolve a harness key and a model key to an icon and a display name, and reuse that.

## Target shape

1. Server: keep only rows where the derived outcome is `completed`. Filter in the repository query where the status and report result make that possible, and in `buildRecentWork` for the rest, so the window of 40 does not run out before five completed rows are found (raise the fetch window or filter in the query). Remove the `cancelledBeforeStart` count from the result and the schema.
2. Server: do not pass `readableProjectIds`. The card covers the whole organization for every viewer. Keep the tenant filter.
3. Server: add `harness { key, name }`, `model { key, name }` and `person { userId, name, avatar } | null` to each item. The person is the Run creator (`createdByUserId`, the user who started the Run), or the Issue assignee when there is none, or null. Resolve names from the catalog the delivery pages already use, and the user's display name from the existing member lookup. Drop `worker` and `outcome`/`outcomeDetail` from the item if nothing else reads them; search for other readers first.
4. Web: keep the layout. Remove the `Badge` and `OUTCOME_TONES` and `outcomeLabel`. Replace the `worker` line with the harness icon and name, the model icon and name, and the person (avatar and name). Show no effort. Keep the time on the right.
5. If the person or catalog name cannot be resolved, omit that piece instead of showing an id.

## Behaviour table

| Execution | Shown |
| --- | --- |
| completed with a final report | yes |
| partial, failed, cancelled, killed (including out of memory) | no |
| cancelled before start | no, and no count |
| finished in a project the viewer cannot read | yes (whole organization) |
| more than 5 completed | the newest 5 (the existing display limit) |

## Tests

Update `home-dashboard.recent-work` tests for the table. Update the Home component test for the removed badge and the added harness, model and person. Run only the home-dashboard module tests, the delivery report repository tests you touch, and `src/features/home`. Do not run the whole suite or a repository-wide typecheck.

## Out of scope

A shared status vocabulary, the Reports pages, other Home cards, deploying.

## Report

Write `plans/home-recently-completed/reports/01-completed-work-only-with-harness-model-and-person.md` with Summary, Changes, Changed files, Verification, Deviations and Known limitations.
