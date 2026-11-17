---
size: medium
---

# Phase 3a: Cut over to the six tools and delete the old surface

Decisions: D02, D03, D05, D07. Plan §3.3. Needs Phases 2a and 2b committed and wired.

## Goal

The MCP registers only the six gateway tools. Profiles, the tee, profile-driven instructions, role- and feature-driven `tools/list_changed` and the wrapper's `full` default are gone. The budget test locks the result in.

The suite is **expected to be red** after this phase only where tests call legacy tools through an MCP client; Phase 3b converts them. List every such file in your report.

## Owns

- `mcp/src/server.ts`, `mcp/src/config.ts`, `mcp/src/config.test.ts`, `mcp/src/config.scopes.test.ts`
- `mcp/src/tool-profile.ts` (delete), `mcp/src/tool-policy.ts` (delete `profiles` and the profile helpers only), `mcp/src/tool-output.ts`
- `mcp/src/operations/registrar.ts` (delete the tee)
- `mcp/src/doctor.ts`, `mcp/src/doctor.test.ts`, `mcp/src/doctor-cli.ts`
- `mcp/src/agent-instructions.ts`, `sdk/src/guidance/agent-instructions.ts` (delete `MCP_CHARTER`, `instructionsForProfile`, `fallbackForProfile`)
- `mcp/src/agent-session-tools.test.ts` (delete the 59-tool test and any other test of profile surfaces)
- `mcp/src/tool-surface-budget.test.ts`, `mcp/src/__fixtures__/tool-surface.json`, `mcp/src/__fixtures__/legacy-operation-map.json` (new)
- `mcp/src/test-support/operations.ts` (new: the `callOperation` test helper for 3b)
- `scripts/agent-tools/876-projects-mcp`
- `plans/mcp-tool-surface/reports/03a-cut-over-report.md`

## Forbidden

Every `*-tools.ts` and `tool-definitions.ts` (3b renames them), `cli/**`, `apps/**`, `docs/**`.

## Steps

1. **`server.ts`.**
   - The registrar has no tee: wrapped registrations go to the registry only.
   - The six tools are registered on the raw server by `registerGatewayTools`.
   - Delete `initialProfile`, `updateProfile`, the role → profile callback logic (keep the callback if `registerAgentSessionTools` needs it for authorization role; it now only records the role), `forToolProfile` and `withConformingOutput`'s use for `outputSchema`.
   - In `createFeatureAwareMcpServer`, keep the 60 s feature refresh (dispatch and `describe` read `getFeatures()`) and **remove `server.sendToolListChanged()`**.
   - Server instructions = `filterFeatureInstructions(MCP_INSTRUCTIONS, features)` if that filter still applies to the new text; otherwise `MCP_INSTRUCTIONS` and say why.
   - Guidance resources (`registerGuidanceResources`) stay.
2. **`config.ts`.** Delete `profile` and `PROJECTS_MCP_PROFILE` parsing. An env that still sets `PROJECTS_MCP_PROFILE` is ignored silently (D02: no compatibility message).
3. **`tool-policy.ts`.** Delete `McpPolicyProfile`, `profiles` on entries, `WORKER_PROFILES`, `MINIMAL_PROFILES`, `agentPolicyTools`, `workerPolicyTools`, `orchestratorPolicyExtras`, `minimalPolicyTools` and the `agent`-prefixing helper. Keep `access`, `capability`, `resource` and `unscoped`. The `read`/`workerWrite`/`orchestratorWrite` helpers keep their meaning (who may call), expressed through `capability` only. If an entry's *only* distinction was profile membership (an orchestrator-only read with a capability workers also hold), report it as a Contradiction; don't invent a capability.
4. **`tool-output.ts`.** If nothing still reads definitions' `outputSchema` (search), make `withConformingOutput` a pass-through that only conforms `structuredContent`, or delete it with its call sites. Report which. Don't touch the Zod output schemas in tool modules (3b may delete dead ones).
5. **Wrapper.** In `scripts/agent-tools/876-projects-mcp`, delete the two comment lines and the `export PROJECTS_MCP_PROFILE=…` line.
6. **`doctor`.** Replace profile reporting with `tools: 6 (budget 8,000 chars; current N)` from the same computation as the budget test.
7. **Fixtures.**
   - `__fixtures__/tool-surface.json` is a copy of `plans/mcp-tool-surface/guidance/tools.json`.
   - `__fixtures__/legacy-operation-map.json` is `{ "<legacy name>": "<operation id>" | "cli:<eight76 command>" }` for all 229, from `OPERATION_CATALOG`.
8. **`tool-surface-budget.test.ts`.** Every assertion in D07. For the stability check: list tools, call `projects_session` start with role orchestrator on the fixture, trigger a feature change through the feature-cache hook, list again, and deep-equal.
9. **`test-support/operations.ts`:** `callOperation(registry, id, args, extra?)` returning `CallToolResult`, plus `buildTestServer(config)` returning `{ server, registry, client }`.

## Verification

- `pnpm --dir mcp exec vitest run src/tool-surface-budget.test.ts src/gateway src/operations src/config.test.ts src/doctor.test.ts`: green.
- `node scripts/agent-tools/measure-mcp-surface.mjs --source --json` (never build; see shared rules): `tools: 6`, definitions ≤ 8,000 chars, `outputSchema` chars 0.
- `pnpm --dir mcp typecheck`: errors only in files 3b owns (list them).
- `rg -n "PROJECTS_MCP_PROFILE|forToolProfile|AGENT_TOOLS|WORKER_TOOLS|ORCHESTRATOR_EXTRAS|MINIMAL_WORKER_TOOLS|sendToolListChanged|instructionsForProfile" mcp sdk scripts`: no hits outside plans.

## Done when

The checks above pass and the report lists every red test file for 3b.
