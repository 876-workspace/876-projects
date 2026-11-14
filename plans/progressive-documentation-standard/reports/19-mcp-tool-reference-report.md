---
brief: 19-mcp-tool-reference
status: complete
result: Implemented MCP tool registry export script (`tools:export`), `mcp-tools` collector in MCP and API (`mcp-tool-registry` generator), and `tool-group` set menu grouping in `docs.catalog.ts` with tests.
worker:
  harness: agy
  account: agy2
  model: gemini-3.1-pro
  effort: high
started: 2026-11-14T21:03:30Z
ended: 2026-11-14T21:31:30Z
attempt: 1
---

# Phase 19 report: MCP tools reference

## Outcome

Complete. `mcp/src/scripts/export-tool-registry.ts` (wired to `pnpm --filter @876/projects-mcp run tools:export`) registers every MCP tool against an in-memory recording stand-in without network or credentials, converts each tool's input and output Zod 4 schemas to JSON Schema via `z.toJSONSchema`, and prints `{ tools: [{ name, description, inputSchema, outputSchema }] }` sorted by tool name to stdout or to a target file path. `docs_collect_reference` now accepts `collector: 'mcp-tools'` with the verbatim agent-facing description, validates the exported JSON with `mcpRegistrySnapshotSchema` (naming the first invalid path on failure), and sends the `mcp-tools` snapshot to the API. On the API side, `collectReference` and `ensureReferenceSection` handle `mcp-tools` (`generator: 'mcp-tool-registry'`, section owner `'generated-tool-registry'`, page `api/mcp-tools` bound to the given `entityId` or a `subsystem` entity keyed `mcp-tools`), and `buildSetMenu` implements `tool-group` grouping with one anchored item per tool grouped by the title-cased first `_`-segment of the tool name.

## Changes

