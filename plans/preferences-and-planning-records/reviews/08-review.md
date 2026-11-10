# Review: Phase 08 usage ledger (briefs 08a, 08b, 08c)

Read-only review of the uncommitted working tree. Findings were checked against the code. API and SDK typecheck were not run (host limit), so type claims rest on reading.

## 08a: usage ledger API

### A1. major: cache-write tokens are charged twice for Claude (and any harness whose input includes cache writes)
`apps/api/src/modules/delivery/delivery.usage.ts:110-114` (`observationCost`) with `cli/src/daemon/usage-readers.ts:247-249`.
The Claude reader sets `inputTokens = input + cache_read + cache_creation`, `cachedInputTokens = cache_read`, `cacheWriteTokens = cache_creation`. The formula is `(input - cached) * inRate + cached * cachedRate + cacheWrite * writeRate + output * outRate`. `input - cached` still contains the cache-creation tokens, so they are billed at the input rate and again at the write rate.
Scenario: the fixture line `input 1000, creation 200, read 300` gives inputTokens 1500. The formula bills 1200 at the input rate, which includes the 200 creation tokens, then 200 again at the write rate. The 08a test only uses `cacheWriteTokens: 0`, so it never sees this.
Fix: subtract cache writes from the plain-input term, `(input - cached - cacheWrite) * inRate`, clamped at 0. Add a test with a non-zero cache write. Settle whether Codex `input_tokens` includes cache writes and test that too.

### A2. major: negative cost when cached tokens exceed input tokens
`delivery.usage.ts:110`. No clamp. The client path sends `cachedInputTokens: 500` with `inputTokens` omitted (it becomes 0), because the client schema marks all fields optional. That yields `(0 - 500) * inRate`, a negative `calculatedCost`.
Fix: use `Decimal.max(0, input - cached - cacheWrite)`, or reject the observation in `usageObservationInputSchema` with a refine such as `cachedInputTokens <= inputTokens`.

### A3. major: unpriced observations are silently dropped from the cost, so partial totals are presented as totals
`delivery.usage.ts:159-168` (rollup) and `:529-540` (summary).
Observations with no model key, no price row, or a null input/output rate are skipped. If any other observation was priced, `calculatedCost` is only the priced subset, and the MCP text shows `about 3.96 USD` for a group that has unpriced tokens. The cost is only null when nothing was priced.
Scenario: a Codex session with two models, one priced and one not. The summary shows the cost of the first as the group cost.
Fix: track `unpricedCount`. Return `calculatedCost: null` (or an explicit `partial: true`) when any observation in the group or rollup is unpriced. Show `cost unknown` or `at least X`.

### A4. major: client-report and history-scan observations are both summed (double count), and the client path never gets a price
`delivery.usage.ts:22`, `:139-146`, `:297-312`.
Both sources have quality `reported` and both are rolled up. MCP `execution_update` and `execution_report` accept `usage` (`mcp/src/schemas.ts:3529,3574`), and the daemon also posts a `history-scan` of the same session. Tokens are then counted twice.
`insertObservations` (`:235`) only derives `modelKey` from `rawModel`. `recordClientUsage` never sets `rawModel`, so `modelKey` is null and `calculatedCost` is never computed for client reports. The brief says to use the Execution's model identity.
Fix: when a source with a history-scan exists, prefer it and exclude `client-report` from the sums, or mark client reports `estimated` and define precedence. Fall back to `execution.modelKey` or `rawModelIdentifier` when the observation has no `rawModel`.

### A5. major: the rollup drops `cacheReads`, and the client path drops `requestCount` and `metadata`
`delivery.repository.ts` `upsertExecutionUsage` (new signature) and `delivery.usage.ts:176-193`.
The old writer persisted `cacheReads`. The new rollup never writes it, so the column is stale or null even though `cachedInputTokens` is set. The report records the loss of `requestCount` and `metadata` as a decision. The `cacheReads` loss is not mentioned.
Fix: write `cacheReads: totals.cachedInputTokens`, or state that the column is retired.

### A6. minor: client-report replace is not atomic
`delivery.usage.ts:309-312`. `deleteMany`, `createMany` and the recompute are three separate statements. A crash after the delete leaves the execution with no client observation. Two concurrent updates can both delete and both insert. The second insert is then skipped as a duplicate, silently keeping the first body.
Fix: use one transaction, or upsert on the unique key so the update replaces the values.

