# Database Phase 3 unit test fixes (`3464c730`)

Status: final, completed. Nothing committed, pushed, stashed or reset. No forbidden paths (`apps/api/prisma/`, `apps/api/src/modules/{software,docs,knowledge,behaviour,teams,projects}`, `src/`, `sdk/`) edited. Temporary worktree `/tmp/db3-base` created for the baseline comparison and removed afterward. Only the local test database env vars (`PROJECTS_DATABASE_URL` / `PROJECTS_DIRECT_DATABASE_URL` on `127.0.0.1:55444/projects_test`) were exported; no migrations, `db push`, or `reset` were run.

## Baseline comparison: `3464c730^` (`dc4837df`) vs `3464c730`

Command run (in temporary worktree `/tmp/db3-base`, with `env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID`, `PROJECTS_DATABASE_URL=postgresql://postgres:localtest@127.0.0.1:55444/projects_test`, `PROJECTS_DIRECT_DATABASE_URL=$PROJECTS_DATABASE_URL`, through `eight76 heavy --class test --key vitest:876-projects-api`):

```bash
npx vitest run src --maxWorkers=1 --exclude '**/*.integration.test.ts' --shard=<k/N>
```

Notes on execution:
- `pnpm install --offline` in `/tmp/db3-base` failed with `ERR_PNPM_NO_OFFLINE_TARBALL` (`@base-ui/react@1.7.0`, `@aws-sdk/client-s3@3.1164.0`) because those tarballs were absent from `/root/.local/share/pnpm/store/v11`. Since `pnpm-lock.yaml` and workspace `package.json` files were identical between `dc4837df`, `3464c730`, and `HEAD`, `/tmp/db3-base` linked `node_modules/.pnpm` to the main workspace `.pnpm` directory, copied the relative workspace symlinks (keeping `@876/projects` pointing into `/tmp/db3-base/sdk`), and ran `node src/scripts/prisma-generate.mjs` against each commit's Prisma schema before running Vitest.
- Unsharded runs of all 487 files hit `eight76 heavy` exit 75 (`Operation lease or daemon connection lost`) under host CPU load, so each commit was run across disjoint Vitest shards covering 100% of unit test files, strictly one heavy command at a time.

### Failures at `3464c730^` (`dc4837df`) — pre-existing

| Shard | Files (failed / passed / skipped / total) | Tests (failed / passed / skipped / total) | Failing files |
|---|---|---|---|
| `1/4` | 2 / 120 / 0 / 122 | 5 / 1575 / 0 / 1580 | `src/modules/__tests__/module-boundaries.test.ts` (4), `src/modules/integration/__tests__/integration.openapi.test.ts` (1) |
| `2/4` | 1 / 121 / 0 / 122 | 1 / 1372 / 0 / 1373 | `src/configuration/providers.test.ts` (1) |
| `3/4` | 2 / 120 / 0 / 122 | 3 / 1372 / 0 / 1375 | `src/workers/__tests__/development-automation.test.ts` (1), `src/modules/preferences/preferences.service.test.ts` (2) |
| `4/4` | 1 / 119 / 1 / 121 | 1 / 1599 / 4 / 1604 | `src/modules/teams/__tests__/identity-inventory.test.ts` (1) |
| **Total** | **6 / 480 / 1 / 487** | **10 / 5918 / 4 / 5932** | **6 pre-existing failing files (10 tests)** |

### Failures at `3464c730`

| Shard | Files (failed / passed / skipped / total) | Tests (failed / passed / skipped / total) | Failing files |
|---|---|---|---|
| `1/8` | 1 / 60 / 0 / 61 | 5 / 811 / 0 / 816 | **`src/modules/issues/__tests__/issue-transitions.test.ts` (5)** |
| `2/8` | 3 / 58 / 0 / 61 | 7 / 757 / 0 / 764 | `src/modules/__tests__/module-boundaries.test.ts` (4), `src/modules/integration/__tests__/integration.openapi.test.ts` (1), **`src/modules/delivery/__tests__/delivery.development-policy-rules.test.ts` (2)** |
| `2/4` | 2 / 120 / 0 / 122 | 12 / 1361 / 0 / 1373 | `src/configuration/providers.test.ts` (1), **`src/modules/delivery/__tests__/delivery.plan-reconcile.test.ts` (11)** |
| `3/4` | 3 / 119 / 0 / 122 | 4 / 1371 / 0 / 1375 | `src/workers/__tests__/development-automation.test.ts` (1), `src/modules/preferences/preferences.service.test.ts` (2), **`src/modules/delivery/__tests__/delivery.verification-evidence.test.ts` (1)** |
| `4/4` | 2 / 118 / 1 / 121 | 6 / 1594 / 4 / 1604 | `src/modules/teams/__tests__/identity-inventory.test.ts` (1), **`src/modules/delivery/__tests__/delivery.status-cascade.test.ts` (5)** |
| **Total** | **11 / 475 / 1 / 487** | **34 / 5894 / 4 / 5932** | **6 pre-existing + 5 new failing files (+24 failing tests)** |

