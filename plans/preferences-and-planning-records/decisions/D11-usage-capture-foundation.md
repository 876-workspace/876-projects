---
id: D11
status: proposed
date: 2026-11-09
---

# D11: Usage capture: T3's two planes, deduped observations on Executions

## Context

T3 Code (`pingdotgg/t3code`, read 2026-11-09) has two planes. **Usage** is token history scanned from local harness files and bucketed by day or hour × provider × model, with cost source `providerReported | modelPriced | unpriced` and fingerprinted sources. **Limits** are subscription windows with `usedPercent` and `resetsAt`. 876 has `ExecutionUsage` (one row per execution), `ModelCall`, `AiModelRoutePricing` (time-versioned) and `AgentRouteHealth`, but nothing fills usage from harness files. The Codex draft added source-event dedupe, quality, pricing version, parent/child rules and privacy.

## Decision

- New `UsageObservation`, unique by `(tenantId, source, sourceEventId)`, so a live event and a later history scan count once. It records `quality: reported | derived | estimated | unavailable`.
- `ExecutionUsage` becomes the per-execution rollup with `calculatedCost` and the pricing row used. `reportedCost` is never overwritten.
- Each Execution counts only its own observations. Cumulative parent totals that include subagents are `derived` and excluded from sums.
- The daemon reads Claude Code and Codex history first. It never estimates tokens from text.
- New `AgentLimitSnapshot` for subscription windows. Account identifiers are hashed.
- Privacy: `usage.tracking` gates reads. Personal subscription details are never exposed to the organization.
- Labels always separate measured tokens, estimated cost, provider-reported cost and limits. Billing owns real charges. Budgets block only launches 876 makes; elsewhere they are advisory.

## Why

The approach is proven by T3, fills existing tables, and attributes usage to Issues, Plans, Briefs and models, which T3 cannot do.
