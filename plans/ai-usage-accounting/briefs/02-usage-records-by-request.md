# Usage records by request

## Objective

A usage record is one provider request with its own identity. The same request from any source, file or upload is stored once, and a count that nobody reported stays unknown.

## Scope

Read D01, D02, D03 and D08 in `../decisions` first.

- `apps/api/prisma/schema/delivery.prisma`, models `UsageObservation` and `ExecutionUsage`, and one new migration
- `apps/api/src/modules/delivery/delivery.usage.ts`, `delivery.repository.ts`, `delivery.controller.ts`, `delivery.routes.ts`
- `sdk/src/types.ts` (usage schemas), `sdk/src/resources/delivery.ts`, `sdk/src/contracts.ts`
- `cli/src/daemon/usage-readers.ts`, `usage-capture.ts`, `outbox.ts`: only what the new contract needs to compile and keep working

## Requirements

### 1. Database

`UsageObservation` becomes:

```prisma
model UsageObservation {
  id                 String   @id
  tenantId           String   @map("tenant_id")
  executionId        String   @map("execution_id")
  runId              String?  @map("run_id")
  projectId          String?  @map("project_id")
  accountId          String?  @map("account_id")
  harnessKey         String?  @map("harness_key")
  modelKey           String?  @map("model_key")
  rawModel           String?  @map("raw_model")
  /// The provider's own identity for this request; unique in the tenant (D02).
  requestKey         String   @map("request_key")
  /// `transcript`, `telemetry`, `harness-output` or `self-report`.
  source             String
  /// `request`, `turn` or `session-total`.
  grain              String   @default("request")
  nativeSessionId    String?  @map("native_session_id")
  /// Null for the main thread.
  nativeAgentId      String?  @map("native_agent_id")
  /// `main`, `subagent` or `background`.
  querySource        String?  @map("query_source")
  /// `subscription`, `api`, `gateway`, `credits`, `local` or `unknown` (D06).
  funding            String   @default("unknown")
  inputTokens        Int?     @map("input_tokens")
  cachedInputTokens  Int?     @map("cached_input_tokens")
  cacheWrite5mTokens Int?     @map("cache_write_5m_tokens")
  cacheWrite1hTokens Int?     @map("cache_write_1h_tokens")
  outputTokens       Int?     @map("output_tokens")
  reasoningTokens    Int?     @map("reasoning_tokens")
  webSearchRequests  Int?     @map("web_search_requests")
  /// `fast` or `standard`.
  speed              String?
  harnessEstimate    Decimal? @map("harness_estimate") @db.Decimal(18, 8)
  billedCost         Decimal? @map("billed_cost") @db.Decimal(18, 8)
  billedCurrency     String?  @map("billed_currency")
  scanId             String?  @map("scan_id")
  observedAt         BigInt   @map("observed_at")
  createdAt          BigInt   @map("created_at")
  updatedAt          BigInt   @map("updated_at")

  @@unique([tenantId, requestKey])
  @@index([tenantId, executionId])
  @@index([tenantId, projectId, observedAt])
  @@index([tenantId, nativeSessionId])
}
```

- Keep the relation to `Tenant` and the table name. `accountId` follows the relation style of `AccountInstance.account`, with `onDelete: SetNull` on the account only.
- A tool that does not split its writes stores them in `cacheWrite5mTokens`.
- `quality`, `sourceEventId`, `sourceFingerprint`, `cacheWriteTokens` and `reportedCost` are removed. Rows with a quality other than `reported` or `estimated` are deleted by the migration, because no figure uses them today.

`ExecutionUsage` gains `lastReadAt BigInt?`, `harnessTotalTokens BigInt?`, `completeness String @default("partial")` and `incompleteReasons String[] @default([])`. Its cost columns stay until Phase 6.

The migration, in this order:

