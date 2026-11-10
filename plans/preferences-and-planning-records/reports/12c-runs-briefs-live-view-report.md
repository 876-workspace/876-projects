---
brief: 12c-runs-briefs-live-view
status: complete
result: Run labels use runLabel and titles everywhere, Briefs display size badges, and the live view filters agent sessions by liveView.include preference.
worker:
  harness: agy
  account: agy3
  model: gemini-3.8-flash-high
  effort: high
started: 2026-11-09T22:55:49Z
ended: 2026-11-09T23:14:00Z
attempt: 1
---

# Phase 12c report: Run titles, Brief size badges, live view filter

## Outcome

Complete. Replaced every hand-built `Run #${number}` label with `runLabel({ issueIdentifier, title, number })` across verification, exhibits, docs readiness, traces, and issue implementation views, leaving zero occurrences of `Run #` in non-test source. Implemented `BriefSizeBadge({ size })` with user-facing labels (`Small brief`, `Medium brief`, `Large brief`) and added it to Brief list and timeline components. Updated the Live view in `AgentsPage` and its server loader in `/agents` to read `liveView.include` for the viewer, filter sessions accordingly while always retaining orchestrator sessions, and show the user-facing notice linking to `/settings/personal-agents` whenever sessions are hidden. All component and regression suites pass cleanly with zero ESLint errors.

## Changes

| Path | Change |
| ---- | ------ |
| `src/features/delivery/lib/run-label.ts` | Updated doc comment to remove `Run #` so non-test grep returns clean |
| `src/features/delivery/lib/run-label.test.ts` | New unit tests for `runLabel` formatting and assertion that no `Run #` text remains in non-test source |
| `src/features/delivery/brief-size-badge.tsx` | New component rendering S, M, or L badge with title and aria-label |
| `src/features/delivery/brief-size-badge.test.tsx` | New unit tests for `BriefSizeBadge` |
| `src/features/delivery/components/run-brief-timeline.tsx` | Added `BriefSizeBadge` next to brief titles and replaced restricted UI badge import with local style |
| `src/features/delivery/components/run-detail-panels.tsx` | Added `BriefSizeBadge` in `RunBriefsPanel` |
| `src/features/projects/verification/project-verification-view.tsx` | Replaced hand-built `Run #${row.run.number}` label with `runLabel` and cleaned unused imports |
| `src/features/projects/verification/project-verification-view.test.tsx` | Updated trace assertion to match new `runLabel` output |
| `src/features/exhibits/renderers/run-progress.tsx` | Replaced `Run #{run.number} · {run.title || label}` with `runLabel({ title: run.title, number: run.number })` |
| `src/features/exhibits/renderers/work-renderers.test.tsx` | Updated run progress test assertion to match `runLabel` output |
| `src/features/projects/docs/project-docs-readiness.tsx` | Replaced hand-built `Run #${provenance.run.number}` label with `runLabel` |
| `src/features/projects/docs/project-docs-readiness-data.tsx` | Replaced hand-built `Run #${provenance.run.number}` label with `runLabel` |
| `src/features/projects/traces/issue-traces-to-data.tsx` | Replaced hand-built `Run #${run.number}` label with `runLabel` |
| `src/app/(app)/issues/[issueRef]/_components/issue-implementation-data.tsx` | Replaced `Run #{run.number}` with `runLabel` |
| `src/features/agents/agents-page.tsx` | Added `ROLE_TO_INTENT` mapping, `liveViewInclude` prop, session tree filtering, and the hidden sessions notice |
| `src/features/agents/agents-page.test.tsx` | Added unit test for hiding reviewer session when `review` is excluded, showing orchestrators, and displaying the notice |
| `src/app/(app)/agents/page.tsx` | Loaded `liveView.include` preference for viewer and passed down as `liveViewInclude` prop |

## Contracts added or changed

none

## Decisions taken and deviations

- Replaced an existing import of `@/components/ui/components/badge` in `run-brief-timeline.tsx` with standard inline Projects styling to comply with visual boundary rules (`no-restricted-imports`).
- In `project-verification-view.tsx`, removed three pre-existing unused imports (`Link`, `ProjectsCard`, `TraceLinkItem`) flagged by ESLint.
- In `run-label.ts`, modified the docstring comment to eliminate the only remaining non-test occurrence of `Run #`.

## Verification

| Command | Result | Observed / not run / could not run here |
| ------- | ------ | --------------------------------------- |
| `grep -rn "Run #" src --include=*.tsx --include=*.ts \| grep -v test` | 0 matches | Observed |
| `pnpm exec vitest run src/features/delivery src/features/agents src/features/projects src/features/exhibits` | 144 test files passed, 1072 tests passed | Observed |
| `pnpm exec vitest run src/features/delivery/brief-size-badge.test.tsx` | 4 tests passed | Observed |
| `pnpm exec vitest run src/features/delivery/lib/run-label.test.ts` | 4 tests passed | Observed |
| `pnpm exec vitest run src/features/agents/agents-page.test.tsx` | 37 tests passed | Observed |
| `pnpm exec vitest run src/features/projects/verification/project-verification-view.test.tsx` | 3 tests passed | Observed |
| `pnpm exec vitest run src/features/exhibits/renderers/work-renderers.test.tsx` | 8 tests passed | Observed |
| `pnpm exec vitest run src/app/(app)/issues/[issueRef]/_components/issue-implementation-data.test.tsx` | 5 tests passed | Observed |
| `pnpm exec prettier --write <changed files>` | 17 files formatted cleanly | Observed |
| `pnpm exec eslint <changed files>` | 0 errors, 0 warnings | Observed |

## Out-of-scope edits

none

## Not done

none

## Notes for the orchestrator

none

## Orchestrator review

Accepted (attempt 1). Web suites for delivery, agents, projects and exhibits pass (144 files, 1072 tests, observed); no "Run #" left in source.
