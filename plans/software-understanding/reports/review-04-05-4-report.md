# Fourth Review: Phases 4 and 5 (review-04-05-r4)

**Verdict: READY. 0 Blockers, 0 Should fix, 4 Nits.** All 10 round 3 findings are fixed. Both requested test runs exit 0.

## Blocker

None.

## Should fix

None.

## Nit

1. **Race test only catches thrown errors and is timing dependent.** `apps/api/src/modules/delivery/__tests__/delivery.one-brief.integration.test.ts:2294-2396` collects `Promise.allSettled` rejections and split families. It would not fail deterministically on the old lock order, because a 40P01 only appears if the interleaving lands. The lock order itself is correct in code (see attack notes). A deterministic check, such as asserting `pg_locks` order or a hook between the Run lock and the Brief lock, would pin it.
2. **`lockBriefFamiliesTx` exhaustion throws a plain `Error`.** `delivery.repository.ts:1037` (after 8 savepoint attempts). The loop is bounded, so it cannot spin. Under sustained re-parenting churn the caller gets a 500, not a 409 like `BriefParentChangedError`.
3. **Export of a body that starts with its own `---` block.** `cli/src/plans.ts:138-140` returns `bodyMarkdown` raw when no front matter field applies. If a stored body begins with `---\n...\n---\n` (two thematic breaks around text), `sdk/src/planning-folder.ts:124` reads it as front matter on import. The body then differs from the stored one, so Revision 2 is created and the front matter is dropped. This needs an unusual body. The fix is to always emit an empty front matter block when the body starts with `---`.
4. **A migration already in a WIP commit was edited in place.** `apps/api/prisma/migrations/20261124120000_knowledge_data_model/migration.sql:~638-660` (R3-N2) differs from commit d19a21b4. If any database already applied the old file, `prisma migrate deploy` reports checksum drift. I could not check whether any host applied it. Confirm that none did before merge. If one did, put the guard in a new migration.

## Attack notes (no break found)

- **Unattached worker scope** (`delivery.worker-authorization.ts:820-828`). With no explicit grant, access needs `brief.runId === grant.runId` and no Execution other than the caller ever attempted the Brief (`repository.ts:891`). Live and finished attempts by others are both denied. Explicit `briefId` or `phaseId` grants still go through the branch at about line 790-815. The notes-injection guard for foreign Runs is kept.
- **Lock order.**
  - `withRunTransaction` (`repository.ts:439-475`) locks Issue, then Run, then Executions.
  - `lockBriefFamiliesTx` (`:997`) locks Briefs only, in one `ORDER BY id ASC FOR UPDATE` per savepoint attempt.
  - Callers: `placeBriefTreeInRunTx` (`:1093`, inside the Run transaction), `createBrief` (`:1380`, inside `withRunTransaction` when it has a parent and a Run), `updateBrief` (`:1683`, inside `withRunTransaction` when `runId` or `stepId` is touched), and `deleteBrief` (`:1820`, Briefs only).
  - Paths with no Run lock never go on to take a Run lock after Brief locks. The Run-less `createBrief` and `updateBrief` branches take Brief locks only. `deleteBrief` takes Brief locks and then the delegation-token trigger rows. `issueDelegationToken` only takes a key-share lock on the Brief row, so it cannot invert the order.
  - The retry loop is bounded at 8 attempts. `ROLLBACK TO` plus `RELEASE` drops the Brief locks before each retry.
- **Migration `20261125060000`.**
  - Composite FKs on `(tenant_id, brief_id)` and `(tenant_id, phase_id)` use `ON DELETE SET NULL (col)`. The tenant column is never nulled.
  - `BEFORE DELETE` row triggers revoke live tokens first, including cascaded deletes.
  - A token naming both Brief and phase is revoked from either side.
  - The backfill revokes tokens whose target is already gone before it nulls the column.
  - `delegation-service.ts:212-265` no longer persists a phase derived from the Brief. After a revoke followed by SET NULL there is no live token with wider scope: `verifyDelegationToken` rejects on `revokedAt` (`:386`).
  - `revoked_at` uses epoch seconds, the same unit as `expires_at`.