(`1/8` + `2/8` partition the exact same 122 files as `1/4`, after `1/4` hit exit 75 before completing.)

### Exact list of failures caused by `3464c730` (5 files, 24 tests)

1. `apps/api/src/modules/delivery/__tests__/delivery.development-policy-rules.test.ts` (2 failures):
   - `stores and returns an ordered rule list`
   - `round-trips an update to off through policy reads`
2. `apps/api/src/modules/delivery/__tests__/delivery.plan-reconcile.test.ts` (11 failures):
   - All 11 `plan.reconcile` cases invoking `retrieveDecisionApproval` (`TypeError: prisma.projectDevelopmentPolicy.findFirst is not a function` and call-count assertions on `findUnique`).
3. `apps/api/src/modules/delivery/__tests__/delivery.status-cascade.test.ts` (5 failures):
   - All 5 `decision-approval policy in cascadeImplementationStart` cases (`TypeError: prisma.projectDevelopmentPolicy.findFirst is not a function`).
4. `apps/api/src/modules/delivery/__tests__/delivery.verification-evidence.test.ts` (1 failure):
   - `defaults verificationReuse to allowed and persists updates to never`
5. `apps/api/src/modules/issues/__tests__/issue-transitions.test.ts` (5 failures — beyond the 4 files initially noted in the brief):
   - `uses the team completed workflow state when the Issue belongs to a team with one`
   - `falls back to organization workflow states when the team has no non-archived state of that category`
   - `uses organization workflow states when the Issue has no team`
   - `moves To do to In progress when work starts`
   - `moves In review to Done when the PR merges`

## Fixes applied

In commit `3464c730`, `ProjectDevelopmentPolicy` replaced `@unique` on `projectId` with composite `@@unique([tenantId, projectId])`. The production changes in `delivery.policy-repository.ts` (`updatePolicy(tenantId, projectId, data)` using `where: { tenantId_projectId }` and `retrieveDecisionApproval` / `retrieveVerificationReuse` / `retrieveExecutionRules` using `findFirst`), `delivery.policy-service.ts` (`repository.updatePolicy(resolved.data.tenantId, resolved.data.projectId, ...)`), and `issues.service.ts` (`transaction.transactionClient.projectDevelopmentPolicy.findFirst`) are right for the tenant-keyed schema; only the unit test mocks and call-argument assertions were out of date.

| File:line | Fix |
|---|---|
| `apps/api/src/modules/delivery/__tests__/delivery.development-policy-rules.test.ts:82-86` | Updated `expect(mocks.updatePolicy).toHaveBeenCalledWith(...)` to assert `('ten_1', 'prj_1', expect.objectContaining({ executionRules: [rule, second] }))`. |
| `apps/api/src/modules/delivery/__tests__/delivery.development-policy-rules.test.ts:136-144` | Updated `mocks.updatePolicy.mockImplementation` parameter list to `(_tenantId, _projectId, patch)` so the patch object is applied to `stored`. |
| `apps/api/src/modules/delivery/__tests__/delivery.development-policy-rules.test.ts:160-163` | Updated `expect(mocks.updatePolicy).toHaveBeenCalledWith(...)` to assert `('ten_1', 'prj_1', { liveCapture: 'off', updatedAt: expect.any(BigInt) })`. |
| `apps/api/src/modules/delivery/__tests__/delivery.verification-evidence.test.ts:514-518` | Updated `expect(mocks.updatePolicy).toHaveBeenCalledWith(...)` to assert `('ten_1', 'prj_1', expect.objectContaining({ verificationReuse: 'never' }))`. |
| `apps/api/src/modules/delivery/__tests__/delivery.plan-reconcile.test.ts:213-218` | Changed mocked `prisma.projectDevelopmentPolicy.findUnique` to `findFirst`. |
| `apps/api/src/modules/delivery/__tests__/delivery.plan-reconcile.test.ts:3339,3354,3362,3450` | Updated policy lookup call-count assertions and `.mockClear()` from `mocks.prisma.projectDevelopmentPolicy.findUnique` to `findFirst`. |
| `apps/api/src/modules/delivery/__tests__/delivery.status-cascade.test.ts:219-228` | Changed mocked `prisma.projectDevelopmentPolicy.findUnique` to `findFirst`. |
| `apps/api/src/modules/issues/__tests__/issue-transitions.test.ts:458,540,633,702,787` | Changed all 5 mocked `transactionClient.projectDevelopmentPolicy.findUnique` entries to `findFirst` (covering the 5 failing tests plus the canceled-issue fixture for consistency; preserved concurrent Phase 11 edits elsewhere in the file). |

