# Fleet board claim state and age

## Summary

The Fleet board now reports each claim holder's execution state and the elapsed time since the claim began. It works for holders without a machine assignment or user name. The board invokes existing tenant session reconciliation, which releases ended claims and preserves existing lapsed-claim recovery behavior. Cleanup selects eligible claims before applying its 200-row limit.

## How it works now

For each claim, the API reads its execution's server activity and runtime binding, derives the session state, and computes claim age from `startedAt`. The CLI renders a row such as `claim PROJ-300 agex_bob running 10m Bob`. A tenant reconciliation before the board read releases claims whose executions have ended.

## Acceptance criteria

- [x] Claim rows show holder state and age. The API derives state from server activity and runtime binding using the shared session state function. The SDK validates both fields and the CLI renders them.
- [x] Claims held by ended Executions are released. Existing reconciliation runs when the board is read, and ended executions are candidates even with a recent claim heartbeat. The board shows `ended` while the runtime has exited and reconciliation is pending.

## Changed files

- `apps/api/src/modules/agent-sessions/index.ts` and `apps/api/src/modules/delivery/delivery.execution-request-service.ts`: expose and invoke the existing throttled reconciliation.
- `apps/api/src/modules/delivery/delivery.fleet-status-access.test.ts`: cover reconciliation before board retrieval.
- `apps/api/src/modules/execution-requests/execution-request.service.ts` and `apps/api/src/modules/execution-requests/execution-request.service.test.ts`: derive and verify holder state and claim age, including observed activity without an assigned machine.
- `apps/api/src/modules/issue-claims/issue-claim.service.ts` and `apps/api/src/modules/issue-claims/issue-claim.service.test.ts`: filter cleanup candidates before the batch limit and verify release of a recently active ended execution.
- `sdk/src/execution-requests.ts` and `sdk/src/execution-requests.test.ts`: define and verify the board claim fields.
- `cli/src/daemon/fleet-command.ts` and `cli/src/daemon/fleet-board.test.ts`: render and verify state, age and optional owner identity.

## Verification

| Check | Result |
| --- | --- |
| `pnpm --filter @876/projects-api exec vitest run src/modules/delivery/delivery.fleet-status-access.test.ts src/modules/execution-requests/execution-request.service.test.ts src/modules/issue-claims/issue-claim.service.test.ts` | Passed, 47 tests in 3 files (observed). |
| `pnpm --filter @876/agent-runtime exec vitest run src/daemon/fleet-board.test.ts` | Passed, 14 tests (observed). |
| `pnpm --filter @876/projects exec vitest run src/execution-requests.test.ts` | Passed, 5 tests (observed). |
| `pnpm --filter @876/projects-api typecheck` | Failed with Node heap exhaustion, exit 134 (observed). |
| `NODE_OPTIONS=--max-old-space-size=8192 pnpm --filter @876/projects-api typecheck` | Failed, exit 2 (observed twice). The captured retry emitted 267 TypeScript diagnostics, all outside the changed files. Examples include existing review contract mismatches and a missing `@876/projects-provider-876` module. |
| `pnpm --filter @876/agent-runtime typecheck` | Passed (observed). |
| `pnpm --filter @876/projects typecheck` | Passed (observed). |
| `pnpm check:architecture` | Passed (observed). |
| `git diff --check` | Passed (observed). |
| `pnpm --filter @876/projects-api exec eslint --config eslint.config.mjs src/modules/agent-sessions/index.ts src/modules/delivery/delivery.execution-request-service.ts src/modules/delivery/delivery.fleet-status-access.test.ts src/modules/execution-requests/execution-request.service.ts src/modules/execution-requests/execution-request.service.test.ts src/modules/issue-claims/issue-claim.service.ts src/modules/issue-claims/issue-claim.service.test.ts` | Failed, 10 existing explicit `any` errors and 3 warnings (observed). The errors are present in the unchanged fixture code at `HEAD`. |
| `pnpm --filter @876/agent-runtime exec eslint src/daemon/fleet-command.ts src/daemon/fleet-board.test.ts` | Passed with 7 existing unused-variable warnings (observed). |
| `pnpm --filter @876/projects exec eslint src/execution-requests.ts src/execution-requests.test.ts` | Passed (observed). |
| `docs.check` workflow with changed code paths and `dryRun: true` | Previewed without writing records (observed). |

## Deviations

- Continued the previous worker's uncommitted changes. Scope stayed within the existing API, SDK and CLI implementation.
- The initial 876 Projects context established the Brief and session. The Project and Run detail sections were unavailable to the delegated credential. Native harness todo tools were unavailable, so the session task list was updated through `projects_session`.
- Full suites, full package lint and builds were not run. The Brief requests scoped tests and typechecks, and the API package has no `boundaries` script. No live database or deployment checks were run.

## Known limitations

- Reconciliation uses the existing 30-second per-tenant throttle and 200-claim cleanup batch. Recently ended runtime bindings are displayed as ended until the existing session sweeper finalizes them. No production data was changed or inspected.
- The existing API fixture lint errors remain outside the Brief's scope.
- API-wide typechecking remains red because of the 267 diagnostics outside the changed files. The retry log is `/tmp/proj-1114-api-typecheck.log`. No unrelated modules were edited to address these failures.

## Follow-up actions

- Resolve the API-wide typecheck diagnostics and existing fixture lint errors in their owning workstreams before requiring a green package-wide check.
