---
size: medium
dependsOn:
  - 16c-reference-sets
scopePaths:
  - mcp/src/scripts/export-tool-registry.ts
  - mcp/src/docs-collector-tools.ts
  - mcp/src/docs-collectors.ts
  - mcp/package.json
  - apps/api/src/modules/docs/docs.collectors.ts
  - apps/api/src/modules/docs/docs.collectors.repository.ts
  - apps/api/src/modules/docs/docs.catalog.ts
  - sdk/src/doc-generator-contracts.ts
---

# Phase 19: MCP tools reference

Size: M. Worker: Gemini Flash High. Wave 2. Depends on: 16c accepted. Not split.

## Goal

The MCP server product has an "MCP tools" doc set generated from the server's own tool registry: every tool with its description and input schema, grouped in the menu, each opening in the two-column reference layout. Proven by the tests below and by one real collection on PROJ.

## Confirm first (orchestrator, before launch)

- How tools are registered: `server.registerTool(...)` calls across `mcp/src/*-tools.ts` and `mcp/src/tool-definitions.ts`, and the function that registers all of them on a server (find the caller in `mcp/src/server.ts`). Whether it can run with a recording stand-in for `server` and a fake API client, without network or credentials. Write the function name and its arguments here.
- Whether `mcp/src/tool-policy.ts` or `tool-profile.ts` gives each tool a group or category. If so, the menu groups by it; if not, by the first `_`-segment of the tool name.
- What exists already: `mcpRegistrySnapshotSchema` (`sdk/src/doc-generator-contracts.ts`: `tools[]` with `name`, `description`, `inputSchema`, `outputSchema`), the `mcp-tool-registry` renderer in `docs-reference.tsx`, and the merge refresh of sections owned by `generated-tool-registry` in `docs.merge.ts` (it needs `input.mcpSnapshot`). What is missing: producing the snapshot, and a collector that creates the page the first time.
- How `zod` schemas are converted to JSON Schema elsewhere in `mcp/src` (search `toJSONSchema` or `zod-to-json-schema`); reuse it. No new dependency.

## Context

- `plans/progressive-documentation-standard/decisions/D28-reference-sets-read-like-stripes-api-reference.md`: "The MCP tools reference comes from the `mcp-tool-registry` generator."
- `docs_collect_reference` (`mcp/src/docs-collector-tools.ts`) accepts collectors `openapi`, `876-error-registry`, `statistics`; the server branch is in `apps/api/src/modules/docs/docs.collectors.ts`.
- 16a's set menu has the grouping `tool-group` for `mcp-tools`, returning `General` until this phase.

## Steps

1. **Export.** `mcp/src/scripts/export-tool-registry.ts` registers every tool against a recording stand-in and prints `{ "tools": [ { "name", "description", "inputSchema", "outputSchema" } ] }` sorted by name, JSON Schema for the schemas, to stdout or to a path given as the first argument. Package script `"tools:export"` in `mcp/package.json`.
2. **Collector.** Add `mcp-tools` to the `docs_collect_reference` collector enum; it reads the exported JSON at `path`, validates it with `mcpRegistrySnapshotSchema`, and sends it to the server like the `openapi` collector does. Server side, add the `mcp-tool-registry` branch beside `openapi` in `docs.collectors.ts`: the page is bound to the given `entityId` (the MCP server product) or to a `subsystem` entity keyed `mcp-tools` created like `http-api`; section owner `generated-tool-registry`.
3. **Menu.** In `docs.catalog.ts`, implement `tool-group`: one item per tool, `anchor` = tool name, grouped as confirmed above, group titles title-cased.
4. **Merge refresh.** No change: the existing refresh uses `input.mcpSnapshot` when given. Record in the report who would pass it.
5. Collector text: the description line for `mcp-tools` is `mcp-tools: an MCP server's tools. Pass the JSON the server's tools:export script prints. Creates the MCP tools reference with each tool's description and input.` (install verbatim).

## Tests

- The export lists every tool name in `mcp/src/tool-policy.ts`'s table, and no tool twice.
- The collector rejects a file that fails `mcpRegistrySnapshotSchema` and names the first invalid path.
- A collected snapshot of three tools yields one page in the `mcp-tools` set and a menu with three anchored items in their groups.
- Collecting the same snapshot twice changes nothing (fingerprint).

## Verification

```bash
pnpm --filter @876/projects-mcp run tools:export "$(mktemp -d)/tools.json"
pnpm --filter @876/projects-mcp exec vitest run src/docs-collector-tools.test.ts src/docs-collectors.test.ts
pnpm --filter @876/projects-api exec vitest run src/modules/docs
cd mcp && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit
```

After review, the orchestrator runs `docs_collect_reference` with `collector: mcp-tools` on PROJ with the MCP server product's entity id and records the page key in the report.

## Report

`plans/progressive-documentation-standard/reports/19-mcp-tool-reference-report.md`.
