# Uncommitted API changes

## Summary

One change was still needed, and it is landed: the API `typecheck` script now sets its own heap size. Everything else in both checkouts is already on `main` or obsolete. No file holds a change that had to be left because it conflicts with newer work. Neither checkout holds a migration.

| Checkout                                             | Files | Already present                               | Obsolete | Still needed | Conflicts |
| ---------------------------------------------------- | ----- | --------------------------------------------- | -------- | ------------ | --------- |
| `/root/projects/876-projects`                        | 98    | 98 (45 identical, 53 changed later on `main`) | 0        | 0            | 0         |
| `876-projects-agex_01a2960385cf7507a242b0d3f838a29a` | 55    | 32                                            | 22       | 1            | 0         |

Both source checkouts were only read.

## Changes

**PROJ-1167, request volume work.** Every file's exact content was committed to `main` by pull request 459, in commits `b08cd98e6`, `cfebbccc5` and `dfb3ca52b`. Nothing needed copying.

**PROJ-1167, API type errors.** The API typecheck reported no errors before any edit, so only real defects qualified. Pull request 544 had already fixed the runtime defects this checkout addressed.

- Cause: `pnpm --filter @876/projects-api typecheck` ran out of memory with Node's default heap (about 4 GB here) and exited 134.
- Fix: the script in `apps/api/package.json` now runs TypeScript with `--max-old-space-size=8192`, so no environment variable is needed. This flag takes priority over a `NODE_OPTIONS` value, including the 6144 that two workflows set.

### Unfinished request volume work

All of the checkout's code is already on `main`, so no code was left out. These items are unfinished or could not be confirmed:

- The before and after request counts for PROJ-987 were never produced. Pull request 459 says they would be measured on Cloudflare after the deploy.
- The plan folder has no `reports/` folder, and its runbook still shows every phase as planned. PROJ-986 to PROJ-990 are all Done, and pull request 459 is merged.
- Brief completion could not be read: this credential may not list that Run's Briefs or reports.
- The plan's adaptive layer review and documentation stack Briefs name other checkouts, so they are outside these two.

## Changed files

- `apps/api/package.json`
- `plans/agent-and-fleet-defect-repairs/reports/09-uncommitted-api-changes.md`

## Verification

| Command                                                                                             | Result                                                  | Observed |
| --------------------------------------------------------------------------------------------------- | ------------------------------------------------------- | -------- |
| `NODE_OPTIONS=--max-old-space-size=8192 pnpm --filter @876/projects-api typecheck`, before the edit | Passed, no errors                                       | Observed |
| `env -u NODE_OPTIONS pnpm typecheck` in `apps/api`, before the edit                                 | Failed, exit 134, out of memory                         | Observed |
| `env -u NODE_OPTIONS pnpm --filter @876/projects-api typecheck`, after the edit                     | Passed                                                  | Observed |
| The same with `NODE_OPTIONS=--max-old-space-size=6144`                                              | Passed                                                  | Observed |
| `pnpm check:architecture`                                                                           | Passed                                                  | Observed |
| `pnpm check:database`                                                                               | Passed, 200 known violations in the baseline            | Observed |
| `pnpm exec prettier --check apps/api/package.json`                                                  | Passed                                                  | Observed |
| `@876/projects-api` Vitest on the 19 test files of the first checkout                               | 369 passed                                              | Observed |
| `@876/agent-runtime` Vitest on its 11 test files, clean environment                                 | 264 passed, 6 failed                                    | Observed |
| Root Vitest on `src/features/agents/presence/row-status.test.ts`                                    | 55 passed                                               | Observed |
| `@876/projects-api` Vitest on the 16 test files of the second checkout                              | 169 passed, 2 failed, 11 skipped                        | Observed |
| `pnpm --filter @876/projects build`                                                                 | Passed                                                  | Observed |
| The failing tests on an unchanged `origin/main` checkout                                            | Not run; see Known limitations                          | Not run  |
| Docs check for `apps/api/package.json`                                                              | Refused: the project is outside this credential's scope | Not run  |

## Deviations

- No failing test was added for the script. The failing command itself (exit 134) reproduces the defect.
- The six CLI and two API failures were compared with `origin/main` by content, not by running them there.

## Known limitations

These tests fail on this branch. None of them is caused by this change.

