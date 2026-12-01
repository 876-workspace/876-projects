# Brief 03b: fixes from the review of Brief 03 (Issue claims)

Work only in `/root/wt/plan-fleet-board`, on top of the uncommitted Brief 03 changes. Read `plans/fleet-board/reports/03-issue-claims-report.md` first. Don't edit `mcp/src/config.ts`, `mcp/src/format.ts`, `mcp/src/gateway/context.ts`, `mcp/src/index.ts` or `cli/src/integration/*`.

## Fix
1. **A swallowed error aborts the transaction.**
   - Problem: `releaseLapsed` (`apps/api/src/modules/issue-claims/issue-claim.service.ts`) catches a failed `restoreAfterLapsedClaim` inside the caller's interactive transaction. In Postgres, a failed statement aborts the whole transaction, so every later statement in that session `retrieve` or `list` fails.
   - Fix: wrap each restore in a savepoint (`SAVEPOINT claim_restore` / `ROLLBACK TO SAVEPOINT claim_restore` / `RELEASE SAVEPOINT`, through `tx.$executeRawUnsafe` with a fixed name). On failure, roll back to the savepoint and log; the transaction then continues.
   - Test: a restore that throws leaves the transaction usable, so a later query in the same transaction succeeds. Use a mocked client that models the abort if the existing tests use mocks.
2. **Repository identity is machine-dependent.**
   - Problem: `cli/src/claim-context.ts` sends the raw `git remote get-url origin`. `git@github.com:owner/repo.git`, `https://github.com/owner/repo` and `ssh://git@github.com/owner/repo.git` must all be the same repository.
   - Fix: add one normalizer, `host/owner/repo`, lower-case, with no scheme, user, `.git` or trailing slash. Put it in the SDK, so the API and CLI share it. Apply it on the CLI before sending and in the API before storing and comparing (`claimIssue`), so clients that send raw URLs still match.
   - Tests: a table test of normalizer inputs, and a scope conflict between two claims whose raw URLs differ.

## Checks
- Run one at a time through `eight76 heavy --class check`.
- Before each typecheck, check that `free -m` shows at least 4.5 GB available. If not, wait with `eight76 heavy --max-wait 30m`; don't run it anyway. Another orchestrator shares hz-main.
- `NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit -p apps/api`, then the same for `sdk` and `cli`.
  - Fix every error in files Brief 03 or this brief changed.
  - List the remaining errors with their files. The `cli` errors in `daemon/delegations.test.ts`, `daemon/engine.ts`, `daemon/proc-scan.ts`, `daemon/root-sandbox.test.ts` and `integration/hook-lineage.test.ts` existed before; confirm they are on `origin/main` with `git stash`-free means (for example `git show origin/main:<file>`) and don't fix them.
- Scoped vitest with `--maxWorkers=1`:
  - `src/modules/issue-claims`, `agent-session.service.test.ts` and `issue-transitions.test.ts` in `apps/api`;
  - `delivery.managed-delegation-service.test.ts`;
  - the normalizer test.

## Constraints
- No commits, pushes, deploys, applied migrations or MCP writes.
- Never delete, skip or loosen a test.

## Report
Write `plans/fleet-board/reports/03b-issue-claims-fixes-report.md`. Include:
- the change for each fix (file:line);
- every check with its real command and result, including the typecheck error counts.
