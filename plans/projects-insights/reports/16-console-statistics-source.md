# Projects statistics source for Console

Brief: 16-console-statistics-source · Issue: PROJ-312 · Worker: Claude (sub-agent)

## Summary

Console now lists Projects next to Invoice. Projects serves five platform-scope counts through a new internal-key endpoint. The 876 hosted package translates Projects' definitions and results to `@876/core/metrics` shapes, publishes a `projectsStatistics` manifest, and Console registers the manifest and a `projects` source. Platform scope can only ever return plain counts. Typecheck was not run, as instructed; the orchestrator runs it.

Branches:
- Projects: `feat/projects-insights`, in `/root/wt/projects-insights`. Nothing committed.
- 876: `feat/projects-statistics-source`, in `/root/wt/876-projects-statistics`, created from `origin/main` at 6a8767cf0. Nothing committed.

## Changes

### Projects
- `platform` scope is back in `statisticScopeSchema`. `defineMetric` refuses a platform metric that is not a count or has a dimension naming an organization.
- Platform definitions: `issues-created` and `projects-active` gained the scope. New `organizations-active`, `users-active` and `executions-recorded` (category `platform`, platform scope only, 30-day default period, comparison on, no series, no dimensions).
- `platformMetricQuerySchema`: scope `{ type: 'platform' }`, requests with only `key`, `window`, `compare`. A breakdown, filter, granularity or limit is refused. The organization query schema still refuses `platform`.
- `GET /v1/platform/metrics/definitions` and `POST /v1/platform/metrics/query`, both behind `requireInternalKey` (platform manage scope; a worker token never matches because there is no organization). The service reuses the existing window resolution and returns the same result shapes. Counts are plain SQL over all tenants: Issues created (not deleted or archived), active Projects (planned or active, not archived), Executions created, organizations with an Issue event or an Execution in the period, distinct people (`actor_type = 'user'`) with an Issue event. No content is read.
- The organization endpoint no longer lists platform-only definitions.
- SDK: `metrics.platformDefinitions()` and `metrics.platformQuery()`.
- `scripts/export-metric-definitions.ts` prints the registry as JSON for the mirror.

### 876
- `packages/projects-hosted/src/statistics/`:
  - `projects-metrics.generated.json`, generated from the Projects registry.
  - `registry.ts`: `projectsMetricRegistry`, translated to Core (scopes cut to organization and platform; Project-only metrics `project-scope`, `project-completion`, and goal/project-only `scope-added`, `scope-removed` are not mirrored as Core has no such scope).
  - `query.ts`: `queryProjectsMetrics(requests, transport, organizationId?)`. Organization scope passes through; no organization id goes to the platform endpoint. It validates each request against the mirror, never sends a platform request with breakdown, filter, granularity or limit, and turns any platform answer that is not a plain count into unavailable. Failed or missing answers are unavailable, never zero.
  - `manifest.ts`: `projectsStatistics` for all 16 hosted modules; issues, projects, milestones (Goals) and delivery list metrics; reports and the rest say "No statistics defined yet."
  - package export `@876/projects-hosted/statistics`.
- Console: manifest registered in `products.ts`, `projects` source in `sources.ts` (permission `console:apps`), `queryProjectsStatistics` in `query.ts`, transport in `lib/clients/projects/statistics.ts`, and `moduleLabel` reads Projects module labels from the hosted catalog (so `milestones` shows as Goals).

Mirror choice: a generated, checked-in file, not a build-time fetch. The hosted package must build without Projects running or a credential, and the pinned SDK tarball has no metrics export to read.

## Changed files

Projects (`/root/wt/projects-insights`), this phase only:
- `sdk/src/metrics/definition.ts`, `definition.test.ts`, `query.ts`, `query.test.ts`, `projects-registry.test.ts`
- `sdk/src/metrics/registry/index.ts`, `registry/issues.ts`, `registry/projects.ts`, new `registry/platform.ts`
- `sdk/src/resources/metrics.ts`, `metrics.test.ts`
- `apps/api/src/http/routes.ts`
- `apps/api/src/modules/statistics/index.ts`, `statistics.service.ts` (exports three helpers, hides platform-only definitions), `statistics.service.test.ts`, `metric-runners.test.ts`
- new in `apps/api/src/modules/statistics/`: `platform-statistics.{repository,service,controller,routes}.ts`, `platform-statistics.service.test.ts`, `platform-statistics.routes.test.ts`
- `scripts/export-metric-definitions.ts`
- this report

876 (`/root/wt/876-projects-statistics`):
- `packages/projects-hosted/package.json`
- new `packages/projects-hosted/src/statistics/`: `index.ts`, `registry.ts`, `query.ts`, `manifest.ts`, `projects-metrics.generated.json`, and `registry.test.ts`, `query.test.ts`, `manifest.test.ts`
- `apps/console/src/lib/statistics/products.ts`, `sources.ts`, `query.ts`, `product-page.ts`, `sources.test.ts`, `product-page.test.ts`
- new `apps/console/src/lib/clients/projects/statistics.ts` and `statistics.test.ts`

## Verification

| Check | Result |
| --- | --- |
| Projects `pnpm --filter @876/projects typecheck` | Not run (instructed) |
| Projects `pnpm --filter @876/projects-api typecheck` | Not run (instructed) |
| `sdk` vitest `src/metrics` and `src/resources/metrics.test.ts` | 7 files, 196 tests passed |
| `apps/api` vitest `src/modules/statistics` and `src/http/internal-auth.test.ts` (scratch config aliasing `@876/projects/metrics` to worktree source, see below) | 8 files, 119 tests passed |
| 876 `@876/projects-hosted` typecheck, `console` typecheck | Not run (instructed) |
| 876 `packages/projects-hosted` full vitest | 1421 tests passed |
| 876 `apps/console` vitest `src/lib/statistics` | 5 files, 31 tests passed |
| 876 `apps/console` vitest `clients/projects/statistics.test.ts` | 4 passed |

`apps/api` resolves `@876/projects` through `node_modules` to `/root/projects/876-projects`, which lacks `./metrics`, so its stock config cannot run these tests from this worktree. I ran them with `/tmp/claude-0/s/286014294904/scratchpad/vitest.api.config.ts` (same settings plus aliases). The 876 worktree has `node_modules` copied as symlink trees from `/root/projects/876`, with workspace links rewritten to the worktree; it is untracked.

## Deviations

- The pinned SDK tarball (`vendor/projects-sdk`) has no `metrics.platformQuery`, and its operator `metrics` is the old integration metrics. The Console transport finds the methods at run time and returns unavailable when they are missing, so Console works only after the SDK pin is bumped to a Projects release containing this phase. Until then Projects tiles show unavailable.
- The brief's modules (issues, projects, goals, delivery, reports) are a subset of the 16 hosted modules; the manifest covers all 16, as the product check requires. Goals is keyed `milestones`.
- Source permission is `console:apps` (the statistics route permission); no Projects-specific Console permission exists.
- Prettier also reformatted `sdk/src/metrics` files that earlier phases left uncommitted.

## Known limitations

- The mirror JSON can drift from Projects' registry; regenerate it with `scripts/export-metric-definitions.ts` after any registry change. There is no automated drift test until the pin carries `@876/projects/metrics`.
- Organization-scope calls from Console use the plain service credential without the operator actor header; whether `attestVerifiedPerson` accepts that has not been exercised against a live Projects.
- `organizations-active` counts organizations with Issue events or Executions only; an organization that uses only other modules is not counted.
- The platform SQL is covered by service tests with the repository mocked; it was not run against a database.