- CLI: five tests in `cli/src/integration/integration.test.ts` (harness lifecycle and sub-agent visibility) and one in `cli/src/daemon/commands.test.ts` (inactivity timeout). `cli`, `sdk`, the root `package.json` and the lockfile are identical to `origin/main`. With this worker's session variables set, three more failed (`doctor`, one `engine-board` and one `engine` test).
- API: `review-11-route-access.test.ts` (case S3; the Prisma mock has no `$queryRaw`) and `software.system-map.test.ts` (private projects case; the Prisma mock has no `tenant`). The test files and the failing source folders are identical to `origin/main`.
- The session showed as `stalled` in 876 while this worker was active.

## Files from `/root/projects/876-projects`

Base commit `187f7a15d`.

| File                                                                           | Kind    | Category        | Reason                                                                           |
| ------------------------------------------------------------------------------ | ------- | --------------- | -------------------------------------------------------------------------------- |
| `apps/api/src/db/index.ts`                                                     | changed | Already present | Identical here. Committed in `b08cd98e6`.                                        |
| `apps/api/src/http/error-handler.ts`                                           | changed | Already present | Committed in `b08cd98e6`; `main` changed it later and the newer version is kept. |
| `apps/api/src/http/errors.ts`                                                  | changed | Already present | Committed in `b08cd98e6`; `main` changed it later and the newer version is kept. |
| `apps/api/src/http/middleware/request-context.ts`                              | changed | Already present | Identical here. Committed in `b08cd98e6`.                                        |
| `apps/api/src/http/module-access.ts`                                           | changed | Already present | Identical here. Committed in `b08cd98e6`.                                        |
| `apps/api/src/http/result.ts`                                                  | changed | Already present | Committed in `b08cd98e6`; `main` changed it later and the newer version is kept. |
| `apps/api/src/modules/agent-sessions/agent-session.repository.test.ts`         | changed | Already present | Committed in `b08cd98e6`; `main` changed it later and the newer version is kept. |
| `apps/api/src/modules/agent-sessions/agent-session.repository.ts`              | changed | Already present | Committed in `b08cd98e6`; `main` changed it later and the newer version is kept. |
| `apps/api/src/modules/agent-sessions/agent-session.service.test.ts`            | changed | Already present | Committed in `b08cd98e6`; `main` changed it later and the newer version is kept. |
| `apps/api/src/modules/agent-sessions/agent-session.service.ts`                 | changed | Already present | Committed in `b08cd98e6`; `main` changed it later and the newer version is kept. |
| `apps/api/src/modules/ai-catalog/__tests__/ai-catalog.internal-routes.test.ts` | changed | Already present | Committed in `b08cd98e6`; `main` changed it later and the newer version is kept. |
| `apps/api/src/modules/ai-catalog/__tests__/ai-catalog.prices.test.ts`          | changed | Already present | Identical here. Committed in `b08cd98e6`.                                        |
| `apps/api/src/modules/ai-catalog/ai-catalog.controller.ts`                     | changed | Already present | Identical here. Committed in `b08cd98e6`.                                        |
| `apps/api/src/modules/ai-catalog/ai-catalog.internal-routes.ts`                | changed | Already present | Committed in `b08cd98e6`; `main` changed it later and the newer version is kept. |
| `apps/api/src/modules/ai-catalog/ai-catalog.repository.ts`                     | changed | Already present | Committed in `b08cd98e6`; `main` changed it later and the newer version is kept. |
| `apps/api/src/modules/ai-catalog/ai-catalog.routes.ts`                         | changed | Already present | Identical here. Committed in `b08cd98e6`.                                        |
| `apps/api/src/modules/ai-catalog/ai-catalog.schemas.ts`                        | changed | Already present | Identical here. Committed in `b08cd98e6`.                                        |
| `apps/api/src/modules/ai-catalog/ai-catalog.seed.ts`                           | changed | Already present | Identical here. Committed in `b08cd98e6`.                                        |
| `apps/api/src/modules/ai-catalog/ai-catalog.service.ts`                        | changed | Already present | Identical here. Committed in `b08cd98e6`.                                        |
| `apps/api/src/modules/ai-catalog/ai-catalog.transaction-repository.ts`         | changed | Already present | Identical here. Committed in `b08cd98e6`.                                        |
| `apps/api/src/modules/delivery/__tests__/delivery.completion.test.ts`          | changed | Already present | Committed in `b08cd98e6`; `main` changed it later and the newer version is kept. |
| `apps/api/src/modules/delivery/__tests__/delivery.machine-repository.test.ts`  | changed | Already present | Committed in `b08cd98e6`; `main` changed it later and the newer version is kept. |
| `apps/api/src/modules/delivery/__tests__/delivery.machine.test.ts`             | changed | Already present | Committed in `b08cd98e6`; `main` changed it later and the newer version is kept. |
| `apps/api/src/modules/delivery/__tests__/delivery.runtime-repository.test.ts`  | changed | Already present | Committed in `b08cd98e6`; `main` changed it later and the newer version is kept. |
| `apps/api/src/modules/delivery/delivery.commands-repository.ts`                | changed | Already present | Identical here. Committed in `b08cd98e6`.                                        |
| `apps/api/src/modules/delivery/delivery.machine-repository.ts`                 | changed | Already present | Committed in `b08cd98e6`; `main` changed it later and the newer version is kept. |
| `apps/api/src/modules/delivery/delivery.machine-service.ts`                    | changed | Already present | Committed in `b08cd98e6`; `main` changed it later and the newer version is kept. |
| `apps/api/src/modules/delivery/delivery.plan-catalog-repository.ts`            | changed | Already present | Identical here. Committed in `b08cd98e6`.                                        |
| `apps/api/src/modules/delivery/delivery.repository.ts`                         | changed | Already present | Committed in `b08cd98e6`; `main` changed it later and the newer version is kept. |
| `apps/api/src/modules/delivery/delivery.service.ts`                            | changed | Already present | Identical here. Committed in `b08cd98e6`.                                        |
| `apps/api/src/modules/execution-requests/execution-request.service.test.ts`    | changed | Already present | Committed in `b08cd98e6`; `main` changed it later and the newer version is kept. |
| `apps/api/src/modules/execution-requests/execution-request.service.ts`         | changed | Already present | Committed in `b08cd98e6`; `main` changed it later and the newer version is kept. |
| `apps/api/src/modules/guidance/guidance.repository.test.ts`                    | changed | Already present | Identical here. Committed in `b08cd98e6`.                                        |
| `apps/api/src/modules/guidance/guidance.repository.ts`                         | changed | Already present | Committed in `b08cd98e6`; `main` changed it later and the newer version is kept. |
| `apps/api/src/modules/guidance/guidance.service.test.ts`                       | changed | Already present | Committed in `b08cd98e6`; `main` changed it later and the newer version is kept. |
| `apps/api/src/modules/guidance/guidance.sync.test.ts`                          | changed | Already present | Committed in `b08cd98e6`; `main` changed it later and the newer version is kept. |
| `apps/api/src/modules/issue-claims/issue-claim.api.ts`                         | changed | Already present | Identical here. Committed in `b08cd98e6`.                                        |
| `apps/api/src/modules/issues/issues.repository.ts`                             | changed | Already present | Committed in `b08cd98e6`; `main` changed it later and the newer version is kept. |
| `apps/api/src/modules/module-state/module-state.repository.ts`                 | changed | Already present | Identical here. Committed in `b08cd98e6`.                                        |
| `apps/api/src/modules/module-state/module-state.service.ts`                    | changed | Already present | Identical here. Committed in `b08cd98e6`.                                        |
| `apps/api/src/modules/module-state/module-state.test.ts`                       | changed | Already present | Identical here. Committed in `b08cd98e6`.                                        |
| `apps/api/src/modules/software/software.repository.ts`                         | changed | Already present | Committed in `b08cd98e6`; `main` changed it later and the newer version is kept. |
| `apps/api/src/modules/tenants/tenants.service.ts`                              | changed | Already present | Identical here. Committed in `b08cd98e6`.                                        |
| `apps/api/src/platform/logger.ts`                                              | changed | Already present | Identical here. Committed in `b08cd98e6`.                                        |
| `apps/api/src/platform/module-entitlements.ts`                                 | changed | Already present | Identical here. Committed in `b08cd98e6`.                                        |
| `apps/api/wrangler.jsonc`                                                      | changed | Already present | Committed in `b08cd98e6`; `main` changed it later and the newer version is kept. |
| `cli/src/cli.ts`                                                               | changed | Already present | Committed in `b08cd98e6`; `main` changed it later and the newer version is kept. |
| `cli/src/daemon/api.ts`                                                        | changed | Already present | Committed in `b08cd98e6`; `main` changed it later and the newer version is kept. |
| `cli/src/daemon/command-channel.test.ts`                                       | changed | Already present | Identical here. Committed in `b08cd98e6`.                                        |
| `cli/src/daemon/command-channel.ts`                                            | changed | Already present | Identical here. Committed in `b08cd98e6`.                                        |
| `cli/src/daemon/commands.test.ts`                                              | changed | Already present | Committed in `b08cd98e6`; `main` changed it later and the newer version is kept. |
| `cli/src/daemon/commands.ts`                                                   | changed | Already present | Committed in `b08cd98e6`; `main` changed it later and the newer version is kept. |
| `cli/src/daemon/delegations.ts`                                                | changed | Already present | Committed in `b08cd98e6`; `main` changed it later and the newer version is kept. |
| `cli/src/daemon/engine-board.test.ts`                                          | changed | Already present | Committed in `b08cd98e6`; `main` changed it later and the newer version is kept. |
| `cli/src/daemon/engine.test.ts`                                                | changed | Already present | Committed in `b08cd98e6`; `main` changed it later and the newer version is kept. |
| `cli/src/daemon/engine.ts`                                                     | changed | Already present | Committed in `b08cd98e6`; `main` changed it later and the newer version is kept. |
| `cli/src/daemon/heartbeat.test.ts`                                             | changed | Already present | Identical here. Committed in `b08cd98e6`.                                        |
| `cli/src/daemon/heartbeat.ts`                                                  | changed | Already present | Identical here. Committed in `b08cd98e6`.                                        |
| `cli/src/daemon/import-profiles.ts`                                            | changed | Already present | Committed in `b08cd98e6`; `main` changed it later and the newer version is kept. |
| `cli/src/daemon/index.ts`                                                      | changed | Already present | Committed in `b08cd98e6`; `main` changed it later and the newer version is kept. |
| `cli/src/daemon/launch-target.ts`                                              | changed | Already present | Committed in `b08cd98e6`; `main` changed it later and the newer version is kept. |
| `cli/src/daemon/poll-backoff.ts`                                               | changed | Already present | Identical here. Committed in `b08cd98e6`.                                        |
| `cli/src/daemon/queue.ts`                                                      | changed | Already present | Committed in `b08cd98e6`; `main` changed it later and the newer version is kept. |
| `cli/src/daemon/run-command.ts`                                                | changed | Already present | Committed in `b08cd98e6`; `main` changed it later and the newer version is kept. |
| `cli/src/daemon/taps/attach.test.ts`                                           | changed | Already present | Identical here. Committed in `b08cd98e6`.                                        |
| `cli/src/daemon/taps/runner.test.ts`                                           | changed | Already present | Committed in `b08cd98e6`; `main` changed it later and the newer version is kept. |
| `cli/src/daemon/taps/runner.ts`                                                | changed | Already present | Committed in `b08cd98e6`; `main` changed it later and the newer version is kept. |
| `cli/src/integration/hook-client.ts`                                           | changed | Already present | Identical here. Committed in `b08cd98e6`.                                        |
| `cli/src/integration/hook-run.ts`                                              | changed | Already present | Committed in `b08cd98e6`; `main` changed it later and the newer version is kept. |
| `cli/src/integration/integration.test.ts`                                      | changed | Already present | Committed in `b08cd98e6`; `main` changed it later and the newer version is kept. |
| `cli/src/projects.ts`                                                          | changed | Already present | Committed in `b08cd98e6`; `main` changed it later and the newer version is kept. |
| `mcp/src/agent-session-tools.ts`                                               | changed | Already present | Committed in `b08cd98e6`; `main` changed it later and the newer version is kept. |
| `mcp/src/delegate-tools.ts`                                                    | changed | Already present | Committed in `b08cd98e6`; `main` changed it later and the newer version is kept. |
| `sdk/src/agent-session-state.ts`                                               | changed | Already present | Identical here. Committed in `b08cd98e6`.                                        |
| `sdk/src/contracts.ts`                                                         | changed | Already present | Committed in `b08cd98e6`; `main` changed it later and the newer version is kept. |
| `sdk/src/index.ts`                                                             | changed | Already present | Committed in `b08cd98e6`; `main` changed it later and the newer version is kept. |
| `sdk/src/resources/delivery.ts`                                                | changed | Already present | Committed in `b08cd98e6`; `main` changed it later and the newer version is kept. |
| `sdk/src/types.ts`                                                             | changed | Already present | Committed in `b08cd98e6`; `main` changed it later and the newer version is kept. |
| `src/app/(app)/runs/ai-catalog/page.tsx`                                       | changed | Already present | Identical here. Committed in `b08cd98e6`.                                        |
| `src/app/(app)/runs/ai-catalog/providers/[key]/page.tsx`                       | changed | Already present | Identical here. Committed in `b08cd98e6`.                                        |
| `src/features/agents/presence/row-status.test.ts`                              | changed | Already present | Identical here. Committed in `b08cd98e6`.                                        |
| `src/features/agents/presence/row-status.ts`                                   | changed | Already present | Identical here. Committed in `b08cd98e6`.                                        |
| `wrangler.jsonc`                                                               | changed | Already present | Committed in `b08cd98e6`; `main` changed it later and the newer version is kept. |
| `apps/api/src/db/observed-pool.test.ts`                                        | new     | Already present | Identical here. Committed in `dfb3ca52b`.                                        |
| `apps/api/src/db/observed-pool.ts`                                             | new     | Already present | Identical here. Committed in `dfb3ca52b`.                                        |
| `apps/api/src/db/query-count.test.ts`                                          | new     | Already present | Identical here. Committed in `dfb3ca52b`.                                        |
| `apps/api/src/db/query-count.ts`                                               | new     | Already present | Identical here. Committed in `dfb3ca52b`.                                        |
| `apps/api/src/http/error-handler.database.test.ts`                             | new     | Already present | Identical here. Committed in `dfb3ca52b`.                                        |
| `apps/api/src/modules/ai-catalog/__tests__/catalog-worker-config.test.ts`      | new     | Already present | Committed in `b08cd98e6`; `main` changed it later and the newer version is kept. |
| `apps/api/src/platform/logger.test.ts`                                         | new     | Already present | Identical here. Committed in `b08cd98e6`.                                        |
| `apps/api/src/platform/request-memo.test.ts`                                   | new     | Already present | Identical here. Committed in `dfb3ca52b`.                                        |
| `apps/api/src/platform/request-memo.ts`                                        | new     | Already present | Identical here. Committed in `dfb3ca52b`.                                        |
| `cli/src/daemon/retry-after.test.ts`                                           | new     | Already present | Identical here. Committed in `dfb3ca52b`.                                        |
| `cli/src/daemon/retry-after.ts`                                                | new     | Already present | Identical here. Committed in `dfb3ca52b`.                                        |
| `cli/src/model-catalog.test.ts`                                                | new     | Already present | Committed in `cfebbccc5`; `main` changed it later and the newer version is kept. |
| `cli/src/model-catalog.ts`                                                     | new     | Already present | Committed in `cfebbccc5`; `main` changed it later and the newer version is kept. |
| `cli/src/models-command.test.ts`                                               | new     | Already present | Identical here. Committed in `cfebbccc5`.                                        |
| `cli/src/models-command.ts`                                                    | new     | Already present | Identical here. Committed in `cfebbccc5`.                                        |

