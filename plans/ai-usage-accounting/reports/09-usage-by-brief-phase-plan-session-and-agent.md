# Usage by brief, phase, plan, session and agent

## Summary

The API, the client and MCP answer what a Brief, phase, plan, session or single agent used, for itself and with everything below it. Each group has a name, and no figure of a project or a private account that the viewer may not see is in a group, a rest or a total.

## Changes

- **Groupings.** `brief`, `phase`, `plan`, `session`, `role`, `account`, `funding`, `stage` and `agent`. All but `agent` are one entry each in `groupingOf` (`delivery.usage-aggregate.ts`), which gives the key in SQL. Nothing about Briefs or plans is stored with usage, so a Brief that moves takes its usage along.
- **Brief of a helper.** An execution without a Brief takes the one of its nearest ancestor. Without any, the key is `none`.
- **Work in a plan.** A Run points to its plan with `Run.planId`; the manifest import and the adoption of a plan set it. `planId` matches the executions of those Runs and every execution whose Brief is in a phase of the plan.
- **Filters.** `briefId`, `phaseId`, `planId`, `executionId`, `sessionId`, `accountId`, `role` and `descendants`, in `delivery.usage-filters.ts`. Work that does not exist and work that the viewer may not read give the same answer. `issueId` and `planId` also take a key, `briefId` a key and `phaseId` a number when the plan is named too.
- **Limit.** `limit` returns the largest groups by API-price value and `rest` for the others, added up in SQL so that a session in several of them counts once.
- **Sessions without usage.** An execution that ran and has no record counts as an incomplete one, in its group and in the total (D08). It was not counted at all before, so a group could look complete.
- **One execution.** `GET /delivery/executions/:executionId/usage` returns `own`, `inclusive`, `agents`, `continuationOf` and `subscriptionShare`. `inclusive` leaves out projects that the caller may not read.
- **MCP.** `usage.summary` takes the new groupings and filters, shows names, prints a total, and at most 25 groups.
- **One list.** The failed statuses of an execution are in the SDK now (`FAILED_EXECUTION_STATUSES`); the statistics use the same list.

## Changed files

- `sdk/src/types.ts`, `delivery-enums.ts`, `index.ts`, `contracts.ts`
- `apps/api/src/modules/delivery/delivery.usage-{filters,labels,agents}.ts` (new), `delivery.usage-{aggregate,daily}.ts`, `delivery.usage.ts`, `delivery.controller.ts`, `delivery.routes.ts`, `apps/api/src/http/errors.ts`
- `apps/api/src/modules/statistics/{statistics,execution-flow}.repository.ts`
- `mcp/src/usage-tools.ts`
- `apps/api/vitest.delivery-db.config.ts`, `src/features/usage/usage-figures-fixtures.ts`, `.changeset/usage-groupings.md`

## Verification

| Command | Result |
| --- | --- |
| `vitest run -c vitest.delivery-db.config.ts` for usage, runtime usage and fleet ownership, on a throwaway Postgres 16 | 42 passed |
| `vitest run` for `delivery.usage*`, `delivery.accounts`, `statistics` in `apps/api` | 187 passed |
| `vitest run src/http` in `apps/api` | 103 passed |
| `vitest run src/usage src/delivery src/accounts.test.ts` in `sdk` | 53 passed |
| `vitest run src/usage-tools.test.ts src/gateway src/operations` in `mcp` | 258 passed, 3 expected failures that were there before |
| `vitest run src/features/usage src/features/delivery/components src/features/reports 'src/app/(app)/runs'` | 202 passed |
| `tsc --noEmit` in `sdk`, `apps/api`, `mcp`, `cli` and the web app | No errors |
| ESLint on the changed files | No errors |

`delivery.usage-groupings.integration.test.ts` runs one Run on a real database: an orchestrator, two workers on two Briefs, a sub-agent inside one worker, a child without a Brief, a failed attempt, its continuation, and a reviewer without any usage. Every request has another power of two as its tokens, so each sum shows exactly what it holds. All groupings except `agent` add up to the same total.

Times of `aggregateUsage` on 200,000 generated daily rows and 40,000 executions: a year by model 265 ms, a year by Brief 131 ms, a month by day 34 ms, one project by stage 27 ms, one Run by execution 5 ms.

Existing expectations that changed:

| Test | Change | Why |
| --- | --- | --- |
| `mcp/src/usage-tools.test.ts`, "has exact description…" | Removed | It repeated the text of the description and caught nothing |
| `mcp/src/usage-tools.test.ts`, the two others | New output | Total line, names and rest |
| `delivery.usage-money.integration.test.ts` | Reads `own`; a group has `label` | New shape of the answer |
| Web tests with usage groups | Type of a fixture only | A group has `label` |

Not run: the MCP tool against a running API.

## Deviations

- `failed` includes `interrupted`, because the list of failures in the code does.
- `planner` counts as planning. The code has this role, and the table in the Brief does not name it. `documenter` is `other`.
- `since` is optional when a filter names some work, so that one call answers "what did this Run use". The answer then has `since: null`.
- The groups that a person may not know by name are one group, `private`, also when there are several such accounts.
- A key that several records have answers `projects/usage-filter-ambiguous` instead of picking one.
- The table of labels in the Brief names Briefs, phases, plans, accounts and sessions. Runs, executions and projects have one too, because MCP shows names and not ids.
- `readExecutionRollup` reads through the same query, so an upload answers with the figures that the endpoint shows.

## Known limitations

- `plan` as a grouping follows the Brief, as the table in the Brief says, so the orchestrator is under `none`. The filter `planId` includes it. The two totals differ by that part.
- `agents` is calculated from the records and today's price list, and `own` from the daily totals. After a change of price they can differ until `usage:recompute` has run.
- With dates, a session without usage counts on the day it started.
- A Run that changed its plan counts for the plan it has now.
