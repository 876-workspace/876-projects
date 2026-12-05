# Finalization for unregistered repositories

## Outcome

Finalize accepts matching GitHub merge evidence when the pull request repository is not registered, and continues the Run closeout.

## Work performed

Reproduced the reported failure and added server and CLI regression coverage.

## Cause

The reproduction showed that commit attribution tolerates the missing repository and the input PR URL matches the evidence, but development link creation returns `projects/repository-not-found` and fails the links step. Reconciliation is not called without a resolved repository.

## How it works now

Skip the missing PR link only for that error when no repository was resolved and matching merge evidence exists. The links step records why the link was skipped. Missing or mismatched evidence still fails the step. The CLI already sends evidence for the reported URL; a test covers it.

## Changes

The changed files are:

- `apps/api/src/modules/delivery/delivery.run-finalize.ts`
- `apps/api/src/modules/delivery/__tests__/delivery.run-finalize.test.ts`
- `cli/src/run-finalize.test.ts`

## Verification

| Check | Result |
| --- | --- |
| `eight76 heavy --class test --key proj328-reproduce -- pnpm --filter @876/projects-api test src/modules/delivery/__tests__/delivery.run-finalize.test.ts` | Observed expected regression: links step failed before the fix. |
| `eight76 heavy --class test --key proj328-api-test -- pnpm --filter @876/projects-api test src/modules/delivery/__tests__/delivery.run-finalize.test.ts` | Observed: passed, 29 tests. |
| `eight76 heavy --class test --key proj328-cli-test -- pnpm --filter @876/agent-runtime test src/run-finalize.test.ts` | Observed: three existing worktree tests failed because the session's `PROJECTS_DAEMON_DIR` overrides their fixture directory. |
| `eight76 heavy --class test --key proj328-cli-test-clean-env -- env -u PROJECTS_DAEMON_DIR pnpm --filter @876/agent-runtime test src/run-finalize.test.ts` | Observed: passed, 39 tests. |
| `eight76 heavy --class check --key proj328-cli-types -- pnpm --filter @876/agent-runtime typecheck` | Observed: passed. |
| `eight76 heavy --class check --key proj328-api-types -- pnpm --filter @876/projects-api typecheck` | Observed: Node heap exhausted at 2 GB. |
| `eight76 heavy --class check --memory 4g --key proj328-api-types-retry2 -- env NODE_OPTIONS=--max-old-space-size=3584 pnpm --filter @876/projects-api typecheck` | Observed: Node heap exhausted at 3.5 GB. |
| `git diff --check` | Observed: passed. |
| `docs.check` | Observed: refused: worker credential lacks `documentation.read`. |
| `eight76 heavy --class check --memory 5400m --max-wait 1m --key proj328-api-types-larger -- env NODE_OPTIONS=--max-old-space-size=4608 pnpm --filter @876/projects-api typecheck` | Observed: stopped after 2.5 minutes without diagnostics when available swap fell to 112 MB; API typecheck remains unverified. |

## Not done

Run the API typecheck on a host with sufficient memory. An authorized user must run `docs.check` on the changed paths; this worker was denied documentation access.
