# The platform AI view shows aggregates only

## Context

The owner wants the 876 platform side to see which models are used most across organizations. `apps/api/src/modules/statistics/platform-statistics.*` already serves cross-organization metrics under `/v1/platform/metrics/*`, behind `requireInternalKey`, read by Console. The catalog tables have no tenant, so models, families and developers are the same keys in every organization.

## Decision

- Add platform metrics to `sdk/src/metrics/registry/platform.ts`: `ai-executions` (count, breakdowns `model`, `model-family`, `model-developer`, `harness`, `reasoning`), `ai-organizations-by-model` (distinct organizations per model), `ai-api-equivalent-cost` (sum, breakdown `model-developer`).
- Results never include organization names, IDs, Issue titles or execution content. A breakdown by organization is not offered.
- The same metrics are available per organization through the existing organization statistics scope.
- Self-hosted installations report nothing to 876. Any future cross-installation reporting needs its own opt-in design.

## Rationale

Aggregates answer the owner's question without exposing customer work.

## Alternatives considered

- A per-organization table for platform operators: more than the question needs, and a privacy risk.

## Consequences

Phase 12.
