# Usage history

## Summary

Fleet has a fourth tab, "History". It shows what an organization used over up to 366 days in tokens, API-price value or paid amount, by project, model, role, coding tool or account, with the change from the range before it. The usage summary of the API can split each of its groups by a second grouping. The AI delivery report uses the same figures and leads to the page.

## Changes

- **`splitBy`.** Each group has `split: { key, label, figures }[]`: the five largest keys over the whole range and `other`. `rankBy` is `api-value` (default), `tokens` or `cash`. A hidden payment does not take part in the order, because the order would tell something about it. `splitGroups` lists every key over the whole range for the table, so that the page needs no third request.
- **Several currencies.** `apiValue` and `cash` are still null when they are in several currencies. The figures then also have `currencies` with the amounts of each one. The currency of a restricted payment is left out.
- **Page.** `historyView` turns a URL into a view, and `historyHref` turns a view into a URL. A model module makes the figures, columns and rows. The page makes two usage requests: the range by day with the split, and the previous range.
- **Changing the measure** makes no request when the largest groups of the new measure are all in the answer. Otherwise the page asks again with `rankBy`, so that a link opens the same groups for everybody.
- **Chart.** `HatchColumns` can stack its series, in both themes with the existing tones. The last column is striped only while its day is not over. An empty day says "No usage", and a day with an unknown value says "Not known".
- **Amounts** are added as exact decimals. A number with rounding only sets the height of a column.
- **AI delivery report.** Its figures and changes come from the shared functions. "Open history" carries the range and the project, for people who may open the page. The dashed line of the previous range now compares the same place in both ranges. Before, a day without usage moved all days after it.

## Changed files

- `sdk/src/types.ts`, `sdk/src/index.ts`, `sdk/src/contracts.ts`
- `apps/api/src/modules/delivery/`: `delivery.usage-aggregate.ts`, `delivery.usage-figures.ts`, `delivery.usage.ts`, `delivery.usage-groupings.integration.test.ts`
- New: `src/app/(app)/fleet/usage/history/page.tsx`, `src/features/usage/history/`, `src/features/usage/usage-change.ts`
- `src/features/fleet/fleet-tabs.tsx`, `src/features/usage/usage-figures.tsx`, `src/features/usage/work-usage-model.ts`
- `src/design-system/data/dashboard-charts/hatch-columns.tsx`, `src/components/ui/dashboard/charts/sr-table.tsx` (two columns may have the same name)
- `src/features/reports/components/ai-delivery-cost-data.tsx`, `src/app/(app)/reports/ai-delivery/page.tsx`, and their tests
- `.changeset/usage-history.md`

## Verification

| Command                                                                                                 | Result                                        |
| ------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| `vitest run` for the usage groupings on a local Postgres                                                | 12 passed                                     |
| `vitest run` for usage money on a local Postgres                                                        | Passed                                        |
| `vitest run src/modules/delivery/delivery.usage src/modules/statistics src/modules/accounts` in the API | 177 passed, 35 skipped (they need a database) |
| `vitest run src/usage src/types src/contracts` in the SDK                                               | 108 passed                                    |
| `vitest run src/usage` in the MCP server                                                                | 3 passed                                      |
| `vitest run` for usage, reports, fleet and dashboard charts in the web app                              | 280 passed                                    |
| `tsc --noEmit` of SDK, API, MCP server, CLI and web app                                                 | No errors                                     |
| ESLint on the changed files                                                                             | No errors                                     |

The API tests show that the parts of a day add up to the day, that each day has the same five keys, that a private account keeps its name to itself, and that currencies stay apart. The model tests cover weekly columns across the end of a year, "Other", the previous range and two currencies. A component test opens a URL with a range and a measure, and checks both requests.

With 200,000 daily rows in four organizations, a year by day and project takes about 500 ms and a month about 100 ms.

Existing expectations that changed:

| Test                                   | Change                                             | Why                      |
| -------------------------------------- | -------------------------------------------------- | ------------------------ |
| `ai-delivery-cost-data.test.tsx`       | `13.6k` instead of `13.6K`; expects "Open history" | One way to write a count |
| `ai-delivery/page.test.tsx`, two tests | Expects `historyIsOffered`                         | The page passes it       |

Not run: the app and its screenshots at 390 and 1440 pixels, light and dark, because it cannot sign in here and there is no browser. The layout is not checked by eye.

## Deviations

- `splitBy` refuses the grouping that `groupBy` already has, because each group would have one part.
- `splitGroups` and `currencies` are not in the Brief. The table and the figure per currency need them within two requests.
- The rows of projects and models lead to the AI delivery report. Roles, coding tools and accounts have no page that shows matching work, so their rows are plain. The name of a model leads to its catalog page, with the report beside it.
- A week goes from Monday to Sunday. The first and last week are cut by the range.
- A range that ends in the future ends today, so that "previous" compares ranges of real days.
- The chart uses `HatchColumns` directly instead of `trend.tsx`, which shows one series, and the table replaces `ranked-list.tsx`.

## Known limitations

- The change is shown also when one of the two ranges is incomplete. The line above the chart says how much is missing in the current one.
- A session that used two models counts in the rows of both, so the session column can add up to more than all sessions.
- The project filter lists the first 100 projects, as the report's does. A link to another project still works.
