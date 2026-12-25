# Usage history

## Objective

A person can see their organization's AI usage over weeks and months, in tokens, API-price value or cash, and find what caused a change.

## Scope

Read D05, D08 and D10, and `.agents/rules/frontend/index.md` first.

- New page `src/app/(app)/fleet/usage/history/page.tsx` and `src/features/usage/history/`
- `src/features/fleet/fleet-tabs.tsx`
- `src/features/reports/components/ai-delivery-cost-data.tsx`: link to the page, and the shared figures
- The usage summary endpoint gets a second grouping

## UI specification

### Overview

A fourth Fleet tab, "History", after "Usage". It has the same module, permission and feature flag as Fleet usage. "Usage" stays the page for what is left on each account.

### Layout

1. **Controls**: a date range (7 days, 30 days, 90 days, this month, custom up to 366 days), the measure (Tokens, API-price value, Paid), the breakdown (Project, Model, Role, Coding tool, Account), and a project filter.
2. **Figures** for the range and the change from the previous range of the same length: Tokens, API-price value, Paid, Cache hit rate.
3. **Chart**: one column per day, stacked by the five largest groups and "Other". From 91 days, one column per week.
4. **Table**: every group with tokens, cached share, API-price value, Paid and sessions. It sorts by the chosen measure. A row leads to the matching runs or report where such a page exists.

Controls live in the URL, so a link opens the same view. The default is 30 days, API-price value, by project.

### States

| State | Shown |
| --- | --- |
| No usage in the range | The existing empty component: "No usage in this period." |
| Tracking is off | "Usage tracking is off for this organization." and a link to the setting for people who may change it |
| Some sessions incomplete | "Incomplete: 12 of 340 sessions." above the chart |
| Paid is restricted | The measure "Paid" is not offered |
| More than one currency | A figure per currency, and a selector for the chart |
| Previous range without usage | No change figure |
| Request failed | The existing failure notice with "Try again" |

A day without data is an empty column and is described as "No usage".

### Phone

Controls scroll in one row or open in the existing sheet. The chart keeps its height and shows fewer date labels. The table becomes the existing list rows.

### Accessibility

The chart has a table with the same numbers, through `sr-table.tsx`. Series differ by order and legend text and not only by colour.

## Requirements

### 1. Data

- Extend the summary query with `splitBy`, which accepts the values of `groupBy` except `agent` and `stage`. Each group then has `split: { key, label, figures }[]`. The page asks for `groupBy=day` with `splitBy=<breakdown>`, and once more for the previous range without a split.
- The server returns the 5 largest keys of `splitBy` over the whole range by API-price value, and adds the rest as `other`. The page can ask for another measure with `rankBy`.
- Days are UTC. Write "Days in UTC" beside the range.
- One view makes at most two usage requests. Changing the measure makes none when the answer already holds it.

### 2. Reports

The AI delivery report keeps its place. Its token and cost tiles use `UsageFigures` and the same model functions, and "Open history" leads here with the same range and project.

### 3. Charts

Use `src/design-system/data/dashboard-charts` (`trend.tsx`, `hatch-columns.tsx`, `ranked-list.tsx`) and `src/components/ui/dashboard/charts`. Extend one of them if stacked columns are missing. Do not add a chart library. Numbers move as in Phase 10, and columns do not animate.

## Constraints

No leaderboard: people are not a breakdown on this page. The API's `user` grouping stays as it is.

## Out of scope

Export, forecasts, alerts, and hours.

## Verification

- Model tests: weekly columns across a year's end, the "Other" group, the previous range, two currencies.
- API test: `splitBy` adds up to the group; the five largest are the same on each day; access to projects and accounts.
- One component test: a URL with a range and a measure opens that view.
- Screenshots at 390 and 1440 pixels, light and dark, if you can run the app.
- Typecheck and lint.

## Deliverables

The code, the tests, a changeset, and `plans/ai-usage-accounting/reports/11-usage-history.md`.
