# Reports are defined in code and share the metric calculations

## Decision

- Report definitions live in `sdk/src/reports/` (ported from the 876 `@876/core/reports` contract: definition, query, result, registry, CSV). Execution lives in `apps/api/src/modules/reports/`.
- A metric and the report it drills into use the same repository function, so a dashboard total equals the report total. A test proves it for each pair.
- Every report declares its grain, date field and lifecycle inclusion, and states them in its help text.
- One run endpoint and one export endpoint serve every report. The existing per-report endpoints and SDK methods are deleted once their pages use the run endpoint (pre-launch: no compatibility routes).
- "Reports" in navigation means analytical reports. Agent artifacts (execution, fix, verification and recovery reports) stay in Delivery under "Execution reports".

## Rationale

This is the 876 standard (PR #638, #927). It removes the in-browser metric building in `src/features/reports/dashboard-metrics.ts`.

## Consequences

Phase 9 also checks the reported defects: the work report's date range, health progress counting closed rather than completed, workload's zero planned minutes, and budget variance's per-project billing calls.
