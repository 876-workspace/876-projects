# Move the Projects record pages onto adaptive record detail

Issue: PROJ-982 · Plan: Adaptive layer in 876 Projects, Phase 5 · Worker: Duet

## Objective

Projects record pages use Console's `RecordDetail` (header, quick actions, tabs, content), with record position from `record-collection-navigation`, and forms use `FormActions` and `useUnsavedChanges`.

## Scope

1. Console `adaptive/record-detail/` → `src/design-system/adaptive/record-detail/`.
2. Move these routes in order: `issues/[issueRef]`, `goals/[goalId]`, `projects/[projectId]` (overview), `initiatives/[initiativeId]`, `cycles/[cycleId]`, `projects/[projectId]/plans/[planId]`, `projects/[projectId]/decisions/[decisionId]`, `runs/[runId]`, `runs/executions/[executionId]`, `runs/briefs/[briefId]`, `teams/[teamId]`, `labels/[labelId]`, `task-lists/[taskListId]`, `project-updates/[updateId]`, `projects/[projectId]/releases/[releaseId]`, `projects/[projectId]/posts/[postId]`.
3. Gallery record section and Console `records.spec.ts` → `tests/ui/projects/adaptive/`.

## Requirements

- The Issue page keeps its editor, comments, activity and relations; only the frame and actions change.
- Edit forms save from a bar above the phone keyboard and confirm before discarding changes.
- Stop after a complete route if the session runs out; interrupted report lists the rest.

## Constraints

- Branch from the previous phase branch (Phase 1 from `feat/projects-adaptive-layer`) as `feat/projects-adaptive-layer-<n>-<slug>`; open one PR into the previous phase branch. Do the work yourself; never delegate to Claude Code or another agent. Work straight through without stopping for updates.
- Read `plan.md`, every file in `decisions/`, and the Console Decisions and matching Console Brief in `reference/console-plan/` first. This plan's Decisions win over the Console ones; say so in the report when they disagree.
- The Console source is 876-workspace/876 at `e846551a3`. If you cannot read that repository, the file contents you need are described in `reference/console-plan/`; report any file you could not obtain instead of inventing it.
- Copied files keep Console's names, exports and props. Every intended difference goes in `src/design-system/adaptive/SOURCE.md` (D03).
- Keep the Projects look: no token value changes (D04).
- pnpm only. No compatibility aliases, re-exports, deprecated routes or version fields. Delete what you replace (D07).
- Conventional commits. No AI attribution trailers.

## Verification

Run and paste real output in the report:

- the Vitest files you added or changed: `pnpm exec vitest run --config vitest.config.ts <files>`
- `NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit -p tsconfig.json`
- `pnpm exec eslint <changed files>`
- the gallery browser specs for the parts this phase touched
- 390×844 and 1440×900 screenshots, light and dark, of every changed page or gallery section, attached to the PR

## Out of scope

Docs pages, AI catalog pages, custom modules (`m/`, `x/`) and finance records (Phase 6).

## Deliverables

- The PR described in Constraints.
- `plans/projects-adaptive-layer/reports/05-record-pages.md`, with Summary, Changes, Changed files, Verification (table), Deviations, Known limitations and Follow-up actions. If the phase stops partway, write an interrupted report listing what remains by route.
