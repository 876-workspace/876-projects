# Fix the AI reports type errors

Issue: PROJ-365 · Plan: Native AI catalog, Phase 12 (corrective fix) · Worker: Codex `gpt-6.1-terra` high

## Objective

The typecheck of `apps/api` shows errors in files Brief 12 changed. Fix them. Nothing else changes.

## Where you work

`/root/wt/native-ai-catalog`, branch `feat/native-ai-catalog`. Edit only `apps/api/src/modules/reports/reports.ai-repository.ts`, `apps/api/src/modules/reports/__tests__/report-executors.test.ts` and, if the third error is yours, `apps/api/src/modules/ai-catalog/ai-catalog.repository.ts`. Add a section "Typecheck fixes" to `plans/native-ai-catalog-delivery/reports/12-ai-reports.md` (create the file if it is missing).

## The errors

1. `reports.ai-repository.ts(456,50): Cannot find name 'treeFilter'`. `buildAiExecutionListQuery` interpolates `${treeFilter}` but never defines it; the sibling query at line 276 does `const treeFilter = executionTreeFilterSql(query)`. Define it the same way before the `return Prisma.sql`. This is a real runtime ReferenceError. Add a test in `reports-ai-repository.test.ts` that builds this query with a family filter and asserts the SQL contains the tree filter.
2. `report-executors.test.ts(591,7): The left-hand side of an arithmetic operation must be of type 'any', 'number'...` on `completion.value / 100`. Narrow `completion.value` to a number in the test (for example `Number(completion.value)`), keeping the assertion's meaning.
3. `ai-catalog.repository.ts(749,5)`: `existing` (an `aiHarnessModel` row) is not assignable to the `mergeCatalogEntity` `existing` parameter. Check first whether it fails on `main` too (`git stash` is forbidden; compare with `git show main:apps/api/src/modules/ai-catalog/ai-catalog.repository.ts` and the same line). If it fails on main as well, report it as a baseline error and change nothing. If this branch introduced it, fix the type at the call site.

Ignore every other error in the typecheck: they come from a stale generated Prisma client in this worktree and exist on main.

## Checks

From `apps/api`: `PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN=false pnpm exec vitest run src/modules/reports --maxWorkers=1`, then `NODE_OPTIONS=--max-old-space-size=5120 node node_modules/typescript/bin/tsc --noEmit -p . > /tmp/tsc-api-fix.log; grep -cE '(reports.ai-repository|report-executors|ai-catalog.repository)' /tmp/tsc-api-fix.log`. The count must be 0 or name only the baseline error from item 3.