### A7. minor: limit snapshot upsert is racy and last write wins regardless of `observedAt`
`delivery.usage.ts:333-362`. `findFirst` followed by `create` or `update` can hit a unique violation (P2002) under concurrent posts, and the resulting 500 is unhandled. An older snapshot (an older session on the same host/account) overwrites a newer one because `observedAt` is not compared.
Fix: use a raw `INSERT ... ON CONFLICT (...) DO UPDATE ... WHERE excluded.observed_at >= table.observed_at`, or a transaction with a guard on `observedAt`.

### A8. minor: price row selection ignores `serviceTier` and `providerKey`
`delivery.usage.ts:59-68`. `AiModelRoutePricing` has `serviceTier` and `providerKey`. Rows of the same model and route with different tiers are all candidates, and the one with the latest `effectiveFrom` wins arbitrarily. The brief specified only `modelKey` and `routeKey`, so this is a gap to document, but the result can be the wrong price.

### A9. minor: migration index name drifts from Prisma's
`apps/api/prisma/migrations/20261109170000_usage_ledger/migration.sql`. The index `projects_usage_observations_tenant_id_source_source_event_id_key` is 64 characters. Postgres truncates it to 63, and Prisma generates its own shortened name, so `migrate diff` will show a rename. The other three names were shortened by hand to 63 or fewer.
Fix: use `projects_usage_observations_tenant_id_source_source_event_i_key` (the Prisma form), after checking with `prisma migrate diff`.
The `NULLS NOT DISTINCT` index is invisible to Prisma and is fine. The tables have no FK from `execution_id` to executions, so observations outlive a deleted Execution. That is acceptable but undocumented.

### A10. minor: tests mostly assert the mocks
`delivery.usage.test.ts`. Prisma and every collaborator are mocked.
- "keeps the rollup unchanged" only compares two outputs of the same mocked `findMany`.
- "excludes derived" only asserts the query argument, not behaviour.
- The cost test has no cache write.
- Nothing covers more than one observation, mixed currencies, or the native-route fallback.
- The migration integration test only inserts bare rows. It does not exercise `recordUsage` end to end (dedupe plus rollup).

### A11. minor: input is parsed twice and ZodError escapes
`delivery.usage.ts:273-275` and `:297`. The controller already parses the body, and the service parses again. In `recordClientUsage` a ZodError (for example `reportedCost` that is not finite) throws inside the execution update and surfaces as a 500 on an unrelated call.

## 08b: daemon readers

### B1. major: `usage.tracking` is not honoured at user scope
`cli/src/daemon/api.ts` (`usageTrackingEnabled`), `sdk/src/preferences/catalog.ts:295-305`.
The catalog allows `usage.tracking` at organization, project and user scope, and marks it `enforced`. The daemon calls `GET /preferences?projectId=..&keys=usage.tracking` with no `userId` or `teamIds`. The service excludes all user rows (`listValues` with `excludeUserIdsOtherThan: null`), so a person who set tracking to `off` for themselves is still read and uploaded.
Fix: pass the session owner's `userId` (the Execution's `harnessSession.userId`) so the user-scope value resolves. If it cannot be resolved, fail closed.

### B2. major: the profile name is used as the model fallback and as the "account"
`cli/src/daemon/engine.ts:1016` and `:1020`.
`fallbackModel: entry.launch?.profile` passes a launch profile (the test uses `'standard'`) as the model. When a rollout has no model line, observations get `rawModel: 'standard'`, which is wrong and unpriceable. The brief says the fallback is the launch target model.
`accountRef` is `sha256(profile ?? 'default')`. That is not an account identifier. Two different accounts launched with the same profile name collapse to one `accountRef`, so their limit rows overwrite each other. The hash of a short common word is also dictionary-reversible. The brief wants a hash of the account identifier; at minimum it needs a per-host salt.
Fix: use the launch's model or the runtime binding model for the fallback. Derive the account from the CLI's account/config directory identity, and salt it.

