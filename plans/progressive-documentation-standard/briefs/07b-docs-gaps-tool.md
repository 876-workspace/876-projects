---
size: small
parent: 07-gaps-and-documentation-runs
dependsOn:
  - 07a-gap-computation
scopePaths:
  - apps/api/src/modules/docs/docs.routes.ts
  - apps/api/src/modules/docs/docs.controller.ts
  - apps/api/src/modules/docs/docs.schemas.ts
  - sdk/src/resources/docs.ts
  - mcp/src/docs-unit-tools.ts
  - mcp/src/docs-unit-tools.test.ts
  - mcp/src/docs-tool-text.ts
  - mcp/src/tool-policy.ts
  - mcp/src/tool-definitions.ts
forbiddenPaths:
  - apps/api/src/modules/docs/docs.gaps.ts
---

# Phase 7b: The `docs_gaps` tool

Size: S. Worker: Gemini Flash High. Parent: `07-gaps-and-documentation-runs.md`. Depends on: 07a accepted.

## Goal

An agent can ask which documentation is missing for one Software Entity or a whole Project and gets each gap with its template. Proven by the API route test and the MCP tool test below.

## Confirm first (orchestrator, before launch)

- The route, controller function, SDK method and MCP tool of `docs_check`: name each file and function here. `docs_gaps` copies their shape. Known: the MCP tool is registered in `mcp/src/docs-unit-tools.ts`, its text is in `mcp/src/docs-tool-text.ts` (`DOCS_TOOL_TEXT`), its policy entry is in `mcp/src/tool-policy.ts`.
- The SDK resource file that holds the docs methods (`sdk/src/resources/`).
- 07a's report: the exported names and the result schema.

## Context

- `computeDocsGaps` and `docsGapsResultSchema` from 07a.
- `compactDocsTemplate(kind, depth)` from Phase 2.
- `plans/progressive-documentation-standard/guidance/agent-text.md` §3: the `docs_gaps` description and its four parameter descriptions.

## Decisions that apply

- **D11**: "`docs_gaps`: a read tool over that computation."
- **D20**: `docs_gaps` is the only tool this plan adds.

## Contracts

- API: `GET /projects/:projectRef/docs/gaps?entity=&limit=&startingAfter=`, authorization identical to the route `docs_check` uses for reads. The depth is the project's effective `docs.depth`. The response is `docsGapsResultSchema` plus `templates: Record<DocsUnitKind, string>` holding `compactDocsTemplate(kind, depth)` for each kind that appears in `gaps`.
- SDK: `docs.gaps(organizationId, projectRef, { entity?, limit?, startingAfter? })`.
- MCP tool `docs_gaps`, input `{ projectId, entity?, limit?, startingAfter? }`, read policy for the profiles `agent`, `worker` and `orchestrator`, with the same capability `docs_check` requires.

MCP text result, in this order:

```text
Depth: {depth}. {missing} missing, {stub} stubs, {stale} stale, {incomplete} incomplete, {ok} complete.
{state} {kind} {suggestedUnitKey} — {entityKey} — {paths joined by ", "}
  missing fields: {missingFields joined by ", "}        (only for incomplete)
Not bound to source: {entityKeys joined by ", "}        (only when there are any)
Templates:
{kind}: {compact template}
```

Followed by `More: call again with startingAfter "{cursor}".` when `hasMore` is true.

## Steps

1. Add the query schema, the controller function and the route.
2. Add the SDK method.
3. Register the MCP tool with the description and parameter descriptions from the guidance, copied exactly, and add its policy entry and its entry in `mcp/src/tool-definitions.ts` if `docs_check` has one there.
4. Format the text result as above.

## Tests

- API: the route returns gaps and templates for an entity; a caller without read access to the Project gets the same error `docs_check` gives.
- MCP: the tool's description equals `DOCS_TOOL_TEXT` text; the text result for one missing and one incomplete gap matches the format, including the `missing fields:` line; with no gaps the first line ends `0 incomplete, {ok} complete.` and no `Templates:` line appears.

## Verification

```bash
pnpm --filter @876/projects-api exec vitest run src/modules/docs
pnpm --filter @876/projects-mcp exec vitest run src/docs-unit-tools.test.ts src/tool-policy.test.ts src/server.test.ts
cd /root/projects/876-projects/mcp && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit
```

## Report

`plans/progressive-documentation-standard/reports/07b-docs-gaps-tool-report.md`.
