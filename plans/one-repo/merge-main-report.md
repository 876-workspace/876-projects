# PROJ-188 merge from main

The merge of `origin/main` (`f29867d83cd4cdeaacf4c1606c5852ad4f0f323f`) into `feat/proj-188-one-open-source-repo` (`d4830b5c019d0b7d74c2c81fc85fa50969ae5120`) was staged when this verification attempt began. Another process committed it as `d540e536f9cb85a27844050f1324b12b7f51d814` during verification. `git ls-remote` confirmed the remote feature branch points to that same commit. This attempt made no commit, push, or branch rewrite.

## Resolution and review

- The sole conflict was in `apps/api/src/modules/plans/index.ts`. The resolved module exports `planImportRevisionAt` for the revision-aware plan importer and retains `findPlanProjectId`, `listPlanProjects`, `listPlanRevisionBodies`, and the branch’s `plan-documents.js` boundary. The automatically merged `plans.reads.ts` provides both the new tenant-scoped revision lookup and the branch’s tenant-scoped ownership reads.
- I compared all 15 files Git auto-merged without conflicts against both parents. The API manifest retains the branch’s provider startup and migration preflight script together with main’s `diff` dependency and matching lockfile entry. The SDK export manifest and publication policy include main’s `agent-tools/tool-timeout` and the branch’s customers and delivery-library exports and projects-origins wildcard entry.
- The agent-session repository combines the branch’s delivery module import with main’s stalled-child reconciliation. The service combines the configurable Projects web origin with main’s session rerooting and Brief-bound guard. Both parents’ test changes remain present. The CLI and portal test changes preserve the branch’s fixture updates and main’s new scenarios and assertions. `.gitignore` retains the branch’s removals and main’s agent-tool build exclusions.

## Verification

The verification commands ran serially through `eight76 heavy`. Retries moved `TMPDIR` to a directory on the root filesystem because the host’s `/tmp` tmpfs filled during the first test run.

| Command | Exit | Observed result |
| --- | --- | --- |
| `git fetch origin` | 0 | Refreshed `origin/main`. |
| `git merge --no-commit origin/main` | 1 | Stopped at the single plans export conflict. |
| `git add -- apps/api/src/modules/plans/index.ts` | 0 | Staged the resolution. |
| `git ls-files -u` | 0 | Empty output. |
| `git diff --cached --check` | 0 | Passed. |
| `eight76 heavy --class check --key proj-188-merge-api-types -- pnpm --filter @876/projects-api typecheck` | 137 | `tsc --noEmit` was killed before emitting diagnostics. |
| `eight76 heavy --class check --key proj-188-merge-api-types-bounded -- env TMPDIR="$VERIFY_TMP" NODE_OPTIONS=--max-old-space-size=1200 pnpm --filter @876/projects-api typecheck` | 75 | The `eight76` lease or daemon connection was lost and it stopped `tsc`. |
| `eight76 heavy --class test --key proj-188-merge-api-tests -- pnpm --filter @876/projects-api test --maxWorkers=1 src/modules/plans src/modules/agent-sessions` | 1 | 225 passed, 13 skipped, and 4 plans access assertions failed. Three suites failed to load with `ENOSPC` on `/tmp`. |
| `eight76 heavy --class test --key proj-188-merge-api-tests-disk -- env TMPDIR="$VERIFY_TMP" pnpm --filter @876/projects-api test --maxWorkers=1 src/modules/plans src/modules/agent-sessions` | 137 | Killed before a suite summary. |
| `eight76 heavy --class test --key proj-188-merge-api-tests-threads -- env TMPDIR="$VERIFY_TMP" NODE_OPTIONS=--max-old-space-size=640 pnpm --filter @876/projects-api test --pool=threads --maxWorkers=1 src/modules/plans src/modules/agent-sessions` | 137 | Reproduced the four plans access failures, then was killed before the summary. |
| `eight76 heavy --class test --key proj-188-merge-api-tests-missed -- env TMPDIR="$VERIFY_TMP" NODE_OPTIONS=--max-old-space-size=640 pnpm --filter @876/projects-api test --pool=threads --maxWorkers=1 src/modules/agent-sessions/agent-session.mapper.test.ts src/modules/agent-sessions/agent-session.repository.test.ts src/modules/plans/plans.completeness.test.ts` | 137 | Focused retry for the three suites blocked by `ENOSPC` was killed before results. |
| `eight76 heavy --class test --key proj-188-merge-preflight -- env TMPDIR="$VERIFY_TMP" node --test apps/api/src/scripts/__tests__/migration-preflight.test.mjs` | 0 | 4 tests passed. |
| `eight76 heavy --class build --key proj-188-merge-sdk -- env TMPDIR="$VERIFY_TMP" pnpm --filter @876/projects build` | 75 | The `eight76` lease or daemon connection was lost and it stopped the build. |
| `eight76 heavy --class build --key proj-188-merge-sdk-bounded -- env TMPDIR="$VERIFY_TMP" NODE_OPTIONS=--max-old-space-size=700 pnpm --filter @876/projects build` | 134 | The TypeScript build reached the 700 MiB Node heap limit. |
| `eight76 heavy --class build --key proj-188-merge-sdk-final -- env TMPDIR="$VERIFY_TMP" NODE_OPTIONS=--max-old-space-size=1536 pnpm --filter @876/projects build` | 75 | The lease or daemon connection was lost again. |
| `eight76 heavy --class check --key proj-188-merge-migrations -- env TMPDIR="$VERIFY_TMP" node apps/api/src/scripts/check-migrations.mjs` | 0 | Migration diagnostic-output check passed. |
| `eight76 heavy --class test --key proj-188-merge-sdk-exports -- env TMPDIR="$VERIFY_TMP" pnpm --filter @876/projects exec vitest run --maxWorkers=1 src/publication.test.ts` | 0 | 4 tests passed. |

