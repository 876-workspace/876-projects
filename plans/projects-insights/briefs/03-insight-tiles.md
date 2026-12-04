# Add insight tiles to the Projects design system

Issue: PROJ-306 · Plan: Projects statistics and insights, Phase 3 · Worker: Gemini Neon high (agy1-3-neon)

## Objective

One small set of components renders every statistic in Projects: a tile frame, a headline value with context and change, a grid, a progress bar, a status breakdown and an attention list. Each one has visibly different loading, ready, empty, error, unavailable and stale states. Pages will be moved onto them in later phases; this phase builds them and a gallery.

## Where you work

Only in `/root/wt/projects-insights` (branch `feat/projects-insights`; `node_modules` linked). Phase 1 is finished: metric contracts are in `@876/projects/metrics` (`sdk/src/metrics/`), with `MetricResult`, `MetricResultOk`, `metricChangeBasisPoints` and `metricChangeTone`. Another worker is changing list pages (`src/app/(app)/{issues,projects,goals,initiatives,plans}/**` and their filter bars). Don't touch them.

## What exists (verified 2026-12-04)

- `src/design-system/data/card.tsx` and `dashboard-tile.tsx` (`DashboardTile`: section with title, period, action, footer; surface classes `bg-panel border-line rounded-card ... shadow-(--console-shadow-card)`).
- `stat.tsx` (`Stat`: label, value `text-stat` or `text-display`, delta, hint).
- `insight-card.tsx` (`InsightCard`: a coloured callout with a pill and a heading). Only the design specimens use it.
- `hatch-bar.tsx` (`HatchBar`: meter with `tone` and optional target marker).
- `src/design-system/primitives/delta-pill.tsx` (direction and tone).
- `src/design-system/primitives/tone.ts`: tones `blue violet pink green amber teal slate`; aliases `positive=green`, `negative=pink`, `warning=amber`, `info=blue`, `neutral=slate`. Components set `data-tone` and read `--tone`, `--tone-fg`, `--tone-soft`, `--tone-line`, `--tone-tint`.
- Charts in `src/design-system/data/dashboard-charts/` (`Headline`, `SegmentedBar`, `Trend`, `DonutLegend`, `RankedList`, `GroupedBars`) already take a `MetricResult`. Their value formatter is `formatMetricValue` in `src/components/ui/dashboard/charts/model.ts` (count grouped; percent from basis points; duration from seconds).
- Typography tokens: `text-display`, `text-stat`, `text-heading`, `text-body`, `text-small`, `text-caption`. A test (`src/design-system/theme/no-raw-colours.test.ts`) fails on raw colours.
- The design gallery is `src/app/(app)/design/` with specimens in `_components/data-layout-specimens.tsx`. Fixtures: `src/design-system/data/dashboard-charts/metric-results.fixture.ts`.

## Naming (Decision D02)

A metric is one registered number. An insight is the tile a person reads; it answers one question. Components are named `Insight*`. Remove `InsightCard` and its specimen so "insight" has one meaning, and move its callout look to `Callout` if anything still needs it (nothing does today).

## Requirements

Create `src/design-system/insights/` with an `index.ts`:

1. `InsightTile`: a frame built on the `DashboardTile` surface.
   - Props: `title`, optional `description` (shown in a tooltip from an info button, never as body text), optional `period` label, optional `action` (a link such as "View Issues"), `size` (`compact | standard | wide`), and `state`.
   - States: `{ kind: 'loading' } | { kind: 'ready' } | { kind: 'empty', message } | { kind: 'error', message, onRetry? } | { kind: 'unavailable', reason } | { kind: 'stale', asOf }`.
   - Loading keeps the tile's height with `Skeleton`. Error and unavailable show a dash instead of a number, plus the message in `text-small text-fg-muted` and an icon. Stale shows the value and "As of <time>".
   - Compact padding is 12px and standard 16px, using the existing spacing classes the Card uses.
