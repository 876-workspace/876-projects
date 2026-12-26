# Usage by brief, phase, plan, session and agent

## Objective

The API, the client and MCP answer what a brief, phase, plan, session or single agent used, for itself and with everything below it.

## Scope

Read D03, D08 and D10 first.

- `sdk/src/types.ts`: `usageSummaryGroupBySchema`, `usageSummaryQuerySchema`, `usageSummaryGroupSchema`, `executionUsageRollupSchema`
- `apps/api/src/modules/delivery/delivery.usage.ts`, `delivery.repository.ts` (`findExecutionIdsWithDescendants`), `delivery.controller.ts`
- `mcp/src/usage-tools.ts`

## Requirements

### 1. Groupings

Add `brief`, `phase`, `plan`, `session`, `role`, `account`, `funding` and `agent`.

| Grouping | Key | Path |
| --- | --- | --- |
| `brief` | Brief id | `Execution.briefId` |
| `phase` | Phase id | `Brief.phaseId` |
| `plan` | Plan id | `PlanPhase.planId` |
| `session` | Harness session id | `Execution.harnessSessionId` |
| `role` | Role | `Execution.role` |
| `account` | Account id | Daily total; private accounts by D10 |
| `funding` | Funding | Daily total |
| `agent` | Native agent id, or `main` | Records, and only together with an execution filter |

- An execution without a Brief takes the Brief of its nearest ancestor that has one, so that helpers count for the work they helped. Without any, the key is `none`.
- The orchestrator's own usage is not divided over its Briefs. It has no Brief and stays under `none`, and a plan shows it as "Orchestration" through the plan's Runs (section 3).
- Each group has a `label`: the title of the brief, phase or plan, the account's name, or the session's title. The caller no longer has to look it up. A record the viewer may not read has no label.
- `agent` reads the records of one execution. Reject it without `executionId` with the error form that the route uses for other invalid queries.

### 2. Filters

Add `briefId`, `phaseId`, `planId`, `executionId`, `sessionId`, `accountId` and `role`. Several filters together mean all of them. Each filter checks that the viewer may read the record's project, as the existing ones do, and answers not found otherwise. A filter by a private account of another person answers not found.

`descendants=include|exclude` chooses whether children of the matching executions count. The default is `include`, as today. Every execution counts once, even when both it and its parent match.

### 3. Work in a plan

`planId` matches executions whose Brief belongs to the plan, and the executions of the Runs of that plan. Look up how a Run points to its plan or Issue today (`plans.prisma`, `manifest.json` import) and use that link. State it in the report.

`stage` is one more grouping, for the panels of Phase 10:

| Stage | Executions |
| --- | --- |
| `failed` | Status failed, killed or quota-exhausted, whatever the role |
| `planning` | Role orchestrator or researcher |
| `implementation` | Role implementer |
| `review` | Role reviewer or verifier |
| `other` | Any other role |

The first matching row wins, so each execution has one stage. Take the names of statuses and roles from the code; a list there decides over this table.

### 4. Direct and inclusive

`GET /delivery/executions/:executionId/usage` returns:

```ts
{
  executionId: string
  own: UsageFigures
  /** With all descendant executions. Equal to `own` without children. */
  inclusive: UsageFigures
  agents: { agentId: string | null; requests: number; figures: UsageFigures }[]   // own requests, main thread first
  continuationOf: string | null
  subscriptionShare: SubscriptionShare | null
}
```

`UsageFigures` is one shared schema for the tokens, amounts, counts and completeness of Phases 2 and 6. Use it for groups, rollups and reports, so that a field has one name everywhere. `inclusive` is `partial` when any descendant is not complete.

A continuation is not a child. It shows its own usage and points to the earlier attempt; the run's total includes both.

### 5. MCP

`usage.summary` accepts the new groupings and filters, among them `brief`, `phase`, `plan`, `execution` and `issue` by key or id. Its description names them in one sentence. Show labels, not ids. At most 25 groups are printed, largest API-price value first, with a last line for the rest and its total. An answer to "what did this run use" takes one call.

## Constraints

- No column for Briefs, phases or plans in the usage tables. The link is joined, so that moving a Brief moves its usage.
- No group shows a figure from a project the viewer cannot read, also not inside "rest" or a total.

## Out of scope

Screens.

## Verification

- A database test with one run: an orchestrator, two workers on two Briefs, a sub-agent inside one worker, a child execution without a Brief, a failed attempt and its continuation. Check own and inclusive figures, `brief`, `phase`, `plan`, `role` and `stage`. The groups of every grouping add up to the same run total.
- A Brief that moves to another phase.
- Access: another project, a private account, a filter on each.
- MCP: a key and an id, more than 25 groups.
- Typecheck of `sdk`, the API, `mcp` and the web app.

## Deliverables

The code, the tests, a changeset, and `plans/ai-usage-accounting/reports/09-usage-by-brief-phase-plan-session-and-agent.md`.
