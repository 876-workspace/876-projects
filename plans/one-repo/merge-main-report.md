# PROJ-188 merge from main

The merge of `origin/main` (`f29867d83cd4cdeaacf4c1606c5852ad4f0f323f`) into `feat/proj-188-one-open-source-repo` (`d4830b5c019d0b7d74c2c81fc85fa50969ae5120`) is staged in the requested worktree.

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
| `eight76 heavy --class test --key proj-188-merge-preflight -- env TMPDIR="$VERIFY_TMP" node --test apps/api/src/scripts/__tests__/migration-preflight.test.mjs` | 0 | 4 tests passed. |
| `eight76 heavy --class check --key proj-188-merge-migrations -- env TMPDIR="$VERIFY_TMP" node apps/api/src/scripts/check-migrations.mjs` | 0 | Migration diagnostic-output check passed. |
| `eight76 heavy --class test --key proj-188-merge-sdk-exports -- env TMPDIR="$VERIFY_TMP" pnpm --filter @876/projects exec vitest run --maxWorkers=1 src/publication.test.ts` | 0 | 4 tests passed. |
