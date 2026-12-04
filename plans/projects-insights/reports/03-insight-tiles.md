## Summary

Added insight components, a metric adapter, gallery examples and component tests. Full workspace verification remains blocked by the shared dependency link and concurrent list-view changes.

## Changes

- `InsightTile`: `title`, `description?`, `period?`, `action?`, `size?`, `state`, `children?`, `className?`; renders loading, ready, empty, error, unavailable and stale states.
- `InsightValue`: `value`, `context?`, `change?`, `tone?`; renders a formatted value and optional directional change.
- `InsightGrid`: standard div props and `children`; arranges compact, standard and wide tiles.
- `InsightProgress`: `completed`, `total`, `segments?`; renders a meter or an empty message.
- `InsightBreakdown`: `segments` or `result`; renders a segmented bar and legend, collapsing zero entries.
- `InsightList`: `rows`, `maxItems?`, `seeAllHref`, `emptyMessage?`; renders linked rows and a total link.
- `InsightZeroSummary`: `children` is the one-line summary.
- `metricInsight`: `result`, `options` (`label`, `direction`, `unitLabel?`, `formatter?`); maps metric results to state, value, context and change.

Metric breakdown formatting retains integer-string precision. Progress clamps its meter to 0–100; the original counts remain visible. Missing metric groups produce an empty state. A comparison without a period uses “previous period”.

## Changed files

- `src/design-system/insights/`: components, adapter, public entry point and tests.
- `src/design-system/data/dashboard-charts/insight-results.fixture.ts`: gallery fixtures.
- `src/design-system/data/insight-card.tsx`: removed unused callout.
- `src/app/(app)/design/page.tsx` and `_components/`: gallery examples and removal of the old specimen.

## Verification

| Command | Result | Observation |
| --- | --- | --- |
| `eight76 heavy --class check --key insights-typecheck -- env NODE_OPTIONS=--max-old-space-size=4096 node_modules/.bin/tsc --noEmit -p tsconfig.json` | Exit 137; no diagnostic output. | Observed. |
| `eight76 heavy --class test --key insights-vitest -- node_modules/.bin/vitest run src/design-system/insights src/design-system/data src/design-system/theme --maxWorkers=1` | 16 files passed, 3 failed. The linked SDK lacks `./metrics`; the old icon import also failed, and the theme table test lacked an app router. The icon import was corrected. | Observed before the correction. |
| `eight76 heavy --class test --key insights-aliased -- node_modules/.bin/vitest run src/design-system/insights src/design-system/data src/design-system/theme --maxWorkers=1 --config vitest.insights.tmp.ts` | 16 files passed, 3 failed; 286 tests passed, 7 failed in concurrent view-heading work and the router-context test. The temporary config pointed metrics to this worktree. | Observed. |
| `eight76 heavy --class test --key insights-final-test -- node_modules/.bin/vitest run src/design-system/insights --maxWorkers=1 --config vitest.insights.tmp.ts` | 9 tests passed. | Observed with the temporary SDK alias. |
| `eight76 heavy --class test --key insights-fraction-test -- node_modules/.bin/vitest run src/design-system/insights --maxWorkers=1 --config vitest.insights.tmp.ts` | 10 tests passed. | Observed after the fractional segment change. |
| `eight76 heavy --class check --key insights-scoped-typecheck -- env NODE_OPTIONS=--max-old-space-size=2048 node_modules/.bin/tsc --noEmit -p tsconfig.insights.tmp.json` | Passed. | Observed with a temporary SDK alias and scoped include. |
| `eight76 heavy --class check --key insights-typecheck-retry -- env NODE_OPTIONS=--max-old-space-size=2048 node_modules/.bin/tsc --noEmit -p tsconfig.insights.tmp.json` | Failed on syntax errors in `src/components/patterns/list-filter-menu.tsx`, which another worker was editing. | Observed with the full project include and temporary SDK alias. |
| `eight76 heavy --class check --key insights-web-typecheck-final -- env NODE_OPTIONS=--max-old-space-size=4096 node_modules/.bin/tsc --noEmit -p tsconfig.json` | Failed: `src/features/initiatives/initiative-view-tabs.tsx` was missing while included in the program. | Observed during concurrent work. |
| `eight76 heavy --class check --key insights-eslint -- node_modules/.bin/eslint src/design-system/insights` | Passed. | Observed before the final small edits. |
| `eight76 heavy --class check --key insights-lint-final -- node_modules/.bin/eslint src/design-system/insights 'src/app/(app)/design/_components/insight-specimens.tsx' 'src/app/(app)/design/_components/data-layout-specimens.tsx' 'src/app/(app)/design/page.tsx' src/design-system/data/dashboard-charts/insight-results.fixture.ts` | Passed. | Observed after final edits. |
| `pnpm exec prettier --write …` | Refused to proceed because pnpm attempted to remove the linked modules directory without a TTY. | Observed; the existing Prettier binary formatted changed files instead. |
| `docs.check` | No contract or behaviour requirements open; one informational module requirement remains open. | Observed. `docs.write` was unavailable in the server's workflow list. |

## Deviations

The existing dependency link resolves `@876/projects` to a different checkout, so checks using the current worktree's metric contract required temporary configuration. No shared dependencies were changed. The native todo tool was unavailable; session tasks were updated through 876 instead.

## Known limitations

- The gallery has not been visually checked in a browser at 360px. Its light example inherits dark tokens when the surrounding app is already in dark mode.
- The informational module documentation remains open because the server does not expose `docs.write`; an orchestrator should document the shared design-system module.
- Full web typecheck and the full requested test suite need a clean rerun after the shared SDK link and concurrent list-view changes are settled.