- **Glossary sync.**
  - Park and swap run in one `prisma.$transaction` (`glossary.sync.ts:1725`), so any failure rolls back every `__swap__/<id>` path.
  - Collisions are resolved to a fixed point (`:1135-1165`). `heldTerms` is checked before parking (`:1108-1121`).
  - A forged id repeated across files, an unknown id, and a private-project id all give the same redacted message (`:1059-1070`, `:1090`). Repeated ids are assigned null before lookup, so there is no lookup difference.
  - The `complete: true` path-fallback is closed by the `else` on explicit `stableId` at `:958-978`. The test asserts equal summaries.
- **plans export/import.**
  - `formatBriefFile` writes `${fm}\n${bodyMarkdown}` unchanged. `title:` goes into front matter only when no matching H1 exists. The import reads the front matter title first (`planning-folder.ts:601-603`).
  - The no-leading-newline and headingless-title cases round-trip as unchanged. See Nit 3 for the one exception.

## Per-finding table

| ID | Status | Evidence (file:line) | Test fails without fix? |
| --- | --- | --- | --- |
| R3-B1 | Fixed | `delivery.worker-authorization.ts:820-828`; `repository.ts:891` | Yes. `delivery.one-brief.integration.test.ts:2195` checks live and finished attempts denied on 4 routes, a fresh same-Run Brief allowed, and an explicit grant allowed. The old run-wide fallback would allow the attempted Brief. The mocked unit suite `delivery.worker-session-authorization.test.ts:1359-1369` covers it too. |
| R3-B2 | Fixed | `repository.ts:997-1040, 1366-1412` | Partly. Test at `:2294` (20 rounds). It would fail only if the race lands (Nit 1). The post-lock parent recheck throws `BriefParentChangedError`. |
| R3-S1 | Fixed | `migrations/20261125060000_.../migration.sql`; `delivery.prisma:671-695`; `delegation-service.ts:212-265` | Yes. Test at `:2398` asserts the FK definitions, indexes, cross-org FK rejection, revoke on Brief and phase delete, revoked history not blocking, and a bystander untouched. |
| R3-S2 | Fixed | `glossary.sync.ts:942-961, 1059-1070` | Yes. `knowledge.integration.test.ts:720-780` compares the unknown-id and private-id summaries, for both plain and `complete: true`. |
| R3-S3 | Fixed | `glossary.sync.ts:1108-1165, 1700-1765` | Yes. `knowledge.integration.test.ts:784-865` covers a chained collision, a heldTerms swap, and a mid-swap conflict, each ending with 0 `__swap__` rows and paths intact. |
| R3-S4 | Fixed (Nit 3 residual) | `cli/src/plans.ts:124-180`; `sdk/src/planning-folder.ts:601-603` | Yes. `delivery.one-brief.integration.test.ts:2628` re-imports and still sees revision 1 and `unchanged`. `cli/src/plans.test.ts` covers the leading-newline and headingless cases. |
| R3-S5 | Fixed | `repository.ts:1650-1830` | Partly. Same race test as R3-B2 (Nit 1). |
| R3-N1 | Fixed | `delegation-service.ts:243-258, 388-399` | Yes. Test at `:2553`. |
| R3-N2 | Fixed (Nit 4) | `migrations/20261124120000_.../migration.sql:638-660` | Yes. Test at `:2718` runs the real statement for both collision shapes. |
| R3-N3 | Fixed | `glossary.sync.ts:468-480` | Yes. `knowledge.integration.test.ts:865+` checks that a Plan Decision keeps number 7. |

## Commands run

| Command | Exit | Result |
| --- | --- | --- |
| `cd apps/api && env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID PROJECTS_TEST_DATABASE_URL=postgresql://postgres:localtest@127.0.0.1:55444/projects_test pnpm run test:knowledge-db` | 0 | 2 files passed, 29 tests passed |
| `env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID pnpm --filter @876/projects-api exec vitest run --maxWorkers=1 src/modules/delivery src/modules/glossary src/modules/plans` | 0 | 103 files passed, 16 skipped (119); 1316 tests passed, 156 skipped (1472) |
| TCP probe of 127.0.0.1:55444 | n/a | reachable (database already running; none started) |

No files were edited except this report. No git, MCP, or `.env` access.