## Verification (real results)

### Targeted run of the 5 fixed files + ESLint

- Command:
  ```bash
  cd /root/projects/876-projects/apps/api && export PROJECTS_DATABASE_URL=postgresql://postgres:localtest@127.0.0.1:55444/projects_test PROJECTS_DIRECT_DATABASE_URL="$PROJECTS_DATABASE_URL" && eight76 heavy --class test --key vitest:876-projects-api -- env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID npx vitest run --maxWorkers=1 src/modules/delivery/__tests__/delivery.development-policy-rules.test.ts src/modules/delivery/__tests__/delivery.plan-reconcile.test.ts src/modules/delivery/__tests__/delivery.status-cascade.test.ts src/modules/delivery/__tests__/delivery.verification-evidence.test.ts src/modules/issues/__tests__/issue-transitions.test.ts
  ```
- Result: **5 passed (5 files), 108 passed (108 tests)**, 0 failed (duration 32.63s). Observed.
- Command:
  ```bash
  cd /root/projects/876-projects/apps/api && npx eslint --config eslint.config.mjs src/modules/delivery/__tests__/delivery.development-policy-rules.test.ts src/modules/delivery/__tests__/delivery.plan-reconcile.test.ts src/modules/delivery/__tests__/delivery.status-cascade.test.ts src/modules/delivery/__tests__/delivery.verification-evidence.test.ts src/modules/issues/__tests__/issue-transitions.test.ts
  ```
- Result: exit 0, 0 errors, 0 warnings. Observed.

### Final full API unit test run (current working tree, 6 shards)

Command: `npx vitest run src --maxWorkers=1 --exclude '**/*.integration.test.ts' --shard=<1..6>/6` through `eight76 heavy --class test --key vitest:876-projects-api`, with `env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID` and local test DB URLs.

| Shard | Files (failed / passed / skipped / total) | Tests (failed / passed / skipped / total) | Duration |
|---|---|---|---|
| `1/6` | 4 / 79 / 0 / 83 | 15 / 1142 / 0 / 1157 | 238.19s |
| `2/6` | 4 / 79 / 0 / 83 | 11 / 841 / 0 / 852 | 220.27s |
| `3/6` | 6 / 77 / 0 / 83 | 23 / 961 / 0 / 984 | 226.41s |
| `4/6` | 2 / 81 / 0 / 83 | 2 / 876 / 0 / 878 | 217.86s |
| `5/6` | 1 / 81 / 0 / 82 | 2 / 1036 / 0 / 1038 | 221.46s |
| `6/6` | 5 / 76 / 1 / 82 | 11 / 1071 / 4 / 1086 | 200.15s |
| **Total** | **22 / 473 / 1 / 496** | **64 / 5927 / 4 / 5995** | — |

Zero of the 5 files broken by `3464c730` failed. Every remaining failure in the working tree is either:
- **Pre-existing at `3464c730^` (6 files, 10 tests):** `module-boundaries.test.ts` (4), `integration.openapi.test.ts` (1), `providers.test.ts` (1), `development-automation.test.ts` (1), `preferences.service.test.ts` (2), `identity-inventory.test.ts` (1).
- **From concurrent Phase 11 uncommitted changes in this working tree (16 files, 54 tests — all 16 passed cleanly at `3464c730`):** `docs.reads.routes.test.ts` (1), `knowledge.walkthroughs.routes.test.ts` (2), `software-relations.test.ts` (10), `goal-delete-race.test.ts` (2), `local.test.ts` (1), `delivery.brief-review-fixes.routes.test.ts` (5), `docs.archive.test.ts` (4), `docs.gaps.routes.test.ts` (11), `delivery.report-http.test.ts` (1), `external-work-items.routes.test.ts` (4), `software.book.test.ts` (2), `docs.page-reads.routes.test.ts` (1), `docs.approval.routes.test.ts` (3), `session-auth.test.ts` (3), `home-dashboard.service.test.ts` (1), `teams.routes.test.ts` (3) — e.g. `teamPrincipal` / `attachOrganizationProjectScope` mocks and `projects/team-not-in-project` from Phase 11's in-flight work.

## Cleanup

- Temporary worktree `/tmp/db3-base` removed (`git worktree remove --force /tmp/db3-base`); verified absent in `git worktree list`.
- `fleet-reap` checked: no processes, tmux sessions, or worktrees left by this worker.
