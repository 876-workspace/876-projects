# Phase 9c: `code_attribution_get` and descriptive Run titles

Size: S. Worker: Gemini (agy2). Parent: `briefs/09-attribution-and-run-naming.md`, section "MCP and Runs". Depends on 09a (accepted).

## Goal

Agents can ask who changed a file or what a session changed, and Runs can no longer be titled "Run 1". Proven by the MCP and API tests below.

## Context

- SDK `projects.delivery.attribution.get(org, query)` (09a) returns `{ items: [...] }` for a path, or the execution form.
- MCP registration pattern: `mcp/src/tool-definitions.ts` (for example the `decisions_get` registration), with handlers in `mcp/src/handlers.ts` and policy in `mcp/src/tool-policy.ts`.
- `runs_create`: description in `mcp/src/tool-definitions.ts` (~1088); `title` parameter in `mcp/src/schemas.ts` (~2218, `.describe('Run title.')`).
- API `createRun(organizationId, issueRef, body)` (`apps/api/src/modules/delivery/delivery.service.ts` ~450). The body schema is `createRunBodySchema` (find it in `delivery.schemas.ts`).
- Texts:
  - `guidance/tools.md` §Phase 09 (`code_attribution_get` description and parameters; `runs_create` description and `title`);
  - `guidance/runtime-text.md` §11 (lines);
  - `guidance/errors.md` (`projects/run-title-required`).

## Scope

You may change only: `mcp/src/tool-definitions.ts`, `mcp/src/schemas.ts` (`runsCreateSchema` title plus the new schema), `mcp/src/handlers.ts` (new handler), `mcp/src/format.ts` (two formatters), `mcp/src/tool-policy.ts` (one entry), `apps/api/src/modules/delivery/delivery.schemas.ts` (the run title refine), `apps/api/src/modules/delivery/delivery.service.ts` (no change expected; only if the refine cannot live in the schema), `apps/api/src/http/errors.ts`, and tests.

## Steps

1. **Error** `projects/run-title-required` (422) with the exact message.
2. **Run title rule.** In the run create body schema, the title must be non-blank and must not match `/^run\s*#?\s*\d+$/i`. Implement it in the service (not a zod refine) so the error code is `projects/run-title-required`: at the top of `createRun`, `if (!body.title?.trim() || /^run\s*#?\s*\d+$/i.test(body.title.trim())) return { data: null, error: getError('projects/run-title-required') }`. Apply the same check in the run update path if titles can be updated (search for `updateRun` and apply it only when `title` is in the body).
3. **MCP `runs_create`:** replace the description and the `title` `.describe(...)` with the `tools.md` texts.
4. **`code_attribution_get`:**
   - Schema: `z.strictObject({ repository: z.string().trim().min(1).optional(), path: z.string().trim().min(1).max(1000).optional(), execution: z.string().trim().min(1).optional(), limit: z.number().int().min(1).max(200).optional() })`, refined so that either `execution`, or both `repository` and `path`, are given. Descriptions come from `tools.md`.
   - Handler: call `attribution.get` and format.
   - Formatters `formatAttributionByPath(path, items)` and `formatAttributionByExecution(result)` produce exactly the §11 lines. Short sha = the first 7 characters. Dates are UTC `YYYY-MM-DD HH:MM` from seconds.
   - Register it with read-only annotations. Policy: `read('issue.read')` for agent and orchestrator (follow how `code_pull_request_get` uses `withAgent(read(...))`).

## Tests to write

1. API: `Run 1`, `run #2` and a blank title are refused with `projects/run-title-required`; `Preferences and planning records` is accepted.
2. MCP formatters: an execution item with Brief, effort and commits; an item with unknown model and no Brief; a commit-only item; the empty case; the execution form with truncation. All are exact strings.
3. The descriptions equal the `tools.md` strings.

## Done when

- `pnpm --filter @876/projects-api exec vitest run <run service tests>` passes. Observed.
- `pnpm --filter @876/projects-mcp exec vitest run <touched tests>` passes. Observed.
- MCP typecheck clean. Observed.

## Not in this brief

UI display of Run titles (Phase 12).

## Report

`plans/preferences-and-planning-records/reports/09c-attribution-mcp-and-run-titles-report.md`.
