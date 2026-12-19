# Record pages report

Issue: PROJ-982 · Plan: Adaptive layer in 876 Projects, Phase 5 · Worker: Duet

## Summary

Console's `RecordDetail` is in Projects, and every record route in the Brief that exists in Projects now declares the phone's `record` top bar. Eleven of them render their header with `RecordDetail.Header`, with their header actions as descriptors (Edit as the primary, the rest in the overflow), so phones show them in the top bar's actions capsule. Run and execution keep the shared timeline header, which now declares the `record` top bar. The issue form saves from `FormActions` with the unsaved-changes guard. Three routes in the Brief do not exist in Projects.

## Routes

| Route | Header | Actions as descriptors |
| --- | --- | --- |
| `issues/[issueRef]` | `RecordDetail.Header` (`issue-header.tsx`); the inline title editor sits in the hero's heading | Edit (primary, for `issues.edit`). Status, favourite, reminders, timer, visibility and agent actions stay inline controls, now in one row at every size |
| `goals/[goalId]` | `RecordDetail.Header` (`goal-detail.tsx`) | Edit (primary), Clone (overflow) |
| `projects/[projectId]` (overview) | `RecordDetail.Header` (`project-overview.tsx`); the name editor sits in the hero's heading, the summary editor under it | Appearance (a command that opens the appearance dialog), Save as template, Clone, all in the overflow |
| `initiatives/[initiativeId]` | `RecordDetail.Header` (`initiative-detail-data.tsx`); the duplicate hero inside `InitiativeHeader` is gone | Edit (primary) |
| `cycles/[cycleId]` | `RecordDetail.Header` (`cycle-header.tsx`) | Edit (primary), Delete (overflow, danger group) opening the `cycle.delete` confirmation overlay |
| `projects/[projectId]/plans/[planId]` | `RecordDetail.Header` (`plans-data.tsx`) | None (the plan has no header actions) |
| `projects/[projectId]/decisions/[decisionId]` | `RecordDetail.Header` | None |
| `runs/[runId]` | Timeline header, now declaring the `record` top bar | Unchanged |
| `runs/executions/[executionId]` | Timeline header, now declaring the `record` top bar | Unchanged |
| `runs/briefs/[briefId]` | `RecordDetail.Header` | None |
| `teams/[teamId]` | Not applicable: no record page exists (only `teams/[teamId]/cycles`, a list moved in Phase 4) | |
| `labels/[labelId]` | `RecordDetail.Header` in `label-record-data.tsx`; the generic "Label" page title is gone | Edit (primary) |
| `task-lists/[taskListId]` | Not applicable: only `task-lists/[taskListId]/edit` exists | |
| `project-updates/[updateId]` | `RecordDetail.Header` | None |
| `projects/[projectId]/releases/[releaseId]` | `RecordDetail.Header` (`release-detail-view.tsx`); the generic "Release" page title is gone | Edit (primary, for release managers until the release ships) |
| `projects/[projectId]/posts/[postId]` | `RecordDetail.Header` in `PostThread` | None (the thread already clears the top bar's actions) |

## Changes

- **Record detail** (`adaptive/record-detail/`): copied with the D05 import rewrites; recorded in `SOURCE.md`.
- **Action builders**: `issueRecordActions`, `goalRecordActions`, `projectRecordActions`, `initiativeRecordActions`, `cycleRecordActions`, `labelRecordActions` and `releaseRecordActions`, each with icons created once at module scope (see the Phase 4 note on owners in development) and a unit test where the builder stands alone.
- **Project appearance**: `project-actions-menu.tsx` became `project-appearance.tsx`. Its dropdown is gone; `ProjectAppearance` registers the `project.appearance` command and renders the dialog when the action runs.
- **Cycle delete**: the `AlertDialog` became an `Overlay` with `intent="confirm"`, opened by id from the Delete descriptor.
- **Issue form**: `FormActions` replaces both footers (layout and classic forms), Cancel asks through `useUnsavedChanges`, and a successful save marks the form clean before navigating.
- **Title editors** (`issue-title-editor.tsx`, `ProjectNameEditor`): their own `PageTitle` and block elements became inline elements, because the hero supplies the one `<h1>`.
- **Goal issue preview**: the side panel shows the issue's key and title as a heading instead of the full issue header, which would have declared a second record top bar.
- **Gallery**: `app/dev/adaptive/_sections/records-section.tsx` with issue and project fixtures (issue, long title, no media, archived, viewer without edit, project, edit form), and `tests/ui/projects/adaptive/records.spec.ts`.

## Changed files

See the PR's file list. Source files: 44 TypeScript files; plus `SOURCE.md`, this report and the spec.

## Verification

| Check | Command | Result |
| --- | --- | --- |
| New and changed tests | `pnpm exec vitest run --config vitest.config.ts <files>` per route (issues, goals, projects overview, initiatives, cycles, plans, decisions, runs, labels, releases, project updates, posts, record-detail) | All pass |
| Whole unit suite | `pnpm exec vitest run --config vitest.config.ts` | See below |
| Types | `NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit -p tsconfig.json` | 1 error, the existing `src/lib/auth/shared-session-cache.ts` `cloudflare:workers` one |
| Lint | `pnpm exec eslint <44 changed source files>` | 0 errors, 0 warnings |
| Browser specs | `pnpm exec playwright test tests/ui/projects/adaptive/records.spec.ts` | Not run: no browser in this environment |
| Screenshots | 390×844 and 1440×900, light and dark | Not taken, for the same reason |

Whole unit suite: 951 of 973 files and 6,478 of 6,505 tests pass. All 22 failing files fail the same way at the base commit `085822b1`:

- 13 failed in every earlier phase: board page, docs page, project docs maintain, project gantt, project time, settings nav registry, settings shared rules, time approvals, time page, `design-system/data/data-table` density, list view switcher, collaboration post body, issues grid.
- 9 started failing at the base commit too between Phase 4 and this run (the cloud computer restarted in between, and the date moved to December 19): issue relations route, `components/ui/components/data-table`, runs grid, project work tabs, app access, callback session, credential client, custom modules service with roles, modules catalog. I ran those 9 files alone on this branch and at `085822b1`: the same 10 tests fail in both.

## Deviations

- The Brief names `teams/[teamId]` and `task-lists/[taskListId]` record pages; neither exists in Projects.
- Run and execution keep Projects' timeline header (breadcrumb, status, rich meta line) and only declare the `record` top bar, instead of moving onto `RecordDetail.Header`. The timeline header is shared by both and carries run-specific facts the hero's single meta row would flatten.
- Desktop headers now show the record's icon beside the title (Console's hero shows media at every size), where Projects' `DetailHero` hid it on desktop. Desktop breadcrumb eyebrows ("Issues / PROJ-34", "Goals / …") are gone; the top bar's back and the sidebar carry that context, as in Console.
- Edit is a primary button labelled "Edit" (Console D05) where Projects had a secondary "Edit release", "Edit Initiative", "Edit label" or "Edit" button.
- The issue page's Edit now shows only to viewers with `issues.edit` (the edit page's own check), where it used to show to every viewer.
- The issue page's Archive/Restore button, the Initiative's Archive and Delete buttons and the label's Delete button stay as buttons on the page with their existing confirmations. Moving them into the overflow means rewriting their client components and tests (including a browser test for issue archive), so they are listed under follow-ups.
- `RecordDetail.QuickActions` and `RecordDetail.Tabs` are not used on real routes yet: Projects' record tabs (`IssueTabs`, `ProjectTabs`) and their quick commands were not part of this phase's route list changes and keep their current components.

## Known limitations

- Browser specs and screenshots not run (no browser).
- The issue form's unsaved-changes guard marks the form dirty from native input and change events; pickers that change state without one (labels, custom fields built on buttons) do not mark it dirty yet.
- `components/patterns/detail/detail-hero.tsx` is still used by `m/[moduleKey]/[recordId]`, settings records, templates and release units, which are Phase 6 pages; it is deleted with them.

## Follow-up actions

- Run `pnpm exec playwright test tests/ui/projects/adaptive/records.spec.ts` and take the screenshots on a machine with browsers.
- Move the issue Archive/Restore, Initiative lifecycle and label Delete buttons into each record's overflow as overlay descriptors.
- Put `IssueTabs` and `ProjectTabs` on `RecordDetail.Tabs` and add quick actions where they help.
- PROJ-982 can close when this phase merges.