1. Add the new columns, nullable.
2. Set `request_key` = `'client:' || execution_id` for `client-report`, otherwise `'legacy:' || source || ':' || source_event_id`.
3. Set `source`: `history-scan` becomes `transcript`, `live-event` becomes `telemetry`, `client-report` and `probe` become `self-report`.
4. Set `grain` = `session-total` for `client:` rows. Set `cache_write_5m_tokens` = `cache_write_tokens`, `billed_cost` = `reported_cost` for `transcript` and `telemetry` rows on gateway routes, and `harness_estimate` = `reported_cost` for all others.
5. For `client:` rows, set a count to null when it is 0 and `projects_execution_usage` cannot tell it apart from missing. Input and output only: a session that used no input does not exist.
6. Set `updated_at` = `created_at`, make `request_key` and `updated_at` required, drop the old unique index and columns, drop the defaults of the token columns.

It must run on an empty database and on one with rows of every old source. Extend `delivery.usage-migration.integration.test.ts` or add a file beside it, and list it in `vitest.delivery-db.config.ts`.

### 2. Contract

`usageObservationInputSchema` in `sdk/src/types.ts`:

```ts
z.strictObject({
  requestKey: z.string().min(1).max(300),
  source: z.enum(['transcript', 'telemetry', 'harness-output', 'self-report']),
  grain: z.enum(['request', 'turn', 'session-total']),
  harnessKey: z.string().max(100).optional(),
  rawModel: z.string().max(200).optional(),
  accountRef: z.string().max(200).optional(),
  nativeSessionId: z.string().max(200).optional(),
  nativeAgentId: z.string().max(200).optional(),
  querySource: z.enum(['main', 'subagent', 'background']).optional(),
  funding: z.enum(['credits', 'local']).optional(),   // only what a reading itself can prove
  inputTokens: count, cachedInputTokens: count, cacheWrite5mTokens: count,
  cacheWrite1hTokens: count, outputTokens: count, reasoningTokens: count,
  webSearchRequests: count,                            // count = int ≥ 0, nullable, default null
  speed: z.enum(['fast', 'standard']).optional(),
  harnessEstimate: z.number().nonnegative().optional(),
  billedCost: z.number().nonnegative().optional(),
  billedCurrency: currency.optional(),
  observedAt: z.number().int(),
})
```

Refine it: cached plus both writes is not larger than input, and reasoning is not larger than output, when both sides are known. A caller may not send a `requestKey` that starts with `legacy:` or `client:`; the server makes those.

`recordUsageInputSchema`:

```ts
z.strictObject({
  observations: z.array(usageObservationInputSchema).max(2000),
  /** Present while a whole session is read again. */
  scan: z.strictObject({
    id: z.uuid(),
    nativeSessionId: z.string().min(1).max(200),
    done: z.boolean(),
  }).optional(),
  /** The tool's own total for the session, only for checking. */
  harnessTotalTokens: z.number().int().nonnegative().optional(),
  /** The last read after the session ended has finished. */
  final: z.boolean().optional(),
  /** The session file could not be found. */
  fileMissing: z.boolean().optional(),
})
```

`recordUsageResultSchema` returns `inserted`, `updated`, `unchanged`, `conflicts`, `removed` and `rollup`. In `executionUsageRollupSchema` and `usageSummaryGroupSchema`, token counts become nullable, `cacheWriteTokens` becomes `cacheWrite5mTokens` and `cacheWrite1hTokens`, and `completeness` and `incompleteReasons` are added; a group also has `incompleteExecutions`. Update `usage-math.ts` from Phase 1 so that it accepts null counts: a total with a missing part is null when both input and output are null, and otherwise the sum of what is known.

### 3. Storing a batch

Put the code in a new file `apps/api/src/modules/delivery/delivery.usage-records.ts`. In one transaction:

1. Find the owner of every observation (section 4).
2. Lock the rows of the affected executions in `projects_executions`, ordered by id, as `recordClientUsage` does today with `FOR UPDATE`.
3. Read existing rows by `requestKey`.
4. Decide for each observation:

