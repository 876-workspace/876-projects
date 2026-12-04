# Metric reads in the Projects MCP

## Summary

Partial. `projects_read` now has a `metric` resource: `list` returns the definitions and `get` calculates up to 12 keys in one batch. No new MCP tool was added. My test file passes 10 of 10.

Two things remain:

- A delegated worker token cannot read metrics yet. The API refuses it, and the fix is outside this Brief's files.
- Agent-facing wording is left as `TODO(guidance)`, because the Brief gives none.

## Work performed

I continued from an earlier worker's uncommitted changes and kept the wiring. I replaced the wording that worker had written with `TODO(guidance)` markers, made both input schemas refuse unknown fields, added a test for that, and checked how the API treats delegated tokens.

## Changes

- `metric.list` and `metric.get` are catalogued as reads that need `projects.read`.
- `metric.get` takes all refs in one call as `keys`.
- Results are compact text: one line per metric, with indented breakdown and series lines.
- `projects_describe` shows one worked call for each action.
- A misspelt filter field is now refused instead of silently dropped.

## Changed files

| File | Change |
| --- | --- |
| `mcp/src/metric-tools.ts` (new) | The two operations and their text formatting |
| `mcp/src/metric-tools.test.ts` (new) | Formatting, catalog, batch, 13-key refusal, unknown field, list and describe tests |
| `mcp/src/schemas.ts` | `metricListSchema` and `metricGetSchema`; the formatter also rewrapped a few existing lines |
| `mcp/src/gateway/read.ts` | Batch refs and unprojected compact text for the two operations |
| `mcp/src/gateway/summaries.ts` | Resource summary placeholder and `OPERATION_EXAMPLES` |
| `mcp/src/gateway/describe.ts` | Shows the examples |
| `mcp/src/operations/catalog.ts` | Two entries |
| `mcp/src/operations/registry.test.ts` | Lists the two new operations |
| `mcp/src/tool-policy.ts` | Two read policies |
| `mcp/src/tool-definitions.ts` | Registers the operations |
| `plans/projects-insights/reports/12-mcp-metric-reads.md` | This report |

## How it works now

Start at `mcp/src/metric-tools.ts`.

1. `handleRead` in `gateway/read.ts` resolves resource `metric`. For `get`, it puts every ref into `keys` and merges the filter into the same input.
2. `metricGetSchema` allows 1 to 12 keys and refuses unknown fields.
3. The handler calls `client.metrics.query` once, applying `window`, `compare`, `granularity` and `breakdown` to every key. `list` calls `client.metrics.definitions`.
4. `formatMetricResults` prints percentages from basis points, durations as their two largest units, the change against the comparison (or the earlier value when it was zero), and `unavailable: <message>`.
5. The API enforces access with the caller's credentials. The MCP policy only requires `projects.read`.

## Contracts added or changed

`projects_read` resource `metric`: `list`, and `get` with `refs` (metric keys) and `filter` `{ scope, window?, compare?, granularity?, breakdown? }`. Operation ids are `metric.list` and `metric.get`.

## Verification

| Check | Result |
| --- | --- |
| `vitest run -c vitest.wt-tmp.config.ts src/metric-tools.test.ts --maxWorkers=1` in `mcp/` | Observed: 10 of 10 passed |
| Same file with the committed `vitest.config.ts` | Observed: the suite did not load, because linked `node_modules` resolve `@876/projects` to the main checkout, which has no `./metrics` export |
| `mcp/src/operations/registry.test.ts` and other MCP test files | Not run: the assignment allows only my own test file on hz-main |
| `pnpm --filter @876/projects-mcp typecheck` | Not run: the orchestrator runs it on hostbox |
| `pnpm agent-tools:build` | Not run: the orchestrator runs it on hostbox |
| Lint | Not run |
| Prettier on the changed MCP source files | Observed: completed |
| `docs.check` workflow for project `PROJ` | Refused: project outside this worker's authorized scope |
| A live call against the API | Not run |

The temporary config pointed `@876/projects` and `@876/agent-runtime` at this worktree's `sdk/` and `cli/`. I removed it afterwards.

## Deviations

- `gateway/describe.ts`, `tool-policy.ts` and `tool-definitions.ts` changed as well as the files the Brief lists, because describe examples and operation registration need them. All are under `mcp/src/`.
- Wording not given by the Brief is a `TODO(guidance)` marker. Suggested text for review:

| Place | Suggested text |
| --- | --- |
| `summaries.ts`, resource `metric` | A registered statistic calculated for a scope |
| `metric.list` description | List the registered metrics with their units, scopes and breakdowns. |
| `metric.get` description | Calculate up to 12 registered metrics for one scope. Keys are the refs; the other fields are the filter. |
| `metric.get` `keys` | Metric keys, at most 12. In projects_read pass them as refs. |
| `metric.get` `scope` | What to calculate for: { type: "organization" } or { type, id }. |
| `metric.get` `window` | Period for flow and cohort metrics; applies to every key. |

## Known limitations

- Requirement 3 is not met for delegated workers. By reading `authorizeGrantedWorkerRequest` in `apps/api/src/modules/delivery/delivery.worker-authorization.ts`, neither `/metrics` route has a rule, so a `pjdt_` token is refused. This was not exercised live. The Brief does not allow editing that module.
- The fix there needs to allow `GET /metrics/definitions` and `POST /metrics/query` with `projects.read`, limited to the granted project. The launcher ceiling in the same function treats every `POST` as a write, so the query route should count as a read.
- `filter` does not pass a timezone, per-metric filters or a breakdown row limit.
