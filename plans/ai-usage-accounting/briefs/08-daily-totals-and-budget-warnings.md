# Daily totals and budget warnings

## Objective

Long date ranges and budget checks read daily totals instead of every record. A budget warns about money that was paid, and never refuses a worker.

## Scope

Read D05, D06 and D09 first.

- `apps/api/prisma/schema/delivery.prisma` and a migration
- `apps/api/src/modules/delivery/delivery.usage.ts` (`aggregateUsage`, `budgetStatus`, `checkBudgets`), `delivery.usage-records.ts`
- `apps/api/src/modules/delivery/delivery.managed-delegation-service.ts` near line 665, `apps/api/src/http/errors.ts`
- `apps/api/src/scripts/recompute-usage.ts`
- `sdk/src/preferences/catalog.ts` (`usage.budget`), the budget settings screen, `delivery.notice-service.ts` near line 764

## Requirements

### 1. Table

```prisma
/// Usage per UTC day, execution, model, account and funding. Derived from UsageObservation.
model UsageDailyTotal {
  tenantId    String @map("tenant_id")
  /// YYYY-MM-DD in UTC.
  day         String
  executionId String @map("execution_id")
  /// Catalog key, else the raw name, else `unknown`.
  modelLabel  String @map("model_label")
  /// Empty when the account is not known.
  accountId   String @default("") @map("account_id")
  funding     String
  runId       String? @map("run_id")
  projectId   String? @map("project_id")
  harnessKey  String? @map("harness_key")
  requests    Int
  inputTokens, cachedInputTokens, cacheWrite5mTokens, cacheWrite1hTokens,
  outputTokens, reasoningTokens   BigInt?
  apiValue Decimal?, apiValueCurrency String?
  cash Decimal?, cashCurrency String?, cashState String
  cacheSavings Decimal?
  unpricedRequests Int
  unknownFundingRequests Int
  updatedAt BigInt

  @@id([tenantId, day, executionId, modelLabel, accountId, funding])
  @@index([tenantId, day])
  @@index([tenantId, projectId, day])
  @@index([tenantId, executionId])
  @@index([tenantId, accountId, day])
  @@map("projects_usage_daily_totals")
}
```

Write the fields out one per line, with `@map` names and `@db.Decimal(18, 8)` for amounts. Follow the repository's schema checks for tenant columns and comments.

### 2. Keep it correct

- The recompute of an execution replaces its daily rows in the same transaction: delete the execution's rows for the affected days and insert the new ones. Affected days are those of changed, removed and moved records. A full recompute replaces all days.
- `ExecutionUsage` is the sum of the daily rows. Calculate the money of each record once and use it for both.
- Self-reports follow the rule of `selectObservations`: they appear only when the execution has nothing else. When the first real record arrives, the self-report leaves the totals.
- Two uploads for one execution are already in order through the row lock of Phase 2.

### 3. Read from it

- `aggregateUsage` reads `UsageDailyTotal` for every grouping, and adds in SQL. No path loads all records of a range any more.
- `since` and `until` are UTC days, as today. A day belongs to the time of the request.
- The filter of descendants in `findExecutionIdsWithDescendants` becomes a join or `= ANY`, not a list with thousands of ids in the text of the query.
- A year for one organization reads from an index. Put the `EXPLAIN` of the project filter on 200,000 generated rows in the report, or write that no database was available.

### 4. Budget

The schema of `usage.budget`:

```ts
z.strictObject({
  period: z.literal('month'),
  amount: z.number().positive(),
  currency: z.string().regex(/^[A-Z]{3}$/),
  warnAtPercent: z.array(z.number().int().min(1).max(100)).max(5),
  measure: z.enum(['cash', 'api-value']),
}).nullable()
```

- The migration changes `preference_values.value` of this key: it removes `mode` and adds `"measure": "cash"`. Leave `preference_audits` as they are: they are history.
- Remove the refusal in `delivery.managed-delegation-service.ts`, the error `projects/usage-budget-exceeded`, and their tests. A budget never changes the answer to a launch.
- `budgetStatus` adds the month from the daily totals: `cash` with `billed` and `estimated`, or `apiValue`. Another currency than the budget's: null, as today.
- `checkBudgets` runs once per upload that changed something, after the transaction, and not when no budget exists.
- The warning names the measure: "Paid usage reached 80% of 200 USD this month" or "API-price value reached 80% of 200 USD this month". When requests have unknown funding: "12 requests with unknown payment are not included."
- The settings screen offers the measure as a choice with these explanations: "Paid: money charged beyond your subscriptions" and "API-price value: what all usage would cost at API prices". The description of the preference no longer says that it can block.
- A warning goes out once per scope, month, percentage and measure.

### 5. Rebuild

`usage:recompute --apply` fills the daily totals for existing executions in pages. A dry run compares and prints how many executions would change. An execution whose records are gone loses its daily rows. The script can be stopped and started again.

## Constraints

- The table is derived. Nothing but the recompute writes to it.
- No scheduled job.

## Out of scope

Hours, time zones of people, and other budget periods.

## Verification

- Database tests: records on both sides of midnight UTC; a corrected record; a record that moves to another execution; a scan that removes one; a self-report that is replaced. After each, daily rows, `ExecutionUsage` and a direct sum over the records agree.
- The summary for each grouping equals the sum over the records on the same data.
- Budget: subscription usage does not count as cash; the measure `api-value`; unknown funding; a second upload does not warn again; a delegation over the budget starts.
- The preference migration with `warn`, `block-delegation` and null.
- Typecheck of every package that you touch.

## Deliverables

The code, the migration, the tests, a changeset, and `plans/ai-usage-accounting/reports/08-daily-totals-and-budget-warnings.md`.
