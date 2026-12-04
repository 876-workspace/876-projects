# Console reads Projects statistics through the hosted adapter

## Decision

- Projects owns its metric definitions and calculations.
- `packages/projects-hosted` in the 876 repository gains a statistics source that calls the Projects metric endpoint and translates results to `@876/core/metrics` shapes.
- Console registers a Projects product manifest beside Invoice (`apps/console/src/lib/statistics/products.ts`).
- Platform scope carries counts only: organizations using Projects, active Projects, Issues created, executions recorded. Issue content, prompts, session text and source code never cross.

## Consequences

Projects needs an operator-only platform query (counts across organizations), guarded by the internal key, added in Phase 16.
