# Phase 8c: Usage summary, MCP `usage_summary`, and budget warnings

Size: S. Worker: Gemini (agy2). Index: `briefs/08-usage-foundation.md`. Depends on 08a (accepted).

## Goal

Agents and people can see usage totals and estimated cost by day, model, harness, project, user or Run, plus the latest limit readings. Orchestrators get one warning notice when a budget threshold is crossed. Proven by the API and MCP tests below.

## Context

- Tables (08a): `UsageObservation` (with `projectId`, `runId`, `modelKey`, `rawModel`, `harnessKey` and token columns) and `ExecutionUsage` (`calculatedCost`, `reportedCost`), plus `AgentLimitSnapshot`.
- User attribution: the Execution's user. Find a user field on `Execution` (`createdByUserId` or the session owner); if none exists, `groupBy=user` returns `unknown`, and say so.
- Budgets: preference `usage.budget` (`{ period: 'month', amount, currency, warnAtPercent[], mode }`) at organization, team or project scope (01b). Resolve it with `resolveForProject` (05b) per project, and once for the organization (no project).
- Notices: `EXECUTION_NOTICE_KINDS` gained `usage.budget-warning` (06b). Producer pattern: `apps/api/src/modules/delivery/delivery.notice-service.ts`. Recipients: open orchestrator Executions in the project. Find how `route.suspended` picks recipients ("every open execution that has had a child in the last 24 h") and reuse that selection.
- Texts:
  - `guidance/tools.md` §`usage_summary`;
  - `guidance/runtime-text.md` §6 (`usage.budget-warning`) and the new §15 below.

## Scope

You may change only: `apps/api/src/modules/delivery/delivery.usage.ts` (summary and budget functions), `delivery.notice-service.ts` (one producer), `delivery.routes.ts` and `delivery.controller.ts` (one route), `sdk/src/types.ts` (summary schema), `sdk/src/resources/delivery.ts` (one method), `mcp/src/usage-tools.ts` (new) and its test, `mcp/src/tool-definitions.ts` (one registration), `mcp/src/tool-policy.ts` (one entry), and tests.

## Steps

1. **Summary** `usageSummary(organizationId, query: { since: 'YYYY-MM-DD'; until?: 'YYYY-MM-DD'; groupBy: 'day' | 'model' | 'harness' | 'project' | 'user' | 'run'; projectId?; runId? })`:
   - Aggregate `UsageObservation` rows with `quality` in `reported` or `estimated` and `observedAt` within [since 00:00 UTC, until 24:00 UTC).
   - Group key: day (UTC), `modelKey ?? rawModel ?? 'unknown'`, harness, project, the user (via the Execution) or the run.
   - Each group: token sums and `estimatedCost`. Compute cost per observation with the same price function as 08a; export that function from `delivery.usage.ts` and reuse it, never duplicating the formula.
   - Also return `limits`: the latest `AgentLimitSnapshot` per `(harnessKey, windowKind, scopeModel)` across hosts, **without** `accountRef` or `hostId`.
   - Plus `costLabel: 'estimate'`.
2. **Route**: `GET /delivery/usage/summary`. SDK `delivery.usage.summary(org, query)`.
3. **Budgets**: `checkBudgets(tenantId, projectId)`, called at the end of `recordUsage` (08a). Never throws.
   - For the project's effective `usage.budget` (null → skip): month-to-date estimated cost for the project, using the summary function with `groupBy: 'project'`. Use the organization total when the budget's source scope is `organization`.
   - For each threshold in `warnAtPercent` that is now crossed and not yet notified this month, produce one `usage.budget-warning` notice with the §6 text: `{scope}` = project name or `organization`, `{period}` = `month`, `{amount}` and `{currency}` from the budget.
   - Track what was notified with an idempotent notice source key, `budget:<projectId or org>:<YYYY-MM>:<percent>` (use the notice table's existing dedupe or source field; check `ExecutionNotice` columns).
   - `mode: 'block-delegation'` blocking is **not** in this brief; record it as follow-up in the report.
4. **Runtime text §15** (already written by the orchestrator; copy exactly):

```
## 15. usage_summary text (Phase 08)

First line: `Usage {since} to {until} by {groupBy} (estimated cost at public prices, not a bill):`
One line per group: `- {key}: {input} in / {output} out tokens ({cached} cached), about {cost} {currency}` (cost with 2 decimals; `cost unknown` when no price).
Then, when limits exist: `Limits:` and one line per reading: `- {harness} {windowKind}{ (model)}: {usedPercent}% used{, resets {YYYY-MM-DD HH:MM} UTC}`.
```

5. **MCP `usage_summary`**: parameters and description from `tools.md`; text per §15; policy orchestrator plus full (read).

## Tests to write

1. The summary groups by model and by day with exact sums; `derived` observations are excluded; limits come back without account or host.
2. Budget: crossing 50% then 80% produces two notices with the exact text; a repeat in the same month produces none; no budget means nothing.
3. MCP: the exact §15 lines for two models and one limit reading.

## Done when

- `pnpm --filter @876/projects-api exec vitest run src/modules/delivery/delivery.usage.test.ts <notice tests>` passes. Observed.
- `pnpm --filter @876/projects-mcp exec vitest run src/usage-tools.test.ts` passes, and the MCP typecheck is clean. Observed.

## Report

`plans/preferences-and-planning-records/reports/08c-usage-summary-and-budgets-report.md`.