## Files from the API type error checkout

`/root/.876/worktrees/876-projects-agex_01a2960385cf7507a242b0d3f838a29a`, base commit `e9fb06c3f`.

| File                                                                                       | Kind    | Category        | Reason                                                                                                                                                                |
| ------------------------------------------------------------------------------------------ | ------- | --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/api/package.json`                                                                    | changed | Still needed    | Landed. The `typecheck` script ran out of memory without a larger heap.                                                                                               |
| `apps/api/src/http/__tests__/review-11-route-access.test.ts`                               | changed | Already present | The same edit is on this branch.                                                                                                                                      |
| `apps/api/src/modules/agent-capture/agent-capture.service.test.ts`                         | changed | Obsolete        | Test typing edit only. The current file passes the API typecheck.                                                                                                     |
| `apps/api/src/modules/agent-sessions/agent-session.service.ts`                             | changed | Obsolete        | Return types only. `main` typed these helpers another way. No edit needed in this Phase 1 area.                                                                       |
| `apps/api/src/modules/behaviour/daily-review.service.ts`                                   | changed | Already present | `main` types the set as `Set<TeamFlag>`.                                                                                                                              |
| `apps/api/src/modules/code/code.verification.ts`                                           | changed | Already present | Identical here.                                                                                                                                                       |
| `apps/api/src/modules/coordination/draft-context.service.ts`                               | changed | Already present | `main` already leaves out checks that have no Run.                                                                                                                    |
| `apps/api/src/modules/delivery/__tests__/delivery.decision-service.test.ts`                | changed | Obsolete        | Test typing edit only. The current file passes the API typecheck.                                                                                                     |
| `apps/api/src/modules/delivery/__tests__/delivery.managed-delegations.integration.test.ts` | changed | Obsolete        | Test typing edit only. The current file passes the API typecheck. The suite needs a database and was skipped.                                                         |
| `apps/api/src/modules/delivery/delivery.access-service.ts`                                 | changed | Already present | `main` already uses the Issue identifier as the key. The `taskId` default is not needed.                                                                              |
| `apps/api/src/modules/delivery/delivery.brief-snapshot.ts`                                 | changed | Already present | `main` already parses the guidance request through its schema.                                                                                                        |
| `apps/api/src/modules/delivery/delivery.context-service.ts`                                | changed | Already present | The log call and the guidance exposure are fixed on `main`. `main` passes the Execution's harness, where this copy passed nothing. The other edits are type cleanups. |
| `apps/api/src/modules/delivery/delivery.decision-references.ts`                            | changed | Already present | The same edit is on this branch.                                                                                                                                      |
| `apps/api/src/modules/delivery/delivery.execution-policy-service.ts`                       | changed | Already present | Identical here.                                                                                                                                                       |
| `apps/api/src/modules/delivery/delivery.execution-service.ts`                              | changed | Obsolete        | An Execution's `runId` is required in the schema, so the new guards cannot trigger. `main` already handles a Verification with no Run.                                |
| `apps/api/src/modules/delivery/delivery.notice-service.ts`                                 | changed | Already present | The same edit is on this branch.                                                                                                                                      |
| `apps/api/src/modules/delivery/delivery.plan-import.ts`                                    | changed | Already present | `main` already sets the Decision kind and maps effort `off` to `none`. The other edit is a local variable.                                                            |
| `apps/api/src/modules/delivery/delivery.report-repository.ts`                              | changed | Already present | Identical here.                                                                                                                                                       |
| `apps/api/src/modules/delivery/delivery.report-service.ts`                                 | changed | Already present | `main` already guards the attribution paths. The other edit is type only.                                                                                             |
| `apps/api/src/modules/delivery/delivery.repository.ts`                                     | changed | Already present | `main` already builds these events through `deliveryEventCreateInput`.                                                                                                |
| `apps/api/src/modules/delivery/delivery.serializers.ts`                                    | changed | Already present | `ExecutionRow.sessionTitle` is declared on `main`.                                                                                                                    |
| `apps/api/src/modules/delivery/delivery.worker-authorization.ts`                           | changed | Already present | `main` already handles an Issue with no Project.                                                                                                                      |
| `apps/api/src/modules/delivery/index.ts`                                                   | changed | Obsolete        | `export * from './delivery.lifecycle.js'` already exports the constant.                                                                                               |
| `apps/api/src/modules/docs/__tests__/docs.units.test.ts`                                   | changed | Obsolete        | Test typing edit only. The current file passes the API typecheck.                                                                                                     |
| `apps/api/src/modules/docs/docs.changes.repository.ts`                                     | changed | Already present | `main` already selects `number` and formats the display ID.                                                                                                           |
| `apps/api/src/modules/guidance/guidance.instruction-archive.test.ts`                       | changed | Obsolete        | Test typing edit only. The current file passes the API typecheck.                                                                                                     |
| `apps/api/src/modules/guidance/guidance.instruction-archive.ts`                            | changed | Obsolete        | The input already satisfies the type, so parsing it fixes nothing.                                                                                                    |
| `apps/api/src/modules/guidance/guidance.model-guidance.test.ts`                            | changed | Obsolete        | Test typing edit only. The current file passes the API typecheck.                                                                                                     |
| `apps/api/src/modules/guidance/guidance.repository.ts`                                     | changed | Already present | `main` fixes the missing column by reading the full name through the GitHub connection. This copy dropped the full name, so it is not used.                           |
| `apps/api/src/modules/guidance/guidance.service.test.ts`                                   | changed | Obsolete        | Test typing edit only. The current file passes the API typecheck.                                                                                                     |
| `apps/api/src/modules/guidance/guidance.service.ts`                                        | changed | Already present | The log calls are fixed on `main`. Removing the repository full name would undo newer work.                                                                           |
| `apps/api/src/modules/guidance/guidance.sync.test.ts`                                      | changed | Already present | The same edit is on this branch.                                                                                                                                      |
| `apps/api/src/modules/issues/__tests__/issues.completed-pages.test.ts`                     | changed | Obsolete        | Test typing edit only. The current file passes the API typecheck.                                                                                                     |
| `apps/api/src/modules/issues/issues.repository.ts`                                         | changed | Already present | The same edit is on this branch.                                                                                                                                      |
| `apps/api/src/modules/plans/plan-documents.repository.test.ts`                             | changed | Obsolete        | Test typing edit only. The current file passes the API typecheck.                                                                                                     |
| `apps/api/src/modules/preferences/preferences.service.ts`                                  | changed | Already present | The log calls are fixed on `main`.                                                                                                                                    |
| `apps/api/src/modules/projects/project-progress.service.ts`                                | changed | Already present | Identical here.                                                                                                                                                       |
| `apps/api/src/modules/projects/project-verification.service.ts`                            | changed | Obsolete        | The query only returns checks that have a Run.                                                                                                                        |
| `apps/api/src/modules/releases/__tests__/release-notes.integration.test.ts`                | changed | Obsolete        | Test typing edit only. The current file passes the API typecheck. The suite needs a database and was skipped.                                                         |
| `apps/api/src/modules/releases/release-notices.ts`                                         | changed | Already present | `main` removed the filter on the missing column. The release unit filter already limits rows to the Project.                                                          |
| `apps/api/src/modules/reviews/reviews.controller.ts`                                       | changed | Already present | `main` already parses each route parameter.                                                                                                                           |
| `apps/api/src/modules/reviews/reviews.escaped.ts`                                          | changed | Already present | `main` already converts the time with `toDbUnixSeconds`.                                                                                                              |
| `apps/api/src/modules/reviews/reviews.machine.ts`                                          | changed | Already present | `main` already converts the time with `toDbUnixSeconds`.                                                                                                              |
| `apps/api/src/modules/reviews/reviews.service.test.ts`                                     | changed | Obsolete        | Test typing edit only. The current file passes the API typecheck.                                                                                                     |
| `apps/api/src/modules/reviews/reviews.service.ts`                                          | changed | Already present | `main` already converts the time with `toDbUnixSeconds`.                                                                                                              |
| `apps/api/src/modules/software/__tests__/software.system-map.test.ts`                      | changed | Obsolete        | A type guard in a mock. It does not fix the test that fails here.                                                                                                     |
| `apps/api/src/modules/software/software.seed.catalog.test.ts`                              | changed | Obsolete        | Test typing edit only. The current file passes the API typecheck.                                                                                                     |
| `apps/api/src/modules/templates/issue-templates.controller.ts`                             | changed | Already present | `main` already checks that the principal exists.                                                                                                                      |
| `apps/api/src/modules/tenants/public-sharing.service.ts`                                   | changed | Obsolete        | Type only. It does not change the result.                                                                                                                             |
| `apps/api/src/modules/work-structure/goal-list.repository.ts`                              | changed | Already present | `main` already types the page conditions.                                                                                                                             |
| `apps/api/src/providers/hosted-package.ts`                                                 | changed | Already present | Identical here.                                                                                                                                                       |
| `apps/api/src/providers/provider-ids.test.ts`                                              | changed | Obsolete        | Test typing edit only. The current file passes the API typecheck.                                                                                                     |
| `sdk/src/contracts.ts`                                                                     | changed | Already present | `main` already exports the three attribution types.                                                                                                                   |
| `apps/api/src/modules/guidance/guidance.test-support.ts`                                   | new     | Obsolete        | Helper used only by the test edits that were dropped.                                                                                                                 |
| `apps/api/src/providers/hosted-provider-module.d.ts`                                       | new     | Obsolete        | `main` declares this package in `src/types/hosted-provider-package.d.ts`.                                                                                             |