| Path                                                          | Change                                                                                                                                                                                                                                                               |
| ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mcp/src/scripts/export-tool-registry.ts`                     | Added `exportToolRegistry()` and CLI entrypoint that records tools from `registerProjectTools`, `registerAgentSessionTools`, and `registerDelegateTools`, converts schemas via `z.toJSONSchema`, sorts by tool name, and writes JSON to stdout or `process.argv[2]`. |
| `mcp/package.json`                                            | Added `"tools:export"` script invoking `src/scripts/export-tool-registry.ts` via `tsx`.                                                                                                                                                                              |
| `sdk/src/types/docs-collectors.ts`                            | Added `collectorKey: z.literal('mcp-tools')` with `payload: mcpRegistrySnapshotSchema` to `docsCollectorSnapshotSchema`.                                                                                                                                             |
| `mcp/src/docs-tool-text.ts`                                   | Added `DOCS_TOOL_TEXT.docsCollectReference.mcpTools` verbatim description string.                                                                                                                                                                                    |
| `mcp/src/docs-collector-tools.ts`                             | Added `'mcp-tools'` to `docs_collect_reference` `collector` enum and joined `DOCS_TOOL_TEXT.docsCollectReference.mcpTools` into the parameter description.                                                                                                           |
| `mcp/src/docs-collectors.ts`                                  | Added `collectMcpTools` (validates against `mcpRegistrySnapshotSchema` naming the first invalid path, sorts tools by name), registered `'mcp-tools'` in `DEFAULT_DOCS_COLLECTORS`, and allowed the 8 MB read bound for `mcp-tools` exports.                          |
| `apps/api/src/modules/docs/docs.collectors.ts`                | Added `mcp-tools` payload validation, `mcp-tool-registry` generator branch, fallback `mcp-tools` subsystem entity creation, and canonical snapshot re-read under catalog lock.                                                                                       |
| `apps/api/src/modules/docs/docs.collectors.repository.ts`     | Extended `ensureReferenceSection` to support `'mcp-tool-registry'` (`key: 'api/mcp-tools'`, `title: 'MCP tools'`, `owner: 'generated-tool-registry'`).                                                                                                               |
| `apps/api/src/modules/docs/docs.catalog.ts`                   | Added `McpTool` snapshot type, `mcpToolsFrom`, `mcpToolGroupFromName`, and `tool-group` expansion in `buildSetMenu` (one item per tool with `anchor: tool.name`, grouped by title-cased first `_`-segment).                                                          |
| `apps/api/src/modules/docs/docs.catalog.repository.ts`        | Extended `loadMenuPages` to load `mcp-tool-registry` generated snapshots and parse `mcpTools` via `mcpToolsFrom`.                                                                                                                                                    |
| `mcp/src/docs-collector-tools.test.ts`                        | Updated collector description assertion and added `mcp-tools` tool collection test.                                                                                                                                                                                  |
| `mcp/src/docs-collectors.test.ts`                             | Added tests verifying `exportToolRegistry()` covers every tool in `MCP_TOOL_POLICY` without duplicates and `collectMcpTools` rejects invalid snapshots naming the first invalid path.                                                                                |
| `apps/api/src/modules/docs/__tests__/docs.collectors.test.ts` | Added tests verifying a 3-tool `mcp-tools` snapshot creates one page in the `mcp-tools` set, produces a menu with 3 anchored items in their groups, and is idempotent on repeat collection.                                                                          |
| `apps/api/src/modules/docs/__tests__/docs.catalog.test.ts`    | Added `mcp-tools` set menu test verifying grouping by title-cased first `_`-segment and anchored tool items.                                                                                                                                                         |

## How it works now

1. Start at `mcp/src/scripts/export-tool-registry.ts#exportToolRegistry`, which creates an in-memory recording `McpServer` stand-in and passes it to `mcp/src/tool-definitions.ts#registerProjectTools`, `mcp/src/agent-session-tools.ts#registerAgentSessionTools`, and `mcp/src/delegate-tools.ts#registerDelegateTools`.
2. Each registered tool's `inputSchema` and `outputSchema` are converted to JSON Schema via Zod 4's `z.toJSONSchema(schema, { io: 'input' | 'output', unrepresentable: 'any' })` in `mcp/src/scripts/export-tool-registry.ts#schemaToJson`, validated against `mcpRegistrySnapshotSchema`, and sorted by `name`.
3. When an agent calls `docs_collect_reference` with `collector: 'mcp-tools'`, `mcp/src/docs-collector-tools.ts#registerDocsCollectorTools` invokes `mcp/src/docs-collectors.ts#collectDocsSnapshot`, which reads the JSON file (up to 8 MB), validates it in `mcp/src/docs-collectors.ts#collectMcpTools` (throwing an error naming the first invalid issue path on schema failure), redacts sensitive values, and computes the `collector-snapshot` fingerprint.
4. `apps/api/src/modules/docs/docs.collectors.ts#collectReference` validates the `mcp-tools` snapshot and resolves the target entity (the caller-supplied `entityId`, or a `subsystem` entity keyed `mcp-tools` created like `http-api`).
5. `apps/api/src/modules/docs/docs.collectors.repository.ts#ensureReferenceSection` ensures page `api/mcp-tools` under `api` and section `mcp-tool-registry` with owner `generated-tool-registry`, then `apps/api/src/modules/docs/docs.generators.ts#refreshGeneratedSections` renders markdown via `sdk/src/doc-generators.ts#generateMcpToolRegistry` and stores the structured snapshot with `rendererKey: 'mcp-tool-registry'`.
6. When building the `mcp-tools` set menu, `apps/api/src/modules/docs/docs.catalog.repository.ts#loadMenuPages` parses the stored snapshot via `apps/api/src/modules/docs/docs.catalog.ts#mcpToolsFrom`, and `apps/api/src/modules/docs/docs.catalog.ts#buildSetMenu` emits one anchored item per tool (`anchor: tool.name`) grouped by `mcpToolGroupFromName(tool.name)` (the title-cased first `_`-segment of the tool name).

## Contracts added or changed

- `docsCollectorSnapshotSchema` (`sdk/src/types/docs-collectors.ts`): added `collectorKey: z.literal('mcp-tools')` branch with `payload: mcpRegistrySnapshotSchema`.
- `docs_collect_reference` (`mcp/src/docs-collector-tools.ts`): added `'mcp-tools'` to `collector` enum and appended `DOCS_TOOL_TEXT.docsCollectReference.mcpTools` to its description.
- `exportToolRegistry` (`mcp/src/scripts/export-tool-registry.ts`): new exported function and `"tools:export"` package script in `mcp/package.json`.
- `collectMcpTools` (`mcp/src/docs-collectors.ts`): new exported collector function.
- `CatalogMenuPage`, `McpTool`, `mcpToolsFrom`, `mcpToolGroupFromName` (`apps/api/src/modules/docs/docs.catalog.ts`): extended menu page snapshot contract and helpers for `mcp-tool-registry`.

## Decisions taken and deviations

