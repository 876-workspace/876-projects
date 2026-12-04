# Project overview insights

## Summary

Partial implementation. The overview now uses insight components for work progress, delivery summaries and readiness, and moves resource pinning into an editor-only dialog. Metric-backed headlines and matching drill-downs remain blocked by existing contract differences.

## Changes

- Work progress uses the insight progress and breakdown components. Non-zero breakdown labels open the existing work drill-down; canceled work also opens its drill-down. Estimate copy uses the correct singular and plural.
- Empty delivery groups show one-line summaries. Non-empty groups retain their drill-down buttons.
- The scope chart shows a legend, endpoint dates and a vertical scale. Readiness uses an insight tile, with completed checks muted.
- Resource pin forms are in Link and Projects record tabs in an editor-only dialog. Existing pin mutations remain in use.
- Updates move below active work in the left column.
- The shared breakdown accepts an optional selection callback for each segment.

Before, desktop used two columns with updates first and always-open resource forms; phones stacked those columns. After, progress is first and updates follow active work, with the forms in a dialog at both breakpoints. The requested final ordering remains incomplete because the delivery row and chart are still inside the progress panel.

## Changed files

- `src/features/projects/overview/progress-panel.tsx`, `resources-panel.tsx`, `readiness-panel.tsx`, `project-overview.tsx`, `project-overview.test.tsx`.
- `src/design-system/insights/insight-breakdown.tsx`, `insights.test.tsx`.
- This report.

## Verification

| Check | Result | Observation |
| --- | --- | --- |
| `eight76 heavy --class check --key overview-typecheck -- env NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit -p tsconfig.json` | Killed, exit 137, without diagnostics. | Observed. |
| `eight76 heavy --class test --key project-overview-test -- npx vitest run src/features/projects/overview src/design-system/insights --maxWorkers=1` | 11 tests passed; two suites could not load because the linked SDK does not export `./metrics`. | Observed. |
| `eight76 heavy --class test --key overview-alias-test -- npx vitest run src/features/projects/overview src/design-system/insights --maxWorkers=1 --config vitest.overview.tmp.ts` | 40 tests passed using a temporary alias to this worktree's metrics SDK. | Observed before the final chart and resource edits. |
| `eight76 heavy --class test --key overview-final-test -- npx vitest run src/features/projects/overview src/design-system/insights --maxWorkers=1 --config vitest.overview.tmp.ts` | Not run: canceled while queued behind other checks and memory pressure. The temporary config was removed. | Observed. |
| `eight76 heavy --class check --key overview-lint -- npx eslint src/features/projects/overview 'src/app/(app)/projects/[projectId]/_components'` | Failed on a restricted tabs import, since replaced; the unchanged mutation hook also has two ref errors and the unchanged overview has an unused variable warning. | Observed. |
| `eight76 heavy --class check --key overview-changed-lint -- npx eslint src/features/projects/overview/resources-panel.tsx src/features/projects/overview/readiness-panel.tsx src/features/projects/overview/progress-panel.tsx src/features/projects/overview/project-overview.test.tsx src/design-system/insights/insight-breakdown.tsx src/design-system/insights/insights.test.tsx` | Not run: canceled while queued behind other checks and memory pressure. | Observed. |
| `git diff --check -- src/design-system/insights src/features/projects/overview` | Passed. | Observed. |
| `node_modules/.bin/prettier --check src/design-system/insights/insight-breakdown.tsx src/design-system/insights/insights.test.tsx src/features/projects/overview/progress-panel.tsx src/features/projects/overview/project-overview.test.tsx src/features/projects/overview/readiness-panel.tsx src/features/projects/overview/resources-panel.tsx` | Passed before the final resource edit. | Observed. |
| `node_modules/.bin/prettier --check src/design-system/insights/insight-breakdown.tsx src/design-system/insights/insights.test.tsx src/features/projects/overview/progress-panel.tsx src/features/projects/overview/project-overview.tsx src/features/projects/overview/project-overview.test.tsx src/features/projects/overview/readiness-panel.tsx src/features/projects/overview/resources-panel.tsx` | Passed after final edits. | Observed. |
| `docs.check` on the seven changed TypeScript files | No contract or behaviour requirements open; two informational module requirements open. | Observed. |

## Deviations

- The native todo tool was unavailable; session tasks were recorded through 876 Projects.
- The metric registry report states that blocked metrics exclude dependency blockers, while the Issues filter includes them. Metrics include archived Issues while the list excludes them by default. The required matching totals need changes outside the permitted scope.
- The progress drill-down accepts only completed, started, notStarted and canceled work buckets, not estimate or unestimated buckets. The estimate line cannot open an exact drill-down under this Brief's API and SDK restrictions.

## Known limitations

- The metric batch, headline grid, unavailable state, linked attention list, active-work cap and count, and final layout order remain outstanding. Zero-value breakdown segments are collapsed and do not provide a drill-down button.
- `docs.check` found two open informational module requirements for project overview and shared insights. These cross-worker pages belong to the orchestrator; no docs were published, and the server does not expose `docs.write`.
