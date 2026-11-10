# Phase 12c: Run titles, Brief size badges, live view filter

Size: S. Worker: Gemini (agy2). Index: `briefs/12-ui.md`. Depends on Phases 05, 09 and 01 (accepted).

## Goal

Runs are shown by their title everywhere, with the number only as "attempt N" for repeats. Briefs show an S, M or L badge. The live view hides the kinds of agent sessions the viewer turned off. Proven by the component tests below.

## Context

- Central label: `runLabel({ issueIdentifier, title, number })` in `src/features/delivery/lib/run-label.ts`. It already prefers the title and falls back to `Run ${number}`.
- Places that build their own "Run #N" text (`grep -rn "Run #" src --include=*.tsx --include=*.ts | grep -v test`):
  - `src/features/projects/verification/project-verification-view.tsx`
  - `src/features/exhibits/renderers/run-progress.tsx`
  - `src/features/projects/docs/project-docs-readiness.tsx`
  - `src/features/projects/docs/project-docs-readiness-data.tsx`
  - `src/features/projects/traces/issue-traces-to-data.tsx`
  - `src/app/(app)/issues/[issueRef]/_components/issue-implementation-data.tsx`
- Since Phase 09c, Run titles are required and descriptive, so a title is always present for new Runs.
- Brief data now has `size` (05a). Find where Briefs are listed: `grep -rln "brief.key\|briefs.map" src --include=*.tsx | grep -v test`.
- Live view: `src/features/agents/agents-page.tsx` (it uses `isLiveSession` and `toPresenceExecution` from `./presence/adapter`). Sessions carry an execution `role` (`orchestrator, planner, implementer, reviewer, researcher, verifier, documenter`). Sessions have no work intent, so map roles to the `liveView.include` values:
  - `researcher → research`
  - `planner → planning`
  - `implementer → implementation`
  - `reviewer → review`
  - `verifier → verification`
  - `documenter → documentation`
  - `orchestrator` → always shown.
- Preference `liveView.include` (scopes organization, project, user): read it with `projects.preferences.list(orgId, { userId, keys: ['liveView.include'] })` in the page's server code.

## Scope

You may change only: the six files listed above (label text only), `src/features/delivery/lib/run-label.ts` (only if a helper is needed), `src/features/delivery/brief-size-badge.tsx` (new) and its test, the Brief list components found by the grep (badge only), `src/features/agents/agents-page.tsx` and the page that loads it (the filter), and tests that assert the old "Run #N" text.

## Steps

1. Replace every hand-built `Run #${number}` label with `runLabel({ issueIdentifier, title, number })`. Pass the Issue identifier when it is available, otherwise omit it. In `run-progress.tsx`, the line `Run #{run.number} · {run.title || label}` becomes `{runLabel({ title: run.title, number: run.number })}`. Update the tests that assert "Run #N" to the new text.
2. `BriefSizeBadge({ size })` renders nothing for null, otherwise a small badge `S`, `M` or `L` with `title` = `Small brief`, `Medium brief` or `Large brief` and the same `aria-label`. These strings are user-facing; copy them exactly. Add it next to the Brief key in each Brief list found.
3. Live view: load `liveView.include` for the viewer (`userId` = the session user). Filter sessions with `role === 'orchestrator' || include.includes(ROLE_TO_INTENT[role])`. With the preference missing or on error, show everything. Add a one-line note above the list when something is hidden: `Some sessions are hidden by your live view settings.`, linking to `/settings/personal-agents` (user-facing; copy exactly).

## Tests to write

1. No `Run #` text remains in non-test source (`grep` in the test via `fs`, or assert the touched components). Components render titles with "attempt 2" for number 2.
2. `BriefSizeBadge` labels.
3. The agents page hides a reviewer session when `review` is excluded, always shows orchestrators, and shows the note.

## Done when

- `pnpm exec vitest run src/features/delivery src/features/agents src/features/projects src/features/exhibits` passes (list the files run). Observed.
- `grep -rn "Run #" src --include=*.tsx --include=*.ts | grep -v test` returns nothing. Observed.

## Report

`plans/preferences-and-planning-records/reports/12c-runs-briefs-live-view-report.md`.
