# Usage records by request

## Summary

A usage record is now one provider request with its own key, unique in the workspace. The same request from any file, tool or upload is stored once, two readings of it are merged by rule, and a count that nobody reported stays null. Each execution also says whether its usage is complete, and why not.

## Changes

- `UsageObservation` has the fields of the Brief. `quality`, `sourceEventId`, `sourceFingerprint`, `cacheWriteTokens` and `reportedCost` are gone from the database, the SDK, the CLI, the MCP server and the web app.
- `ExecutionUsage` stores the last finished read, the total that the tool reported, the completeness and its reasons.
- `recordUsage` moved to `delivery.usage-records.ts`. It gives each request to the execution that was running at that time, merges it with the stored record, and removes what a finished re-read no longer found.
- The merge rule is part of the `INSERT ... ON CONFLICT DO UPDATE` statement, so it always reads the committed row. Every writer locks the executions in the same order.
- An upload may write to another execution of the same session only when the caller may write to that project.
- An agent's own report is one record per execution. Its cost is an estimate, because an agent cannot know what was billed.
- Usage tables and cards show a dash for a count that nobody reported. The MCP server says "unknown" and "partial".
- `TokenCounts` in the SDK holds nullable counts with both kinds of cache write.

## Changed files

- `apps/api/prisma/schema/delivery.prisma`, `apps/api/prisma/migrations/20261225230000_usage_records_by_request/migration.sql`
- `apps/api/src/modules/delivery/delivery.usage-records.ts`, `delivery.usage-completeness.ts`, `delivery.usage.ts`, `delivery.repository.ts`, `delivery.controller.ts`, `delivery.execution-service.ts`
- `apps/api/src/modules/software/project-access.ts`, `apps/api/src/modules/agent-sessions/agent-session.controller.ts`, `apps/api/src/scripts/recompute-usage.ts`
- `sdk/src/types.ts`, `usage-math.ts`, `index.ts`, `contracts.ts`
- `cli/src/daemon/usage-readers.ts`, `usage-capture.ts`, `usage-collector.ts`, `account-profile.ts`
- `mcp/src/usage-tools.ts`
- `src/features/delivery/components/ai-usage-summary.tsx`, `timeline/timeline-model.ts`, `src/features/reports/dashboard-metrics.ts`, `components/ai-delivery-cost-data.tsx`
- The tests of these files, `apps/api/src/modules/delivery/__tests__/usage.fixture.ts`, `apps/api/vitest.delivery-db.config.ts`
- `.changeset/usage-records-by-request.md`

## Verification

Database tests ran on a throwaway Postgres 16.

| Command | Result |
| --- | --- |
| `vitest run src/usage-math.test.ts` in `sdk` | 8 passed |
| `vitest run` in `apps/api` for `delivery.usage.test.ts`, `delivery.usage-completeness.test.ts`, `delivery.usage-records.test.ts` | 65 passed |
| `vitest run --config vitest.delivery-db.config.ts` in `apps/api` for `delivery.usage-records.integration.test.ts`, `delivery.usage-migration.integration.test.ts`, `ai-catalog.integrity.integration.test.ts` | 26 passed |
| `vitest run` in `apps/api` for `delivery.test.ts`, the other tests that mock the usage module, `src/modules/reports` and `src/modules/statistics` | 356 passed, 6 skipped |
| `vitest run src/daemon src/runtimes` in `cli` | 1750 passed, 1 skipped |
| `vitest run` in `mcp` | 1180 passed, 3 expected failures |
| `vitest run src/features/delivery src/features/reports "src/app/(app)/runs"` | 189 passed |
| `prisma migrate deploy` on an empty database, then `prisma migrate diff` against the schema | Applied, no difference |
| The migration on a database with old rows (`delivery.usage-migration.integration.test.ts`) | Passed |
| `node scripts/check-database-schema.mjs` | Passed |
| `tsc --noEmit` in `sdk`, `apps/api`, `cli`, `mcp` and the web app | No errors |
| ESLint on the changed files | No errors |
| `vitest run --config vitest.knowledge-db.config.ts src/http/__tests__/project-access-matrix.integration.test.ts` in `apps/api` | 4 passed, 2 failed. Both failures are about `GET /milestone-promotions/origin/:projectId`, which main added without a fixture in this test |

Existing expectations that changed or were removed:

| Test | Change | Why |
| --- | --- | --- |
| `delivery.usage.test.ts`, the `recordUsage` and `recordClientUsage` tests with a mocked database | Removed | The rules now live in SQL; the integration test covers them on Postgres |
| `delivery.usage-migration.integration.test.ts`, "creates the execution and project/time indexes" and "ignores a duplicate source event" | Removed | The unique index changed; a duplicate is now merged, which the new integration test covers |
| `ai-catalog.integrity.integration.test.ts`, agent-reported cost | `reportedCost` is null and the amount is in `harnessEstimate` | An agent's cost is an estimate |
| `usage-readers.test.ts` in the CLI | New request keys; the test of `buildFingerprint` is removed | The function is gone |
| `agent-timeline.test.tsx`, empty usage | `totalTokens` 0 is now null | Nobody reported a count |
| `usage-tools.test.ts` in the MCP server | "unknown" instead of 0 | Same reason |

Not run: screenshots. The app needs Core, Billing and a signed-in organization.

## Deviations

- The index on `(tenant_id, run_id)` stays, because the run list still sums records by run. Phase 8 decides about it.
- An index on `(tenant_id, account_id)` is added, because the schema check asks for one below each foreign key. The migration also adds checks for the allowed values.
- A child execution (`tool:session#agent`) never owns a request by time. Its requests are records of the parent's session.
- A finished re-read removes records of the earlier reader only when their key names the session that was read, not all of the execution's old records. Two sessions in one execution therefore do not remove each other's records.
- When the owner by time is in a project that the caller may not write to, the uploading execution keeps the request. A stored request in such a project counts as a conflict.
- A re-read writes only the scan ID for a record that did not change.
- An upload without `final` after the last read opens the session again, except for telemetry, which can arrive late.
- When another upload stores the same request at the same moment, the write is tried again, up to five times.
- An execution that had more than one agent report keeps the latest one under `client:`, and the others become old records.

## Known limitations

- Old records keep the reason "older-reader" until the machines read the sessions again.
- `reportedCost` in the API sums only what was billed until Phase 6 replaces it.
- The AI delivery report still reads a missing count as 0 in its own SQL. Phase 6 rewrites that query.
- The tool's total is compared with one execution. Phase 3 compares it with the whole session.