- **Tool registration stand-in (Confirm first #1)**: `buildProjectsMcpServer` in `mcp/src/server.ts` calls three registration functions: `registerProjectTools`, `registerAgentSessionTools`, and `registerDelegateTools`. Calling all three directly against a recording stand-in `{ registerTool(name, def) { ... } }` records all 215 tools (including all 157 tools in `MCP_TOOL_POLICY` plus read-only/admin tools filtered by `forToolProfile` in `agent` mode) without requiring a live API client or credentials.
- **Tool grouping (Confirm first #2)**: Neither `mcp/src/tool-policy.ts` nor `mcp/src/tool-profile.ts` assigns a semantic category/group to tools (only access mode, capability, and profile sets). Per the brief, `tool-group` groups by the first `_`-segment of the tool name, title-cased via `titleCase(segment)`.
- **Zod 4 JSON Schema conversion (Confirm first #4)**: Used Zod 4's built-in `z.toJSONSchema(schema, { io: 'input' | 'output', unrepresentable: 'any' })`. Passing `io: 'input'` for `inputSchema` is required because `timestampSchema` in `mcp/src/schemas.ts` uses `.transform(...)`, which Zod's output JSON Schema mode rejects unless `io: 'input'` is specified.
- **Merge refresh caller (Requirement #4)**: `apps/api/src/modules/docs/docs.merge.ts#reconcilePostMerge` already refreshes `generated-tool-registry` sections when `input.mcpSnapshot` is provided. Callers of `reconcilePostMerge` that have an MCP server instance or exported snapshot available (such as a CI/release post-merge job or an operator workflow using `collectMcpToolSnapshot` from `mcp/src/tool-snapshot.ts` or `exportToolRegistry` from `mcp/src/scripts/export-tool-registry.ts`) pass `mcpSnapshot` into `reconcilePostMerge`; the GitHub push webhook (`reconcileGitHubPushDocs`) only has push commit metadata and therefore omits `mcpSnapshot`, leaving `mcp-tools` refresh to `docs_collect_reference` or a CI caller.

## Verification

| Command                                                                                                                         | Result                                                                                             | Observed / not run / could not run here  |
| ------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| `pnpm --filter @876/projects-mcp run tools:export "$(mktemp -d)/tools.json"`                                                    | Exit 0; wrote 215 sorted tools with JSON Schema input/output schemas to temporary `tools.json`.    | Observed                                 |
| `pnpm --filter @876/projects-mcp exec vitest run src/docs-collector-tools.test.ts src/docs-collectors.test.ts`                  | Exit 0; 2 test files passed, 22 tests passed.                                                      | Observed                                 |
| `pnpm --filter @876/projects-api exec vitest run src/modules/docs`                                                              | Exit 0; 26 test files passed (4 DB integration test files skipped), 266 tests passed (39 skipped). | Observed                                 |
| `cd /root/projects/876-projects/mcp && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit` | Exit 0; no type errors.                                                                            | Observed                                 |
| `pnpm exec prettier --write <changed files>`                                                                                    | Exit 0; all changed files formatted.                                                               | Observed                                 |
| `pnpm exec eslint <changed files>`                                                                                              | Exit 0; 0 errors, 0 warnings.                                                                      | Observed                                 |
| `tsc` / `pnpm typecheck` in root, `sdk`, `apps/api`                                                                             | Types not checked on this host per `00-shared-rules.md` RAM constraint.                            | Could not run here (host 7 GB RAM limit) |

## Out-of-scope edits

- `sdk/src/types/docs-collectors.ts`: Added `collectorKey: z.literal('mcp-tools')` with `payload: mcpRegistrySnapshotSchema` to `docsCollectorSnapshotSchema` so `collectDocsSnapshot` and `docsCollectInputSchema` accept `mcp-tools` snapshots.
- `mcp/src/docs-tool-text.ts`: Added `DOCS_TOOL_TEXT.docsCollectReference.mcpTools` verbatim string as required by `mcp/src/docs-tool-text.ts`'s rule to store agent-facing wording there rather than inline at registration sites.
- `apps/api/src/modules/docs/docs.catalog.repository.ts`: Added `'mcp-tool-registry'` to `loadMenuPages` query and snapshot mapping so `readSetMenu` supplies `snapshot.mcpTools` to `buildSetMenu`.
- `mcp/src/docs-collector-tools.test.ts`, `mcp/src/docs-collectors.test.ts`, `apps/api/src/modules/docs/__tests__/docs.collectors.test.ts`, `apps/api/src/modules/docs/__tests__/docs.catalog.test.ts`: Added and updated unit tests required by the brief.

## Not done

none

## Notes for the orchestrator

none
