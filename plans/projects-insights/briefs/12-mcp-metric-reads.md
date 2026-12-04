# Expose metrics to agents through projects_read

Issue: PROJ-315 · Plan: Projects statistics and insights, Phase 12 · Worker: Gemini Neon high (agy1-3-neon)

## Objective

Orchestrators and workers read registered metrics through the MCP's existing `projects_read` tool, so they stop inferring numbers from pages.

## Where you work

Beside any web-only phase. You edit `mcp/src/**` only.

Earlier phases are merged into this branch:
- metrics are in `@876/projects/metrics` (`sdk/src/metrics/`), with the registry in `sdk/src/metrics/registry/`, the server module in `apps/api/src/modules/statistics/` and the SDK resource `projects.metrics`;
- insight components are in `src/design-system/insights/`;
- My Work has `assigned`, `created` and `agentWork` sections.

Read the earlier phase reports in `plans/projects-insights/reports/` only for exact names; the code is the source of truth.

## Facts you need (verified 2026-12-04 unless marked)

- **Decision D14:** no new MCP tool. Add resource `metric` to `projects_read`:
  - action `list` returns the definitions;
  - action `get` runs a batch: `refs` = metric keys (max 12), `filter` = `{ scope: { type, id? }, window?, compare?, granularity?, breakdown? }`.
- **Operation catalog:** `mcp/src/operations/catalog.ts` (entries like `'work_item_type.list': { route: 'read', effect: 'read', legacy: 'work_item_types_list' }` at line 1444). Resource summaries: `mcp/src/gateway/summaries.ts` (line ~96). Read routing: `mcp/src/gateway/read.ts`. Schemas: `mcp/src/schemas.ts`. Tool definitions: `mcp/src/tool-definitions.ts`. Follow how an existing read resource with `list` and `get` (for example `release`) is wired end to end, including `projects_describe`.
- The SDK client inside the MCP exposes `metrics.definitions` and `metrics.query`.
- MCP output is compact text. Follow the existing formatter for list results.

## Requirements

1. Wire `metric.list` and `metric.get` through the catalog, schemas, read routing and summaries.
2. Format `get` results as one line per metric: key, value with unit (percent from basis points, duration humanised), change versus comparison when present, and "unavailable: <message>" for unavailable results. A `breakdown` adds indented lines.
3. Access is the same as the HTTP endpoint (the MCP calls it with the session's credentials). A delegated worker's token reads metrics only within its project scope.
4. `projects_describe resource=metric` documents both actions with one example each.
5. Tests: catalog entry; schema validation (13 keys refused); formatting of ok, comparison, breakdown and unavailable results; describe output.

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

New tools, writes, web changes.

## Verification

Report the real output of each:

- `pnpm --filter @876/projects-mcp typecheck` (check the package name in `mcp/package.json`)
- the MCP test files you changed, by path
- `pnpm agent-tools:build` must still succeed (through `eight76 heavy`)

## Deliverables

Write `plans/projects-insights/reports/12-mcp-metric-reads.md` (Summary, Changes, Changed files, Verification table, Deviations, Known limitations).
