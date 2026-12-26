# Daily totals and budget warnings

## Summary

Usage is now also stored per UTC day, execution, model, account and funding. Every grouping, the subscription share and the budgets add these rows up in SQL. A budget warns about what was paid, or about the API-price value when somebody chooses that, and it never refuses work.

## Changes

- **Table.** `projects_usage_daily_totals`, written only by the recompute of an execution, inside the transaction that holds its lock.
- **One calculation.** The money of each request is calculated once. The daily rows add it up, and `ExecutionUsage` is the sum of the daily rows. `sumMoney` is the only function that adds amounts, for requests, days and groups, so currencies and payment states follow one rule.
- **Reading.** `delivery.usage-aggregate.ts` builds one query for a scope and a grouping. The executions of a Run, project, Issue or Goal and what they started are a recursive join, not a list of ids. A viewer who may not read a project gets nothing of it, also not in a total.
- **Share.** `subscriptionShareOf` reads daily rows. It used to load every record of the account for each period.
- **Budget.** `delivery.usage-budget.ts`. The check runs once per upload that changed something, also when the upload changed several projects. The refusal and its error are gone. Warnings name the measure and what they leave out.
- **Settings.** A budget has fields for the amount, the currency, the percentages and what it counts. It was a JSON text before.
- **Rebuild.** `usage:recompute` compares first. A dry run counts what would change; `--apply` writes only that, one execution at a time under its lock. It also finds executions whose records are gone.

## Changed files

- `apps/api/prisma/schema/{delivery,tenant}.prisma`, migration `20261226120000_usage_daily_totals`
- `apps/api/src/modules/delivery/delivery.usage-{daily,aggregate,budget}.ts` (new), `delivery.usage.ts`, `delivery.usage-{figures,money,share,records,completeness}.ts`, `delivery.repository.ts`, `delivery.managed-delegation-service.ts`, `delivery.notice-service.ts`
- `apps/api/src/http/errors.ts`, `apps/api/src/modules/reports/reports.ai-repository.ts`, `apps/api/src/scripts/{recompute-usage,merge-comm-cloud-into-proj}.ts`
- `sdk/src/preferences/usage-budget.ts` (new), `catalog.ts`, `index.ts`
- `src/features/preferences/usage-budget-fields.tsx` (new), `preference-row.tsx`
- `.changeset/usage-daily-totals.md`

## Verification

| Command | Result |
| --- | --- |
| `vitest run -c vitest.delivery-db.config.ts` for usage, runtime usage, reports and the catalog, on a throwaway Postgres 16 | 48 passed |
| `vitest run src/modules/delivery src/scripts` in `apps/api` | 1,652 passed and 4 failed for missing mocks of the new queries; those are fixed and pass |
| `vitest run src/modules/{reports,statistics,preferences} src/http` in `apps/api` | 331 passed |
| `vitest run src/preferences src/usage` in `sdk` | 61 passed |
| `vitest run src/features/preferences` in the web app | 11 passed |
| `tsc --noEmit` in `apps/api`, `sdk` and the web app | No errors |
| `scripts/check-database-schema.mjs` | Passed |
| ESLint on the changed files | No errors |

`delivery.usage-daily.integration.test.ts` checks, after each of these changes, that the daily rows, `ExecutionUsage` and a sum over the records agree: records on both sides of midnight, a corrected record, a request that moves to a later execution of the session, a scan that removes one, and a self-report that real records replace. It also compares the eight groupings with the same total, and runs both measures of a budget.

`EXPLAIN (ANALYZE)` on 200,000 generated rows of four organizations, 360 days and 40,000 executions:

| Query | Plan | Time |
| --- | --- | --- |
| One organization, a year, by model | Bitmap scan of an index on `(tenant_id, …, day)`, 50,000 rows added up | 88 ms |
| One organization, a month | Bitmap scan of the primary key, 3,892 rows | 3 ms |
| One project with everything its executions started, a year | `runs (tenant_id, project_id, created_at)`, `executions (tenant_id, run_id)`, then `usage_daily_totals (tenant_id, execution_id)`; no scan of the table | 13 ms |

Existing expectations that changed:

| Test | Change | Why |
| --- | --- | --- |
| `delivery.usage.test.ts`, "checkBudgets" | Removed | It priced mocked records in memory. The database test and the notice test cover the new rules |
| `delivery.usage-rollups.test.ts` | Removed | `findExecutionIdsWithDescendants` is gone |
| `delivery.managed-delegation-service.test.ts`, "usage budget" | Removed | A budget no longer refuses |
| `delivery.notices.test.ts`, "produceBudgetWarningNotice" | New text and key | Section 4 of the Brief |
| `delivery.usage-completeness.test.ts`, "groupCompleteness" | States carry a count | A query returns equal states together |
| `recompute-usage.test.ts` | Counts what changes | Section 5 of the Brief |
| `delivery.accounts.test.ts`, three others | Mocks only | The modules read other queries |

Not run: screenshots of the settings screen, because the app cannot sign in here.

## Deviations

- Amounts are `Decimal(24, 12)`, as in Phase 6. With eight decimals the daily rows would not add up to the execution.
- The table also has `web_search_requests`, `missing_rates` and `billed_cash`. The first two are figures that every group shows. The last one gives a budget its charged and estimated parts.
- There is no index on `(tenant_id, day)`: the primary key starts with both.
- The recompute reads all records of the execution and compares the days. It replaces only the days that differ. A list of affected days would miss a change of price, and the completeness of an execution needs all records anyway.
- The execution endpoint reads the stored figures now. It used to calculate them again, so it could show another price than the summary.
- The budget settings had no screen of their own, only a JSON text on the agents settings page. The fields are there.
- The warning for a project also names the project.

## Known limitations

- After the migration the table is empty. `usage:recompute --apply` fills it, and until then the summaries do not show earlier usage.
- The day of a request is in UTC, for a budget too.
- A budget for paid usage cannot count a request with unknown payment. The warning says how many there are.
