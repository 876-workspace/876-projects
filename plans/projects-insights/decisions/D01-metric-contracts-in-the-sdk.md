# Metric contracts live in the Projects SDK, calculated by the API statistics module

## Context

The web app holds copies of the 876 metric contracts (`src/lib/metrics/definition.ts`, `result.ts`, `src/lib/reports/periods.ts`). The API can't import from the web app, and Projects must not import private 876 packages.

## Decision

- Move the three contract files into the SDK as `sdk/src/metrics/` and export them as `@876/projects/metrics`. Delete the web copies and point their importers at the SDK. No re-exports.
- Scopes become `organization`, `project`, `goal`, `team`, `user` (Projects resource scopes). `platform` is dropped until the Console adapter (PROJ-312) needs it.
- Definitions and the registry live in the SDK (`sdk/src/metrics/registry/`). Calculations live in `apps/api/src/modules/statistics/`. One endpoint takes a batch of up to 12 metrics, like 876.
- Values keep the 876 encoding: integer strings; percent in basis points (`"2834"` is 28.34%); duration in seconds.
- Project progress keeps `GET /projects/:id/progress`. Metrics that describe it call the same service function, so the overview and the metrics can't disagree.

## Rationale

One contract for the charts already in the design system, one calculation per number, and the same shape Console will need through the hosted adapter.

## Alternatives considered

- Import `@876/core/metrics`: breaks the standalone repository.
- A separate dashboard endpoint per page: duplicates calculations, the problem being fixed.

## Consequences

Every new module declares its metrics in the registry. Reports (PROJ-311) will reuse the same calculation functions.