## Comparison with main

I used a detached worktree at the exact fetched main revision.

| Command | Exit | Observed result |
| --- | --- | --- |
| `env TMPDIR="$VERIFY_TMP" pnpm install --offline --frozen-lockfile --ignore-scripts` | 0 | Installed baseline dependencies. |
| `eight76 heavy --class check --key proj-188-main-generate -- env TMPDIR="$VERIFY_TMP" pnpm --filter @876/projects-api generate` | 1 | Prisma loaded the schema and then exited without a diagnostic. The baseline used a copy of the existing generated client from a separate checkout at the same main commit with a clean Prisma schema. |
| `eight76 heavy --class test --key proj-188-main-plan-access -- env TMPDIR="$VERIFY_TMP" NODE_OPTIONS=--max-old-space-size=640 pnpm --filter @876/projects-api test --pool=threads --maxWorkers=1 src/modules/plans/plans.access.routes.test.ts` | 137 | Killed before test results. Source comparison confirmed that main has the same missing `projectMember.findMany` mock and the same call site. The four failing assertions were observed on the merge only. |
| `eight76 heavy --class build --key proj-188-main-sdk -- env TMPDIR="$VERIFY_TMP" NODE_OPTIONS=--max-old-space-size=1536 pnpm --filter @876/projects build` | 137 | Main’s SDK compiler was killed before producing a compiler result. The merge’s 700 MiB heap limit and lease loss were observed on the merge only. |
| `eight76 heavy --class check --key proj-188-main-api-types-bounded -- env TMPDIR="$VERIFY_TMP" NODE_OPTIONS=--max-old-space-size=1200 pnpm --filter @876/projects-api typecheck` | 134 | Main’s compiler exhausted the 1200 MiB Node heap. Both revisions were blocked before TypeScript produced a result. |
| `git diff --exit-code f29867d83cd4cdeaacf4c1606c5852ad4f0f323f -- apps/api/src/modules/plans/plans.access.routes.test.ts apps/api/src/modules/software/project-access.ts` | 0 | Both files are identical to main. |

