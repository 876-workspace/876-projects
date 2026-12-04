# Projects metric registry and batch query

## Summary

Projects now has the metric contracts in the SDK, 16 registered metrics and a batch query endpoint. The code is complete against the Brief and uncommitted. The full API typecheck could not run on this host (killed for memory); the statistics files and `routes.ts` were type-checked one by one instead. No query has run against a real database.

An earlier attempt on this Brief was cancelled and left most of the code in the working tree. This attempt reviewed it, fixed the gaps below and ran the checks.

Fixed in this attempt:

- A team scope on `projects-active` and `projects-at-risk` counted every Project the Team was linked to. It now counts only Projects whose lead Team it is.
- A comparison over a running window reported `"0"` as the previous value of buckets that had no compared span. Those are now `null`.
- A custom window whose comparison reached before 1970 would have produced a response the SDK rejects. It is now `metrics/invalid-request`.
- A type error in `statistics.service.ts` (9 diagnostics from one narrowing mistake).
- Two failing tests: the client namespace list, and a flow test whose window was not aligned to midnight.
- Added controller tests (user scope refusal, restricted access, invalid body) and a changeset.

## Changes

- `@876/projects/metrics` exports the definition, result, period, query and registry contracts and `projectsMetricRegistry`. `src/lib/metrics/` and `src/lib/reports/periods.ts` are deleted and their importers updated. Fiscal periods are left out.
- `GET /v1/organizations/:organizationId/metrics/definitions` and `POST /v1/organizations/:organizationId/metrics/query` are served by `apps/api/src/modules/statistics/`.
- The SDK client has `metrics.definitions` and `metrics.query`; the web client has a `metrics` getter.

### Example

Request body for `POST /v1/organizations/org_123/metrics/query`:

```json
{"scope":{"type":"project","id":"prj_123"},"metrics":[{"key":"issues-open","breakdown":"status-category"}]}
```

Response, produced by the real service with a mocked repository and checked with `metricQueryResponseSchema`:

```json
{
  "data": {
    "object": "list",
    "data": [
      {
        "object": "metric-result",
        "status": "ok",
        "key": "issues-open",
        "unit": "count",
        "temporal": "snapshot",
        "window": { "kind": "as-of", "asOf": 1796392178, "timezone": "UTC" },
        "comparisonWindow": null,
        "granularity": null,
        "groups": [
          {
            "currency": null,
            "value": "12",
            "previous": null,
            "series": null,
            "breakdown": [
              { "key": "unstarted", "label": "Unstarted", "value": "6" },
              { "key": "started", "label": "Started", "value": "4" },
              { "key": "backlog", "label": "Backlog", "value": "2" }
            ]
          }
        ],
        "computedAt": 1796392178,
        "dataAsOf": 1796392178
      }
    ]
  },
  "error": null
}
```

### Interpreted calculations

| Metric | Interpretation |
| --- | --- |
| `issues-blocked` | The blocker is the source of a `blocks` relation and the blocked Issue is the target, confirmed in `issue-links.service.ts`. Issue dependencies (predecessor links), which the Issue list filter also treats as blocking, are not counted. |
| All Issue metrics | Only deleted Issues are excluded; archived Issues are counted. |
| `issues-completed` | The Issue is in a completed category now and `completedAt` is in the window. |
| `projects-active`, `projects-at-risk` | The Team that owns a Project is its `lead` `ProjectTeam`. |
| `goals-open` | A restricted caller's organization count covers readable Projects only. |
| `executions-running`, `executions-failed` | A user scope is the Run's `createdByUserId`. A restricted caller sees Executions of readable Projects only. |
| `project-completion` | `countRatio` rounded to the nearest basis point. |

## Changed files

- Added: `sdk/src/metrics/` (contracts, `registry/`, tests), `sdk/src/resources/metrics.ts`, `sdk/src/resources/metrics.test.ts`, `apps/api/src/modules/statistics/` (routes, controller, service, repository, schemas, types, four runner files, `metric-runners.ts`, `index.ts`, four test files), `.changeset/projects-metric-registry.md`.
- Changed: `apps/api/src/http/routes.ts`, `sdk/package.json`, `sdk/public-exports.json`, `sdk/src/client.ts`, `sdk/src/client.test.ts`, `sdk/src/operator.ts`, `src/lib/clients/projects.ts`, `src/components/ui/dashboard/charts/model.ts`, `src/design-system/data/dashboard-charts/{dashboard-charts.test.tsx,grouped-bars.tsx,headline.tsx,metric-results.fixture.ts,segmented-bar.tsx}`, `src/features/reports/{dashboard-metrics.ts,components/tabbed-ranked-list-tile.tsx,components/tabbed-trend-tile.tsx}`.
- Deleted (already staged in the index by the earlier attempt): `src/lib/metrics/definition.ts`, `src/lib/metrics/result.ts`, `src/lib/reports/periods.ts`.

