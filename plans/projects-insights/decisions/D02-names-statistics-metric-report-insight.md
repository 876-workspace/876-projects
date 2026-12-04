# Names: statistics, metric, report, insight

## Context

Owner, 2026-12-04: "view card" and "statistics card" don't capture what these cards are. "Widget" is already `@876/widgets` in the 876 ecosystem.

## Decision

- **Statistics** is the umbrella for metrics and reports, as in the 876 standard.
- A **metric** is one registered number with a key, unit, scope and calculation (open Issues, completion rate).
- A **report** is a code-defined table of records with grain, filters and export (PROJ-311).
- An **insight** is what the user sees: a tile that answers one question ("What's blocked?") from one or more metrics or a short list of records. Components are `Insight*` in `src/design-system/insights/`.
- A **dashboard** is a set of insights arranged on a page; custom dashboards come later (PROJ-313).

## Rationale

The names match 876, describe intent rather than shape, and avoid the Widgets product name.

## Alternatives considered

Widget, card, signal, KPI tile.

## Consequences

UI copy, components and docs use these words. The existing `InsightCard` (a callout-style card) is renamed or removed in Phase 3 so "insight" has one meaning.
