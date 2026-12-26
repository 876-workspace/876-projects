# Usage panels

## Summary

The pages of a run, a session, a Brief, a plan and its phases have one panel, "Usage", in one form. It replaces the one on Issues and Goals. It shows tokens, their API-price value and what was paid, the parts of the tokens, who used them, and one line about what is missing.

## Changes

- **Model.** `work-usage-model.ts` is a pure module. It turns an answer of the API into the figures, lines and texts of the panel. A missing figure is a dash with the words "Not known" for screen readers.
- **Panel.** `work-usage-panel.tsx` takes prepared data and does not fetch. The figures and the token bar are parts of their own, and the usage card of the timeline uses the same ones.
- **Loading.** `WorkUsageData` stands in its own Suspense boundary. A failed request shows the existing unavailable region with "Try again". Without a session, or when usage tracking is off for the project, there is no panel.
- **One request per page.** The run page asked for usage by model over a window of dates; it now asks once by session and without dates, for its header, its timeline and its panel. A session page asks for that session only. An Issue and a Goal asked three times and now ask once.
- **Timeline card.** It shows the figures of the selected session. Before, it mixed counts from the runtime, from tasks and from the whole run, which could differ from each other.
- **Brief.** The page names the session that wrote it, with a link and without an amount.
- **Amounts** are written as `3.40 USD` everywhere, as in the Brief. They were written as `$3.40` before.
- **Movement.** A number that changes moves to its new value in 300 ms, and at once with `prefers-reduced-motion`.
- **Permission.** The Goal page checks `delivery.view` before it shows usage, as the Issue page does. It did not before.

## Changed files

- New in `src/features/usage`: `work-usage-model.ts`, `work-usage-panel.tsx`, `work-usage-data.tsx`, `load-work-usage.ts`, `usage-figures.tsx`, `token-bar.tsx`, `moving-number.tsx`, and two tests
- Removed: `src/features/delivery/components/ai-usage-summary.tsx` and its test
- `src/features/delivery/components/`: `timeline/timeline-usage-card.tsx`, `timeline/timeline-model.ts`, `timeline/run-timeline-workspace.tsx`, `timeline/timeline-header.tsx`, `timeline/agent-timeline.tsx`, `run-detail-data.tsx`, `run-detail-panels.tsx`, `run-record-header.tsx`, `execution-detail-data.tsx`, `brief-detail-view.tsx`; `lib/load-run-detail.ts`, `lib/load-execution-detail.ts`
- Pages of Issues, Goals, Briefs, plans and phases
- `src/features/usage/usage-amounts.ts`, `src/types/delivery-run-detail.ts`, `.changeset/usage-panels.md`

## Verification

| Command | Result |
| --- | --- |
| `vitest run src/features/delivery src/features/usage src/features/reports src/features/lists` | 342 passed |
| `vitest run` for the pages of runs, goals, issues and projects, and the plan features | 101 passed |
| `tsc --noEmit` of the web app | No errors |
| ESLint on the changed files | No errors |

`work-usage-model.test.ts` covers each state of the content table that has its own branch, a run with nested sessions, and a restricted payment. `work-usage-data.test.tsx` renders a page whose usage request fails.

Existing expectations that changed:

| Test | Change | Why |
| --- | --- | --- |
| `ai-usage-summary.test.tsx` | Removed | The component is gone; the model test covers its states |
| `timeline-usage-card.test.tsx` | Rewritten | The card takes the figures of a session |
| `agent-timeline.test.tsx`, three tests of `buildUsageBreakdown` and `buildUsageSummaryQueryForRun` | Removed | The functions are gone |
| `agent-timeline.test.tsx`, two others, `execution-detail-data.test.tsx` | Wait for the usage card; `0.01 USD` | The card reads its own request |
| `ai-delivery-data.test.tsx`, `ai-delivery-cost-data.test.tsx` | `2.50 USD`, `3.00 USD` | One way to write an amount |

Not run: the app and its screenshots, because it cannot sign in here and there is no browser. The layout at 390 and 1440 pixels, and light and dark, are not checked by eye.

## Deviations

- `SegmentedBar` of the dashboard charts is made for unpaid invoices ("Total unpaid", "Overdue"). The panel uses the token bar of the existing timeline card, now a component of its own. `Stat` is made for the large numbers of a dashboard and does not fit three times into the side column; the figures keep the form of the timeline card.
- The phases page lists the phases with their figures instead of the kinds of work. The plan page beside it shows the kinds of work, and doing so for each phase would need one request per phase.
- The runs and session pages have no polling today, so nothing refreshes by itself. The numbers move when the page's data is read again.
- The Issue and Goal panel no longer shows the reasoning effort and the cache hit rate. They needed two more requests, and the panel has one form on every page.
- A native sub-agent has the name "Sub-agent 1", because the tools give only an id.
- A plan can also have the line "Other", for the role `documenter`.

## Known limitations

- On a run, sub-agents inside a session count in the line of that session. The page of the session shows them one by one.
- The page of a session shows the figures of that session in the timeline card. For another one it links to its page.
