# Complete the AI execution list query

Issue: PROJ-365 · Plan: Native AI catalog, Phase 12 (corrective fix 2) · Worker: Codex `gpt-6.1-terra` high

## Objective

`buildAiExecutionListQuery` in `apps/api/src/modules/reports/reports.ai-repository.ts` (around line 440) applies the tree filter and the effort filter but lacks what they need, so the SQL fails when a family or effort filter is set. Make every query builder in the file self-contained. Nothing else changes.

## Where you work

`/root/wt/native-ai-catalog`, branch `feat/native-ai-catalog`. Edit only `reports.ai-repository.ts` and `apps/api/src/modules/reports/__tests__/reports-ai-repository.test.ts`. Other workers edit `src/app`, `src/features` and `cli`; leave them alone.

## Current code

`buildAiUsageQuery` (line ~267) is the working pattern: it computes `treeFilter = executionTreeFilterSql(query)`; builds `ctes` with `familyDescendantsCte(query.family)` when `query.family` is set and not `'unknown'`; wraps them in `WITH RECURSIVE`; and joins `LEFT JOIN projects_execution_launch_provenance lp ON lp.execution_id = e.id AND lp.tenant_id = ${tenantId}` because `EFFECTIVE_OR_REQUESTED_EFFORT` and the effort filter use `lp.requested_effort`. `buildAiExecutionListQuery` (line ~440) has the `treeFilter` line now, but no CTE, no `WITH RECURSIVE` and no `lp` join.

## Requirements

1. In `buildAiExecutionListQuery`, add the family descendants CTE under the same condition as `buildAiUsageQuery`, the `WITH RECURSIVE` clause, and the `lp` left join. Select the effort the same way the usage query does if the row type has an effort field; otherwise leave the select list alone.
2. Audit every other `Prisma.sql` builder in the file that interpolates `treeFilter`, `EFFECTIVE_OR_REQUESTED_EFFORT` or the family filter, and give each the CTE and joins it needs. List what you checked in the report.
3. Tests in `reports-ai-repository.test.ts`: for the execution list and for each builder you changed, build the query once with `family` set, once with `effort` set and once with both; assert the SQL text contains `WITH RECURSIVE` only when a family is set, contains the `lp` join whenever the effort filter or `lp.` is referenced, and that no `${...}` placeholder is left unbound (`sql.sql` has no `undefined`).

## Checks

From `apps/api`: `PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN=false pnpm exec vitest run src/modules/reports/__tests__/reports-ai-repository.test.ts --maxWorkers=1` must pass. Don't run the whole reports folder or a typecheck (they are killed on this machine; the orchestrator runs the typecheck). Add a section "Execution list SQL" to `plans/native-ai-catalog-delivery/reports/12-ai-reports.md` with the builders you changed and the test counts.