2. `InsightValue`: the headline number.
   - Props: `value` (formatted string), optional `context` ("of 187", "across 4 projects"), optional `change` (`{ text, tone: 'good' | 'bad' | 'neutral', direction }` rendered with `DeltaPill`), optional `tone` for the number when it signals attention (`warning`, `negative`).
   - Use tabular numerals. A zero renders in `text-fg-muted`.
3. `InsightGrid`: responsive grid. Phones get two columns for compact tiles and one for standard; `sm` gets three and `lg` four. Gap 12px. A `wide` tile spans the row.
4. `InsightProgress`: `HatchBar` plus "52 of 187 done" and the percent.
   - Props: `completed`, `total`, optional `segments` for a stacked breakdown, each `{ key, label, value, tone }`.
   - `total = 0` shows the empty state "Nothing to measure yet", never 0%.
5. `InsightBreakdown`: a labelled segmented bar with a legend row (label, value, share).
   - Takes segments or a `MetricResultOk` whose first group has a `breakdown`.
   - It hides zero segments from the bar but lists them collapsed as "+3 with none".
6. `InsightList`: a compact list for attention and recent items.
   - Rows: `{ key, href, title, meta?, tone? }`.
   - Props: `maxItems` (default 5) and a "See all N" link.
   - Empty state: one line of text.
7. `InsightZeroSummary`: when every value in a group is zero, render one line ("No runs yet") instead of a row of zeros. Pages decide when to use it.
8. `metricInsight(result, options)`: a helper that maps a `MetricResult` to `{ state, value, context, change }`.
   - `options`: `{ label, direction, unitLabel?, formatter? }`.
   - Formatting uses `formatMetricValue`.
   - Change uses `metricChangeBasisPoints` and `metricChangeTone` (text like "+12% vs last 30 days").
   - An `unavailable` result maps to the unavailable state with its message. `metrics/module-disabled` reads "Turned off for this organization" and `metrics/forbidden` reads "You don't have access".
   - It never yields "0" for an unavailable result.
9. Gallery: add an "Insights" section to the design page showing every component in every state, light and dark, at a phone width and a desktop width, using fixtures. Add fixtures next to the existing metric fixtures.
10. Tests (vitest and Testing Library, like `dashboard-tile.test.tsx`):
   - every state of `InsightTile`;
   - `metricInsight` for ok, ok with comparison, unavailable, module-disabled and a percent value;
   - `InsightProgress` with total 0;
   - `InsightBreakdown` hiding zero segments;
   - accessibility: a meter role with a value; colour is never the only signal (tone also changes an icon or text).

## Visual rules

- Restrained surfaces: one border, no nested cards, and no shadow inside a tile.
- Title is `text-small font-medium text-fg-muted`; value is `text-stat`; context is `text-caption text-fg-muted`.
- Tones: positive for done, warning for blocked or at risk, negative for failures, info for active work, neutral otherwise.
- Phone: no horizontal overflow at 360px; touch targets at least 44px for links.

## Constraints

- Don't edit `src/design-system/theme/tokens.css` (another branch changes it). If you need a variable, use an existing token or add it to `src/design-system/theme/components.css` under a `[data-slot='insight-*']` selector.
- Don't edit `src/features/**` or `src/app/(app)/**` pages except the design gallery.
- Heavy commands only through `eight76 heavy`; vitest by path with `--maxWorkers=1`.
- Don't commit, push, switch branches, stash or reset.

## Out of scope

Page adoption, data fetching, the metric endpoint, charts beyond what `dashboard-charts` already has.

## Verification

Report real output for:

- web `NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit -p tsconfig.json`
- `npx vitest run src/design-system/insights src/design-system/data src/design-system/theme --maxWorkers=1`
- `npx eslint src/design-system/insights`

## Deliverables

Write `plans/projects-insights/reports/03-insight-tiles.md` (Summary, Changes, Changed files, Verification table, Deviations, Known limitations), with each component's props listed in one line apiece so later phases can use them without reading the code.
