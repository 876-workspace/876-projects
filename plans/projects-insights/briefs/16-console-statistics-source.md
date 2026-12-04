# Add the Projects statistics source for Console

Issue: PROJ-312 · Plan: Projects statistics and insights, Phase 16 · Worker: Gemini Neon high (agy1-3-neon)

## Objective

876 Console shows Projects next to Invoice in its product statistics, through the hosted adapter, with counts only at platform scope.

## Where you work

Two repositories. In `/root/wt/projects-insights` add the platform query. In the 876 repository, create a worktree `/root/wt/876-projects-statistics` from `origin/main` on branch `feat/projects-statistics-source` and work there. Don't use `/root/projects/876` itself; other orchestrators use it.

Earlier phases are merged into this branch:
- metrics are in `@876/projects/metrics` (`sdk/src/metrics/`), with the registry in `sdk/src/metrics/registry/`, the server module in `apps/api/src/modules/statistics/` and the SDK resource `projects.metrics`;
- insight components are in `src/design-system/insights/`;
- My Work has `assigned`, `created` and `agentWork` sections.

Read the earlier phase reports in `plans/projects-insights/reports/` only for exact names; the code is the source of truth.

## Facts you need (verified 2026-12-04 unless marked)

- **Decision D12:** Projects owns its definitions and calculations. The hosted adapter translates. Platform scope carries counts only (organizations using Projects, active Projects, Issues created, executions recorded, active users). No Issue content, prompts, session text or code.
- **876 standard:** `/root/projects/876/.agents/rules/reporting.md`, section "Statistics structure". Console's product registry is `/root/projects/876/apps/console/src/lib/statistics/products.ts` (only Invoice today). Sources are in `sources.ts`, with Console's own source in `console-source.ts`. Contracts: `@876/core/metrics` (`definition.ts`, `query.ts`, `result.ts`, `registry.ts`) and `@876/core/statistics/product` (`defineProductStatistics`, see `packages/invoice/src/statistics.ts`).
- **Hosted package:** `/root/projects/876/packages/projects-hosted/src/` (providers, `modules.ts`, `cloud-modules.ts`). Projects' internal requests use `requireInternalKey` (`apps/api/src/http/internal-auth.ts`).

## Requirements

1. **Projects:** `POST /v1/platform/metrics/query`, internal key only, operator use, for platform-scope counts.
   - Add the `platform` scope back to the metric scopes for these definitions only: `organizations-active`, `projects-active`, `issues-created`, `executions-recorded`, `users-active`.
   - Platform definitions may not be money and may not break down by organization name.
   - Tests for the guard and the calculations.
2. **876 `packages/projects-hosted`:**
   - `src/statistics/` with a `projectsMetricRegistry` mirror built from the Projects definitions endpoint at build time or a generated file (choose one and say why), plus `queryProjectsMetrics` that calls Projects and maps results to `@876/core/metrics` shapes;
   - organization scope passes through, platform scope goes to the platform endpoint.
3. **876 `packages/projects-hosted` or a new `@876/projects-hosted/statistics` export:** a `projectsStatistics` product manifest (`defineProductStatistics`) listing Projects modules (issues, projects, goals, delivery, reports) with their metrics. A module with none says so.
4. **Console:** register the manifest in `products.ts` and the source in `sources.ts`, and check the Console product page shows Projects (tests in `product-page.test.ts`, `sources.test.ts`).
5. **Tests in both repositories:** mapping, scope routing, and that no non-count metric is exposed at platform scope.

## Constraints

- Work only in `/root/wt/projects-insights` (branch `feat/projects-insights`; `node_modules` are linked from `/root/projects/876-projects`). If a phase running beside you is named under "Where you work", don't touch its files.
- Before any command, set `PROJECTS_DATABASE_URL` and `PROJECTS_DIRECT_DATABASE_URL` to `postgresql://invalid:invalid@127.0.0.1:9/none`. No `prisma migrate`, `prisma db` or `*-db` test configs.
- Don't edit: `src/features/{fleet,agents,delivery}/**`, `src/app/api/delivery/**`, `apps/api/src/modules/{delivery,agent-sessions,execution-requests}/**`, `apps/api/prisma/**`, `src/design-system/theme/tokens.css`, `sdk/src/resources/{machines,delivery}.ts`, unless this Brief says otherwise. Another orchestrator's fleet work owns them.
- Pre-launch: no compatibility aliases, re-exports, old routes or version fields. Replace and delete.
- No raw colours (a test enforces it). Reuse `src/design-system/insights/` and the dashboard charts.
- Heavy commands only through `eight76 heavy` (for example `eight76 heavy --class check -- pnpm --filter @876/projects typecheck`). Run vitest by path with `--maxWorkers=1`, never the whole suite.
- Don't commit, push, switch branches, stash or reset. The orchestrator reviews and commits.
- If your quota is running out, stop, write the report with what is done and what remains, and leave the tree compiling.

## Out of scope

Console UI redesign; Projects UI.

## Verification

Report the real output of each:

- In Projects: `pnpm --filter @876/projects typecheck`, `pnpm --filter @876/projects-api typecheck`, and the statistics tests
- In 876: `pnpm --filter @876/projects-hosted typecheck`, `pnpm --filter console typecheck` with a 4 GB heap (check the package name), and the statistics tests by path

## Deliverables

Write `plans/projects-insights/reports/16-console-statistics-source.md` (Summary, Changes, Changed files, Verification table, Deviations, Known limitations). Name both branches and list changed files per repository.
