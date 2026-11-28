# Phase 5: Each phase has one Brief with revisions and notes

## Goal
A stopped phase resumes from the same Brief with a short, complete view of what happened.

## Issues
PROJ-121 closes as replaced.

## Read first
`delivery.plan-service.ts`, `delivery.plan-import.ts`, `delivery.phase-service.ts`, `delivery.attempt-service.ts`, `delivery.context-service.ts`, `brief-attempts.ts`, `delivery.brief-policy.ts` in `apps/api/src/modules/delivery`; `apps/api/src/modules/plans/plan-phases.*`; `cli/src/plans.ts`.

## Design (research applied)
Follow the `Decision` and `DecisionRevision` pattern. `projects_brief_revisions` holds title, objective, body, scope, forbidden paths, snapshot, note and author per revision. An Execution stores the revision ID it received, so `briefContentHash` goes. Content edits always append a revision while the Run or Plan is open. `PhaseNote` records the Brief revision it was written against.
Delete: `selectCurrentBrief`, `collectLineageIds`, `listProjectBriefLineage`, `briefHasRunningExecution`, the immutability block in `updateBrief`, lineage fields in schemas, serializers, SDK and MCP, the automatic follow-up chain in batch create, and error codes `projects/brief-immutable` and `projects/brief-lineage-invalid`. Two Brief files with one phase number and no child letter is an import problem.

## Work
1. Editing a Brief that has run makes a revision instead of a conflict; import does the same.
2. `delegate.start` on a Brief records the current revision on the attempt. A running worker is told when the Brief changes and never silently given new text.
3. `projects_context` for a Brief returns, in order: the revision for this attempt, what changed since the last attempt, notes (latest continuation first, then unresolved blockers), last result and checks, links to the rest. Within the existing assignment cap.
4. Worker stop writes a continuation note: done, left, changed files, checks, where it stopped. A recovery report fills it when the worker could not.
5. Planning folder: `briefs/NN-slug.md` stays the Brief; `briefs/NN-slug.notes.md` holds notes and imports as notes. The text says to read the Brief first.
6. Remove successor creation, lineage, superseded status and their screens, text and tests.
7. Screen: one Brief page with revision history and difference, notes, attempts and reports.

## Verification
Database and import tests: edit after run, two attempts pinned to different revisions, note order, resume context size, one parentless Brief per phase. Browser check of the page. Search proves lineage code is gone.

## Report
`reports/05-one-brief-report.md`