## Verification

`node_modules` link to the main checkout, whose SDK has no `./metrics` export. "Worktree SDK" below means a temporary config that points `@876/projects` imports at this worktree's `sdk/src`; those configs are removed. Database URLs were set to the invalid address from the Brief.

| Check | Result |
| --- | --- |
| `pnpm --filter @876/projects typecheck` (4 GB heap) | Failed, exit 2: 3 errors, in `src/agent-lineage.test.ts` (2) and `src/daemon-commands.test.ts` (1), which this branch doesn't change. Not rerun on `main`. Ran out of memory at the default 2 GB heap. |
| `pnpm --filter @876/projects-api typecheck` | Could not run here: killed, exit 137 (memory). |
| API `tsc --noEmit`, worktree SDK, whole project | Could not run here: killed, exit 137. Narrowed to the statistics module with all its imports checked: out of memory, exit 134. |
| TypeScript compiler API over the 16 statistics files and `routes.ts`, real project types, worktree SDK | Passed, 0 diagnostics in 17 files. Other API files were not checked. |
| `npx tsc --noEmit -p tsconfig.json` (web, 4 GB heap) | Failed, exit 2: 62 errors from `@876/projects` resolving to the main checkout's SDK. |
| Web `tsc`, worktree SDK | Passed, exit 0 (includes the My Work worker's uncommitted changes at that time). |
| `vitest run src/metrics src/resources/metrics.test.ts src/client.test.ts --maxWorkers=1` (in `sdk/`) | Passed, 188 tests in 8 files. |
| `vitest run src/modules/statistics src/modules/home-dashboard` plus the `runs-routes`, `delivery-library-mount`, `customers-mount` and `review-11-route-access` tests, worktree SDK | Passed, 129 tests in 10 files. |
| `npx vitest run src/design-system/data/dashboard-charts --maxWorkers=1` | Failed: `"./metrics" is not exported` from the linked main-checkout package. |
| Same tests plus `src/features/reports` and `src/components/ui/dashboard`, worktree SDK | Passed, 148 tests in 29 files. |
| ESLint on the changed TypeScript files | Passed. |
| Prettier check on the changed files | Passed. |
| SDK build, Next.js build, database-backed tests | Not run. |

## Deviations

- Open Issues are found by joining each Issue to its own workflow state and reading the category, in SQL. `listWorkflowStates(organizationId)` returns only the tenant's default states, so using it would miss Team-owned states. There is therefore no separate once-per-request state lookup.
- The query body also accepts an optional IANA `timezone`, which the Brief's flow series rule needs and its body shape did not list.
- The operator client's internal summary resource is renamed from `metrics` to `integrationMetrics`, because the client now has `metrics`. No caller of the old name was found in `src`, `mcp/src` or `cli/src`. Code outside this repository that uses it needs the new name.
- The routes use `requireInternalKey`, as the Brief's module pattern says. No session principal reaches them today, so the session user-scope and permission-list checks take effect only if a session guard is added.
- Snapshots accept an `asOf` within 300 seconds of now only. Windows are limited to 5 years and series to 366 buckets.

## Known limitations

- The raw SQL is tested as text and values against mocks, never executed on PostgreSQL.
- In a series over a running window, buckets that haven't happened yet have the value `"0"`.
- A goal, team or user ID that doesn't exist counts as zero. An unreadable goal or team scope returns only what the caller may read, which can be zero.
- Whether delegated worker tokens may call these routes was not checked; metric reads in the MCP need that.

## Follow-up actions

- Before committing, remove `apps/api/src/db/generated`. It is an untracked symlink into the main checkout, created during this Brief's work so tests and typechecks can resolve the Prisma client, and `.gitignore` doesn't match it. It was left because the My Work worker was still running. Its `*.mywork.tmp.*` configs at the root and in `apps/api` are also untracked.
- Run the full API and SDK typechecks on a host with enough memory.
- Documentation requirements from `docs.check` remain open for the new endpoints, SDK methods, metrics and feature pages. Brief 17 writes from merged code; its page list covers metrics and the two endpoints but not separate SDK method pages.
