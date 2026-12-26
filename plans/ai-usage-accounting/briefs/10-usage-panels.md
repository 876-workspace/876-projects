# Usage panels

## Objective

The page of a run, execution, brief, phase or plan shows what that work used, in one form that people recognise on each page.

## Scope

Read D05, D08 and D10, and `.agents/rules/frontend/index.md` first.

- New: `src/features/usage/work-usage-panel.tsx` and `work-usage-model.ts`
- Replaced by it: `ai-usage-summary.tsx` on Issue and Goal pages
- `src/features/delivery/components/timeline/timeline-usage-card.tsx`, `run-detail-panels.tsx`, `run-detail-data.tsx`
- `src/app/(app)/runs/executions/[executionId]/page.tsx`, `runs/briefs/[briefId]/page.tsx`, `projects/[projectId]/plans/[planId]/page.tsx` and its `phases` page

## UI specification

### Overview

One panel with the title "Usage". It uses `Card`, `SegmentedBar` from `src/design-system/data/dashboard-charts`, `Stat` and the existing tooltip. No new colour, size or component style.

### Layout

1. **Figures**, in one row on desktop and two columns on a phone: Tokens, API-price value, Paid.
2. **Token bar**: uncached input, cached, cache write, output, reasoning, from `tokenParts`.
3. **Breakdown**, a short list with tokens and API-price value per line.
4. **Note**, one line of small text, only when needed.

| Page | Breakdown |
| --- | --- |
| Run | Orchestrator, each worker, with its sub-agents below it |
| Execution | Own usage and "With sub-agents and child sessions"; then each agent |
| Brief | Each attempt, with its state |
| Phase and plan | Planning, Implementation, Review, Failed attempts |
| Issue and Goal | Models, as today |

Lists show five lines and then "Show all". Zero lines are left out.

### Content

| Situation | Text |
| --- | --- |
| Tooltip of API-price value | "List price on the developer's API for these tokens. Not your subscription bill." |
| Paid, estimated | "Paid (estimated)" |
| Paid, nothing charged | "0.00 USD" and the tooltip "Covered by a subscription" |
| Paid, unknown or restricted | The figure is left out |
| `unavailable` | "Usage is not available for this session." |
| `partial`, running | "So far. This session is still running." |
| `partial`, other reason, one execution | "Incomplete: " and the reason in plain words |
| `partial`, group | "Incomplete: 2 of 9 sessions." |
| Unpriced requests | "3 requests have no price and are not included." |

Reasons in plain words: `older-reader` "read by an earlier version"; `self-reported` "only reported by the agent"; `missing-counts` "some counts are missing"; `tool-total-higher` "the tool reports a higher total"; `file-missing` "the session file no longer exists".

A missing figure is "—" with a text for screen readers, never 0.

### Subscription share

Only on the execution page, below the figures: "About 5.00 USD of the Claude Max plan". The tooltip: "This work's part of the usage captured for the account in this period, 800.00 USD at API prices. Missing usage makes this figure too high." Hidden when the API returns null.

### Brief authoring

The Brief page names the session that wrote the Brief as a link: "Written in <session title>". It shows no amount for writing, because that session did other work too.

### Live runs

While a run is active, figures refresh with the page's existing polling. A changed number moves to its new value in 300 ms. With `prefers-reduced-motion` it changes at once. There is no other animation, no sound and no ranking.

### Accessibility

The bar has the accessible table of the existing card. The breakdown is a list with links. State is never shown by colour alone.

## Requirements

- The panel takes prepared data and does not fetch. `work-usage-model.ts` turns the API answer into lines and texts and is a pure module.
- Each page makes one usage request, beside its others, and shows the rest of the page without waiting for it. Use the page's existing pattern for sections that load later and for failures.
- A failed usage request shows the existing unavailable region and leaves the page working.
- The panel follows the module and permission checks of the Issue panel today. When usage tracking is off for the project, there is no panel.
- `AiUsageSummary` and helpers without a caller are deleted. The timeline card keeps its place and uses the same model.

## Out of scope

The history page, and charts over time.

## Verification

- Tests of `work-usage-model.ts`: each state in the content table that has its own branch, a run with nested agents, restricted cash.
- One component test: a failed request leaves the page readable.
- Run the app with seeded data if you can, and put screenshots of the five pages at 390 and 1440 pixels in the pull request, light and dark for one of them. Otherwise state that no screenshots were made.
- Typecheck and lint of the web app.

## Deliverables

The code, the tests, a changeset, and `plans/ai-usage-accounting/reports/10-usage-panels.md`.
