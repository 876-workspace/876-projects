---
brief: 08c-usage-summary-and-budgets
status: complete
result: Usage summary API/SDK/MCP tool and budget threshold warning notices are implemented and verified.
worker:
  harness: agy
  account: agy2
  model: gemini-3.8-flash-high
  effort: high
started: 2026-11-09T23:53:05Z
ended: 2026-11-10T00:22:30Z
attempt: 1
---

# Phase 8c report: Usage summary, MCP `usage_summary`, and budget warnings

## Outcome

Complete. `usageSummary` in `delivery.usage.ts` aggregates `reported` and `estimated` `UsageObservation` rows within `[since 00:00 UTC, until 24:00 UTC)` by `day`, `model`, `harness`, `project`, `user`, or `run`, computing estimated cost per observation via the exported `observationCost` helper from 08a and returning the latest `AgentLimitSnapshot` per `(harnessKey, windowKind, scopeModel)` without `accountRef` or `hostId`. `GET /delivery/usage/summary`, `delivery.usage.summary(org, query)` in the SDK, and the MCP `usage_summary` tool (formatted per `guidance/runtime-text.md` §15 and registered with `orchestratorRead('projects.read')` policy) are wired and tested. `checkBudgets(tenantId, projectId)` runs at the end of `recordUsage` without ever failing `recordUsage`, resolving `usage.budget` via `resolveForProject` and emitting `usage.budget-warning` notices with `dedupeKey: budget:<projectId or org>:<YYYY-MM>:<percent>` to open parent Executions.

## Changes

| Path | Change |
| ---- | ------ |
| `apps/api/src/modules/delivery/delivery.usage.ts` | Exported `observationCost`; added `usageSummaryQuerySchema`, `usageSummary`, and `checkBudgets`; wired `await checkBudgets(tenant.data.id, projectId)` at the end of `recordUsage` |
| `apps/api/src/modules/delivery/delivery.notice-service.ts` | Added `produceBudgetWarningNotice` for `usage.budget-warning` notices using `findOpenParentExecutionIds` (last 24 h, capped at 50) and `dedupeKey: budget:<scopeKey>:<YYYY-MM>:<percent>` |
| `apps/api/src/modules/delivery/delivery.routes.ts` | Added `GET /delivery/usage/summary` route |
| `apps/api/src/modules/delivery/delivery.controller.ts` | Added `usageSummary` controller handler |
| `apps/api/src/modules/delivery/delivery.usage.test.ts` | Added unit tests for `usageSummary` (grouping by model and day, excluding `derived` observations, omitting `accountRef`/`hostId` on limits) and `checkBudgets` (50%/80% threshold crossings, idempotency within the same month, null budget) |
| `apps/api/src/modules/delivery/__tests__/delivery.notices.test.ts` | Added unit test for `produceBudgetWarningNotice` |
| `sdk/src/types.ts` | Added `usageSummaryGroupBySchema`, `usageSummaryQuerySchema`, `usageSummaryGroupSchema`, `usageLimitReadingSchema`, `usageSummarySchema`, and corresponding TypeScript types |
| `sdk/src/resources/delivery.ts` | Added `delivery.usage.summary(organizationId, query, options)` |
| `mcp/src/usage-tools.ts` | Created `usage_summary` MCP tool and `formatUsageSummary` formatter per `guidance/tools.md` and `guidance/runtime-text.md` §15 |
| `mcp/src/usage-tools.test.ts` | Added unit tests for `usage_summary` schema/descriptions, §15 formatting for two models and one limit reading, handler invocation, and tool policy |
| `mcp/src/tool-definitions.ts` | Registered `registerUsageTools(server, client, config)` |
| `mcp/src/tool-policy.ts` | Added `usage_summary: orchestratorRead('projects.read')` |
| `mcp/src/server.test.ts` | Updated registered tool count (203 → 204) and tool name list to include `usage_summary` |

## Contracts added or changed

- Endpoint: `GET /v1/organizations/:organizationId/delivery/usage/summary` (`since`, `until?`, `groupBy?`, `projectId?`, `runId?`).
- SDK method: `client.delivery.usage.summary(organizationId, query, options)` and schemas `usageSummaryGroupBySchema`, `usageSummaryQuerySchema`, `usageSummaryGroupSchema`, `usageLimitReadingSchema`, `usageSummarySchema` in `sdk/src/types.ts`.
- API functions: `observationCost`, `usageSummary`, `checkBudgets` in `apps/api/src/modules/delivery/delivery.usage.ts`; `produceBudgetWarningNotice` in `apps/api/src/modules/delivery/delivery.notice-service.ts`.
- MCP tool: `usage_summary` (`since`, `until?`, `groupBy?`, `project?`, `run?`) with policy `orchestratorRead('projects.read')`.

## Decisions taken and deviations

- **User attribution (`groupBy: 'user'`)**: `Execution` in `delivery.prisma` has no direct `createdByUserId` column, but links to `harnessSession` (`HarnessSession?`), which has `userId: String?`. `usageSummary` selects `execution.harnessSession.userId` and falls back to `'unknown'` when no session owner is present.
- **Notice deduplication**: `ExecutionNotice` has `dedupeKey` with `@@unique([tenantId, dedupeKey])` and `createExecutionNotice` uses `createMany({ skipDuplicates: true })`. `produceBudgetWarningNotice` uses `dedupeKey: budget:${scopeKey}:${month}:${percent}` where `scopeKey` is `projectId` (for project-scoped budgets) or `'org'` (for organization-scoped budgets), ensuring at most one warning notice per threshold per month across open orchestrator Executions.

## Verification

| Command | Result | Observed / not run / could not run here |
| ------- | ------ | --------------------------------------- |
| `pnpm --filter @876/projects-api exec vitest run src/modules/delivery/delivery.usage.test.ts src/modules/delivery/__tests__/delivery.notices.test.ts` | 2 passed (30 tests) | observed |
| `pnpm --filter @876/projects-mcp exec vitest run src/usage-tools.test.ts src/server.test.ts` | 2 passed (13 tests) | observed |
| `cd /root/projects/876-projects/mcp && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit` | exit 0 (0 errors) | observed |
| `pnpm exec prettier --write <changed files>` | exit 0 | observed |
| `pnpm exec eslint <changed files>` | exit 0 (0 errors, 3 pre-existing warnings in `delivery.controller.ts`) | observed |
| `tsc --noEmit` in `sdk` and `apps/api` | not run | could not run here (host memory limit per `00-shared-rules.md` §4) |

## Out-of-scope edits

none

## Not done

none (note: `mode: 'block-delegation'` enforcement when a budget is exceeded is out of scope for 08c per brief step 3 and is recorded below as a follow-up).

## Notes for the orchestrator

- Follow-up item per brief step 3: `usage.budget` with `mode: 'block-delegation'` currently emits threshold warnings via `checkBudgets`; blocking new delegations when `cost >= amount` is deferred to a follow-up.
- `Execution` does not have a direct `createdByUserId` column; `usageSummary` attributes `groupBy: 'user'` via `execution.harnessSession.userId` and falls back to `'unknown'` when absent.

## Orchestrator review

Accepted (attempt 1). API delivery 737 passed, MCP 729 passed, MCP and CLI typecheck clean (observed). The SDK `client.test.ts` namespace failure comes from 17b's new `reviews` resource, not this brief.