### B3. major: the whole file is re-read and re-posted every tenth tick, and the work runs inline in the heartbeat loop
`cli/src/daemon/heartbeat.ts` and `engine.ts:196-202,1000-1050`.
For every running entry on every tenth tick, the loop awaits `api.session`, a preferences GET, a full transcript directory walk (`findTranscript`), `readFile` of the whole file (Codex rollouts can be tens of MB), and parsing. All of this is awaited before the next entry's heartbeat is enqueued.
- A slow API or large file delays heartbeats for the other entries. The server uses heartbeat and activity for liveness, so a stall can look like an idle session.
- The outbox key depends on the last event id, but there is no record of what was already sent. The same chunks are enqueued again each time the key is absent. The server dedupes, but the payload is the whole history (up to 500-row chunks, many ops).
Fix: run the usage capture off the heartbeat path (fire and forget with a per-entry in-flight guard). Remember the last posted event count per entry and send only the new tail. Reuse a cached transcript path.

### B4. minor: one bad number rejects an entire 500-row chunk permanently
`usage-readers.ts:139-143,236-239`. `Number(x)` yields NaN, a float, or a negative for malformed values. `JSON.stringify` turns NaN into `null`, and the server schema (`int().nonnegative()`) rejects the whole batch with a 400. The outbox then keeps retrying until the 24 h drop, and the rest of the chunk is lost.
Fix: validate each observation in the reader (finite, integer, >= 0), skipping bad lines as for malformed JSON. Missing `used_percent` currently becomes 0% used (`?? 0`). Skip that limit instead.

### B5. minor: Claude events with no ids collapse to one observation
`usage-readers.ts:229-233`. A line with a usage block but no `message.id` or `requestId` gets the dedupe key `:`, so only the first such line counts. The id also becomes `claude:<session>::`. Skip the line or derive an id from the line position.

### B6. minor: both Codex windows can be `weekly`
`usage-readers.ts:151-186`. If the primary window is over 360 minutes (for example a plan with only a weekly window), primary and secondary both map to `weekly` with `scopeModel: null`. They share the unique key, so the later post overwrites the earlier one. The `limit_id` is ignored.

### B7. minor: capture on exit delays the end-of-session report
`engine.ts:677`. `await this.captureUsage` runs before the report/end-session path. Errors are caught and logged, but a slow preference call (read timeout) or a large file delays the report.

### B8. minor: global tick counter and duplicate type name
`heartbeat.ts` uses a module-level mutable `heartbeatTick` plus an unused `getHeartbeatTick`. `usage-readers.ts` exports `UsageObservationInput`, which collides in name with the SDK's different `UsageObservationInput`.

### B9. test quality
The tests are decent for the readers (exact numbers). The `finalize` test uses the real `Engine` with a mocked `findTranscript`, which is reasonable. Missing: periodic capture through the real Engine timer (only the tick counter is tested with a stub hook), a Claude finalize path, the `limits` key and fingerprint (path hash) behaviour, and the failure case where `api.session` returns no `projectId`.

## 08c: summary and budgets

### C1. blocker: `checkBudgets` passes the tenant id where `resolveForProject` needs the organization id, so budgets never fire in production
`delivery.usage.ts:609`: `resolveForProject(tenantId, projectId ?? '', ['usage.budget'])`.
`resolveForProject(organizationId, ...)` (`preferences.service.ts:327-353`) calls `resolveEnabledTenant(organizationId)` and `listValues(organizationId, ...)`. The tenant row id (`prjten_...`) is not the organization id (`Tenant.organizationId` is a separate unique column). With a tenant id the tenant lookup fails and the function returns `[]`, so `resolved` is undefined and `checkBudgets` returns `[]`. Preferences are stored under `organizationId`, so nothing resolves either way.
The unit test hides this because it mocks `resolveForProject` and never asserts its arguments.
Fix: resolve the organization id (`tenants.resolveOrganizationId(tenantId)`) or pass `organizationId` from `recordUsage` into `checkBudgets`, and assert the arguments in the test. Phase done-when 3 ("exactly one notice on threshold crossing") is not met in production until this is fixed.

### C2. major: the budget notice goes to one arbitrary orchestrator in the whole tenant
`delivery.notice-service.ts` `produceBudgetWarningNotice`, using `repository.findOpenParentExecutionIds` (`delivery.repository.ts:3588`).
The selection is tenant-wide, not scoped to the project. It takes only `recipients[0]`. The brief says to notify the open orchestrator Executions of the project. A budget warning for Project A can go to Project B's orchestrator, and the real project's orchestrators never see it. The dedupe key is unique per tenant, so no other recipient can ever receive it.
Fix: filter open parents by `run.projectId`, create one notice per recipient, with the recipient id inside the dedupe key.