| Existing row | Result |
| --- | --- |
| None | Insert |
| Same `nativeSessionId`, or either is null | Merge |
| Another `nativeSessionId` | Leave it, count a conflict |

Merging, outside a scan: each count takes the larger value that is not null. Merging, inside a scan: a count from the scan replaces the stored one, and a null keeps it. In both cases `harnessEstimate`, `billedCost`, `speed`, `querySource`, `nativeAgentId`, `accountId` and `rawModel` take the new value when it is not null, `transcript` wins over `telemetry` as `source`, and `observedAt` keeps the earlier time.

5. If nothing changed, do not write the row. Count it as unchanged.
6. When `scan.done` is true, delete the rows of the affected executions that have this `nativeSessionId` and another `scanId`, except `telemetry` rows whose `querySource` is `background`, and the `legacy:` rows of these executions. A scan must have stored at least one row; otherwise delete nothing.
7. Recompute `ExecutionUsage` for every execution that gained, lost or changed a row.

Write with `INSERT … ON CONFLICT (tenant_id, request_key) DO UPDATE`, so that two uploads at the same moment cannot fail each other. Use chunks of 500. Read the committed values when both arrive at once: the merge rule has to be in the SQL (`GREATEST` ignores nulls in Postgres), not only in TypeScript.

### 4. Owner by time

`ownerExecutionFor(executions, observedAt)` is a pure function. Candidates are the executions of the tenant whose `nativeRef` names the same tool and native session as the uploading execution. `parseNativeRef` exists in the CLI; move it to the SDK if the API has no equal.

```text
start = startedAt ?? createdAt
owner = the candidate with the largest start that is ≤ observedAt
without one: the candidate with the smallest start
equal starts: the one that uploads, otherwise the smallest id
```

Without a native reference the uploading execution owns the request. Only executions of the same tenant qualify, and only of projects that the caller may write to; for any other candidate, the uploading execution keeps the request.

### 5. Self-reports

`recordClientUsage` stores one row with `requestKey` `client:<executionId>`, `source` `self-report` and `grain` `session-total`. Missing counts stay null; a later report fills or replaces only the counts it has. `selectObservations` keeps its rule: a self-report counts only when the execution has no other row.

`reportedCost` from an agent becomes `harnessEstimate`. An agent cannot say what was billed.

### 6. Completeness

`completenessOf(input)` is a pure function that applies the two tables in D08, in this order: `unavailable` without rows; then collect every reason that applies; `complete` with none. `tool-total-higher` applies when `harnessTotalTokens` is more than 1% and more than 1,000 tokens above the captured total. `missing-counts` applies to rows that are counted. Store the result on `ExecutionUsage`.

## State table for tests

| Step | Rows | Counts of request A |
| --- | --- | --- |
| Transcript: A, output 1 | A | 1 |
| Transcript again: A, output 500 | A | 500 |
| Telemetry: A, output 480, estimate 0.02 | A | 500, estimate 0.02 |
| Scan 1 with A output 450 and B, done | A, B | 450, estimate 0.02 |
| The same scan again | A, B | Unchanged, nothing written |
| Another session sends A | A, B | Unchanged, one conflict |

## Constraints

- No version field: neither a parser version nor a schema version.
- `guardExecution` stays on the route. The body may not name another execution.
- Do not add an endpoint for the scan. It is the same call.

## Out of scope

New readers (Phases 3 to 5) and money (Phase 6). Until Phase 6, price both kinds of write with the one write rate, and keep `cost` and `costBasis` in the summary.

## Verification

- Unit tests: the owner rule with three executions and a request before, between and after them; the completeness table; the merge rule.
- Database tests: the state table above; two uploads of the same request at the same moment; a request that moves to another execution, with both totals correct; the migration with old rows.
- Existing usage tests. Typecheck of `sdk`, the API, `cli`, `mcp` and the web app.

## Deliverables

The code, the migration, the tests, a changeset, and `plans/ai-usage-accounting/reports/02-usage-records-by-request.md`.
