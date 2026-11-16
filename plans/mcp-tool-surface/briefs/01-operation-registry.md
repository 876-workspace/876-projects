---
size: large
---

# Phase 1: Operation registry (the MCP surface doesn't change)

Decisions: D01, D03, D04. Plan §3.2. Needs Phase 0 committed.

## Goal

Every capability registered by the MCP today is also captured as an `Operation` in a registry that can list, describe, authorize-preview and dispatch it. `tools/list` stays exactly as it is now for every profile, and the whole existing suite passes unchanged.

## Key idea (binding)

All wrappers (`withForgivingInput`, `withToolAuthorization`, `withCardDelivery`, `withLiveGuidance`, `withNoticeAppender`, `withConformingOutput`) are `Proxy`s over `registerTool`. Don't convert any tool module. Insert a **capturing registrar** inside the chain, so each captured handler is the fully wrapped handler. Dispatching an operation then runs exactly the authorization, input forgiveness, card delivery, live guidance and notices a direct tool call runs today.

During Phases 1 and 2, the registrar also forwards every registration to the real server ("tee"), so legacy tools keep working. The tee is the one temporary adapter D02 allows; Phase 3a deletes it.

## Owns

- `mcp/src/operations/types.ts`, `registrar.ts`, `registry.ts`, `catalog.ts`, `index.ts`, and their tests (new)
- `mcp/src/server.ts` (wiring only, see step 4)
- `mcp/src/tool-authorization.ts` (add one exported predicate, step 5; no behaviour change)
- `mcp/src/feature-policy.ts` (export only, if `toolFeatureEnabled` isn't already exported)
- `scripts/agent-tools/inventory-to-catalog.mjs` (new)
- `plans/mcp-tool-surface/reports/01-operation-registry-report.md`

## Forbidden

Every `mcp/src/*-tools.ts`, `tool-definitions.ts`, `handlers.ts`, `tool-policy.ts`, `tool-profile.ts`, and every other package.

## Confirm first

- The wrapper order in `buildProjectsMcpServer` (`mcp/src/server.ts`) is `withNoticeAppender(withLiveGuidance(withCardDelivery(withToolAuthorization(withForgivingInput(forToolProfile(withConformingOutput(server)))))))`.
- Each wrapper intercepts only `registerTool` and passes `(name, definition, handler)` through, wrapping the handler.
- Hosted tool packs (`mcp/src/extensions/register.ts`) register through the same wrapped server object. If they register on the raw server instead, report it; don't fix it here.
- `inputSchema` in definitions is a Zod object or raw shape. Record which, and how `@modelcontextprotocol/server` normalizes it (you'll reuse that normalization).

## Steps

1. **`catalog.ts`, generated.** Write `scripts/agent-tools/inventory-to-catalog.mjs`: it reads `plans/mcp-tool-surface/inventory.csv` and writes `mcp/src/operations/catalog.ts`:

   ```ts
   export type CatalogEntry = {
     id: string                // 'issue.update' or 'context.assignment' or 'delegate.start'
     route: 'read' | 'write' | 'workflow' | 'context' | 'session' | 'cli'
     effect: 'read' | 'write' | 'destructive'
     cli?: string              // for route 'cli': the eight76 command
   }
   export const OPERATION_CATALOG: Readonly<Record<string, CatalogEntry>> = { /* legacy name → entry, sorted */ }
   ```

   Run it and commit nothing (the orchestrator commits). Add a header comment saying it's generated and by what.

2. **`types.ts`:**

   ```ts
   export type OperationHandler = (args: unknown, extra: RequestHandlerExtra) => Promise<CallToolResult>
   export type Operation = {
     id: string
     resource: string          // id before the first '.', or 'workflow' for route workflow
     action: string            // id after the first '.'
     route: CatalogEntry['route']
     effect: CatalogEntry['effect']
     cli?: string
     registeredName: string    // the name passed to registerTool (legacy until Phase 3b)
     description: string       // definition.description
     inputSchema: ZodObject    // normalized
     annotations?: ToolAnnotations
     refParam?: string         // see step 3
     handler: OperationHandler // the fully wrapped handler
     pack?: string             // hosted pack id when registered by a pack
   }
   ```

   Use the SDK's own types for `RequestHandlerExtra`, `CallToolResult` and `ToolAnnotations`.

3. **`refParam` rule** (what `projects_read`/`projects_write` fill from a ref): the first required top-level string property of `inputSchema` whose name is one of `id`, `key`, `ref`, the resource name in camelCase (e.g. `issue`, `runStep`, `executionReport`), `<resourceCamel>Id`, or `slug`. Otherwise none. Report every operation with an `.get`/`.update`/`.delete` action that ends up with no `refParam`.

4. **`registrar.ts` and wiring.** `createOperationRegistrar({ tee?: McpServer })` returns an object that has `registerTool(name, definition, handler)` and delegates every other property to `tee` (or throws if there's no tee). On `registerTool` it:
   - looks the name up in `OPERATION_CATALOG`;
   - if it's missing (hosted pack tools): derives `id` from the name (`<noun>_<verb>` → `<noun>.<verb>`; `<noun>s_list` → `<noun>.list`), `route` from `annotations.readOnlyHint` (read or write) and `effect` from the annotations, sets `pack`, and logs once to stderr;
   - throws on a duplicate `id` that isn't route `context`;
   - stores the `Operation`;
   - if `tee` is set, forwards the call to `tee.registerTool` and returns its `RegisteredTool`; otherwise returns a stub `RegisteredTool` whose `enable`, `disable`, `update` and `remove` are no-ops.

   In `server.ts`, build `const registry = createOperationRegistry()` and replace the inner `forToolProfile(withConformingOutput(server), …)` with `createOperationRegistrar({ registry, tee: forToolProfile(withConformingOutput(server), …) })`. The profile filter then applies only to the teed legacy tools, and the registry captures **every** tool, whatever the profile. Return the registry alongside the server: add `buildProjectsMcpServerWithRegistry`, and keep `buildProjectsMcpServer` returning the server so callers don't change.

5. **`tool-authorization.ts`:** export `policyPreview(name: string, config: Config): { allowed: boolean; reason?: string }`. It answers whether the principal could call the tool, using the same capability lookup the wrapped handler uses (`MCP_TOOL_POLICY[name]`, the principal's role capabilities and grant), without resolving a resource. It must not duplicate logic: extract the existing check into a shared function both paths call.

6. **`registry.ts`:** `createOperationRegistry()` with:
   - `add(op)`, `get(id)`, `list()` (sorted by id), `byResource(resource)`;
   - `allowedFor(config, features)`, which filters by `toolFeatureEnabled(op.registeredName, features)` and `policyPreview(op.registeredName, config).allowed`;
   - `dispatch(id, args, extra)`, which:
     1. rejects an unknown id;
     2. rejects route `cli` with the operator-only text (`guidance/agent-text.md` §5);
     3. checks the feature flag;
     4. validates `args` with `op.inputSchema` (`safeParse`) and on failure returns the invalid-input text (§5). The first failure per operation per registry instance includes the compact schema (`z.toJSONSchema`, `$schema` removed);
     5. calls `op.handler(parsedArgs, extra)` and returns its result unchanged.

## Tests

`mcp/src/operations/registry.test.ts`, using the existing fixture client from `handlers.test-fixtures.ts`:

- Under the `worker` profile the registry still holds all ops: count equals `legacy-tools.json` length (hosted packs aside), while `tools/list` returns the existing 22.
- Every `OPERATION_CATALOG` key is registered, and every registered non-pack name is in the catalog.
- `dispatch('issue.get', {issue: 'PROJ-1'})` returns the same `content` as `client.callTool({name: 'issue_get', …})` on the same fixture.
- `dispatch` of a worker-forbidden write under a worker delegation config returns the same authorization error a direct call does.
- An invalid input returns the schema on the first failure and not on the second.
- A route `cli` op is refused with the operator-only text.

Then run, once each: `pnpm --dir mcp exec vitest run src/operations`, `pnpm --dir mcp test` (the full suite must pass unchanged) and `pnpm --dir mcp typecheck`.

## Done when

The registry captures every tool with its route, the full MCP suite and typecheck pass, and `node scripts/agent-tools/measure-mcp-surface.mjs --source --profile full` still reports 229.