### C3. major: `checkBudgets` runs a full month scan, with N+1 queries, on every ingest
`delivery.usage.ts:282,623-629` with `usageSummary` `:424-476`.
Each `recordUsage` call (a 500-row chunk every ten minutes per running execution) loads every observation for the project, or the whole organization, for the month. It then runs one `execution.findFirst` per distinct execution and one pricing query per distinct model/route. `findMany` has no limit.
Fix: aggregate in the database (`groupBy` on model/route), or maintain a monthly counter. Batch the execution lookup with `findMany({ where: { id: { in } } })`. Skip the check when `inserted === 0`.

### C4. major: budget cost uses floats, ignores currency, and silently understates
`delivery.usage.ts:631-634,650`. Group costs are converted with `toNumber()` and summed as JS numbers. `budget.currency` is never compared with the cost currency, so a EUR budget is compared with USD cost. Unpriced or mixed-currency groups return `estimatedCost: null` and count as 0 (see A3), so a budget can be exceeded without a warning.
Fix: keep Decimal through the budget comparison. Skip with a logged reason when currencies differ. Do not treat null cost as 0.

### C5. major: invalid date strings cause a 500
`delivery.usage.ts:416-422`. The query regex only checks the shape. `since=2026-13-01` makes `Date.parse` return NaN (checked), and `BigInt(NaN)` throws a RangeError, which becomes a 500. There is also no check that `since <= until` and no maximum range, so an unbounded `findMany` is possible.
Fix: validate with a real date parser in `usageSummaryQuerySchema` (shared with the SDK schema), enforce `since <= until` and a maximum window.

### C6. minor: `usage.tracking` does not gate API reads or writes
The index brief (D11) says "`usage.tracking` gates reads". The API stores any posted observation and `usageSummary` returns data regardless of the preference. Only the daemon checks it. At least the summary should return empty or an error when tracking is off for the scope.

### C7. minor: limits mix accounts and are shown without staleness
`delivery.usage.ts:553-581`. "Latest per (harness, window, scopeModel) across hosts" picks whichever account reported last, so one person's limit can be shown as the organization's limit. Readings whose `resetsAt` is in the past are still shown as current.

### C8. minor: duplicated schema, dead code and type escape hatches
- `usageSummaryQuerySchema` is defined in both `sdk/src/types.ts` and `delivery.usage.ts`. Import the SDK one.
- `delivery.usage.ts:439-441` re-filters by quality after the query already filtered. It only makes the unit test pass, because the mocked `findMany` returns a `derived` row.
- `:457-471` casts `exec` to look for `userId` and `createdByUserId`, which do not exist on the model. This is invented fallback code. Use `harnessSession.userId` only.
- The user grouping silently falls back to `'unknown'` for executions with no harness session. The report says so, which is fine.

### C9. minor: MCP project resolution relies on the `prj_` prefix
`mcp/src/usage-tools.ts`. `args.project.startsWith('prj_')` is used to skip resolution. Check that this matches the real project id prefix (`generateId('project')`). Otherwise a key like `prj_foo` is passed as an id unresolved. The rest of the formatter matches §15 and the `tools.md` text.

### C10. test quality
Budget tests mock `resolveForProject`, `findOpenParentExecutionIds` and the notice writer, so they cannot catch C1 or C2. The summary test passes only because of the redundant filter in C8. There is no test for an invalid date, an unpriced observation mixed with priced ones, or `groupBy` user/run/harness/project.

## Verdicts

- 08a: needs fixes. A1 to A5 must be corrected before the cost and rollup figures can be trusted. Dedupe on `(tenantId, source, sourceEventId)` is correct (unique index plus `skipDuplicates`), and the migration matches the Prisma schema apart from the A9 name.
- 08b: needs fixes. Readers parse correctly and malformed JSON lines are skipped. B1 (user-scope privacy gap), B2 (profile used as model and account) and B3 (inline, whole-file re-reads) should be fixed.
- 08c: blocked. C1 means no budget warning can ever be produced in production. C2 to C5 also need fixing.