The initial `/tmp` exhaustion was observed on the merge only. The baseline used disk-backed temporary storage from the start. The API test process was killed with exit 137 on both revisions. The DB-backed plans integration suite was skipped by the default API test configuration.

### Independent verification

The commands below used the same merge tree. The initial fetch confirmed that `MERGE_HEAD`, `FETCH_HEAD`, and `origin/main` all pointed to `f29867d8`.

| Command | Exit | Observed result |
| --- | --- | --- |
| `git fetch origin main` | 0 | Confirmed the pending merge used current `origin/main`. |
| `git merge --no-commit origin/main` | 128 | Git reported that the requested merge was already in progress. |
| `git merge-tree --name-only HEAD MERGE_HEAD` | 1 | Independently reproduced the sole conflict in the plans export module without changing the index. |
| `eight76 heavy --class check --key proj-188-phase4-typecheck --max-wait 120s -- pnpm --filter @876/projects-api typecheck` | 137 | The kernel OOM killer stopped Node before TypeScript emitted diagnostics. |
| `eight76 heavy --class test --key proj-188-phase4-api-tests --max-wait 120s -- env NODE_OPTIONS=--max-old-space-size=448 pnpm --filter @876/projects-api test --maxWorkers=1 --pool=threads --no-file-parallelism src/modules/plans src/modules/agent-sessions` | 137 | Four Plans access tests failed with `prisma.projectMember.findMany is not a function` before the kernel OOM killer stopped the suite. |
| `eight76 heavy --class test --key proj-188-phase4-preflight --max-wait 90s -- node --test apps/api/src/scripts/__tests__/migration-preflight.test.mjs` | 0 | All four preflight tests passed. |
| `eight76 heavy --class check --key proj-188-phase4-migrations --max-wait 90s -- node apps/api/src/scripts/check-migrations.mjs` | 75 | Host pressure prevented admission. The command did not run on this attempt. |
| `eight76 heavy --class build --key proj-188-phase4-sdk --max-wait 90s -- env NODE_OPTIONS=--max-old-space-size=768 pnpm --filter @876/projects build` | 134 | TypeScript exhausted the 768 MiB Node heap. |
| `eight76 heavy --class check --key proj-188-phase4-migrations --max-wait 120s -- env TMPDIR="$VERIFY_TMP" node apps/api/src/scripts/check-migrations.mjs` | 0 | Migration diagnostic-output check passed. |
| `eight76 heavy --class test --key proj-188-main-plan-access -- env TMPDIR="$VERIFY_TMP" NODE_OPTIONS=--max-old-space-size=640 pnpm --filter @876/projects-api test --pool=threads --maxWorkers=1 src/modules/plans/plans.access.routes.test.ts` | 137 | The parallel verification attempt observed this command start on main and get killed before results. A separate attempt using the prepared main checkout was killed while waiting for admission. |
| `git diff HEAD^1 HEAD --check` | 0 | No whitespace errors in changes introduced by the merge. |

The failing Plans access fixture and the project access code it exercises are byte-identical to main. The fixture provides only `projectMember.findFirst`, while the service calls `findMany`. The source mismatch is present on main. The main test run ended before it could confirm those four runtime failures. The combined suite's other incomplete results, the API type check, and the SDK build have no completed main comparison from this attempt. The original `/tmp` exhaustion, the kernel kills, and the heavy queue and lease errors are host failures. The bounded SDK build reached its configured heap limit before a compiler result.

The merge has no unresolved index entries. A staged, uncommitted merge cannot be delivered from the externally published state without rewriting the branch. The remaining verification is a completed API type check, API plans and agent-sessions run, SDK build, and main comparison on a host with sufficient memory and temporary disk space.

## 876 Projects

The assignment registered on INV-235 Run 1, while the local Brief identifies PROJ-188. The delegated context denied direct Project and Run access. The first session updates succeeded. The harness MCP transport then closed. The configured MCP executable accepted final partial report `agexrpt_01a228af8da770afb3f93704206559e2` and ended the session as `handed_off`. The docs check requested a project ID. Subsequent connections closed before the docs check and execution-report formatting correction could run.
