---
size: large
---

# Phase 3b: Register operations under their ids; convert the MCP tests

Decisions: D02, D07. Needs Phase 3a reviewed (not necessarily committed; the orchestrator commits 3a and 3b together once the suite is green).

## Goal

No MCP source names a legacy tool. Each `registerTool('<legacy>', …)` registers under its operation id. Every keyed table (policy, features, notices, live guidance, card triggers) is keyed by operation id. Every test calls operations through `callOperation` or the gateway tools, and the whole MCP suite and typecheck are green.

## Owns

- `mcp/src/**/*.ts` except: `mcp/src/gateway/**`, `mcp/src/operations/registry.ts` and `registrar.ts`, `mcp/src/tool-surface-budget.test.ts`, `mcp/src/__fixtures__/tool-surface.json` and `legacy-operation-map.json`.
- `scripts/agent-tools/rename-operations.mjs` (new)
- `plans/mcp-tool-surface/reports/03b-operation-ids-rename-report.md`

You may use agy `/swarm` workers. Split `mcp/src` by file between them with no overlaps; `tool-definitions.ts` and `planning-tools.ts` each go to one worker alone.

## Forbidden

`cli/**`, `sdk/**`, `apps/**`, `docs/**`, and the excluded files above.

## Steps

1. **Codemod** `scripts/agent-tools/rename-operations.mjs`. It reads `mcp/src/__fixtures__/legacy-operation-map.json` and, in the files given on the command line, replaces each legacy name **only** in these syntactic positions:
   - the first string argument of `registerTool(`;
   - keys of `MCP_TOOL_POLICY` and of any `Record<string, …>`/`Set`/array literal in `feature-policy.ts`, `notice-appender.ts`, `live-guidance.ts`, `card-delivery.ts` and `tool-authorization.ts` that is keyed by tool name;
   - `name:` in `callTool({ name: '…' })` and the first argument of `callTool('…'` in tests.

   Operator (`cli:`) entries get their operation id from `OPERATION_CATALOG` (`id`).
   - Print every file changed and every legacy name it found in a position it didn't rewrite (strings in prose, descriptions, error text). Rewrite those by hand under step 3.
   - Run it per file, never on a directory.
2. **Catalog.** Re-key `OPERATION_CATALOG` by operation id (`{ [id]: { route, effect, cli?, legacy } }`), keeping `legacy` only for the coverage test. Update `registrar.ts`'s lookup in the one line that reads the catalog. That line is the only change allowed in the excluded `registrar.ts`; state it in the report.
3. **Description and error text inside tool modules** that names other tools (e.g. "call session_end"): apply `guidance/agent-text.md` §7. These descriptions are now shown only by `projects_describe` (as operation summaries) and in error text. Where §7 doesn't fit, write `TODO(guidance)`.
4. **Tests.** Convert every MCP-client `callTool` of a legacy name to `callOperation(registry, '<id>', args)` from `test-support/operations.ts`, or to the gateway tool where the test is about agent-visible behaviour. Delete tests whose only subject was a profile's tool list.
5. **Dead output schemas.** If `tool-output.ts` was deleted or no longer reads `outputSchema` (see 3a's report), remove `outputSchema` from definitions in the files you own. Keep a Zod type only where code still uses it for typing.
6. **Check.** `rg -n -w -f <(node -e "console.log(Object.keys(require('./mcp/src/__fixtures__/legacy-operation-map.json')).join('\n'))") mcp/src` returns hits only in `__fixtures__/legacy-operation-map.json`, `operations/catalog.ts` (`legacy` fields) and `scripts/`. Words that are also ordinary identifiers (e.g. `delegate`) may hit in code; list each such hit in the report with why it's not a tool name.

## Verification

`pnpm --dir mcp test` (full), `pnpm --dir mcp typecheck`, `pnpm --dir mcp lint` (on changed files only: `pnpm --dir mcp exec eslint <files>`), and the step 6 check. All observed.

## Done when

All three are green and the step 6 check is clean or fully explained.
