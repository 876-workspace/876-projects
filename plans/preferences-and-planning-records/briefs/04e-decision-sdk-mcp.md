# Phase 4e: Decision SDK resource and MCP tools

Size: M. Worker: Gemini (agy2). Parent: `briefs/04-decisions.md`, section "SDK and MCP (04e)". Depends on 04b, 04c, 04d and 02c (accepted).

## Goal

Agents can record full ADR-shaped Decisions, link them, find the Decisions that apply to a record or file, read their history and see their impact through the MCP, using the exact descriptions and text formats written for this run. Proven by the MCP tests and typecheck below.

## Context

- SDK resource `sdk/src/resources/delivery.ts`:
  - `decisions` (~950: `list(org, runId)`, `create(org, runId, input)`, `retrieve(org, id)`, `update(org, id, input)`; the project list at ~962 takes `status`);
  - `planDecisions` (~76: `list`, `create`);
  - `phases.decisions` (~844).
  - Follow the existing `request(runtime, { method, path, body?, signal }, schema)` style exactly.
- SDK schemas after 04b–04d: `decisionSchema` (new fields), `decisionReferencesSchema`, `appliedDecisionSchema`, `decisionReferenceInputSchema`, `decisionReferenceRemoveSchema`, `decisionHistorySchema`, `decisionImpactSchema`, `decisionCheckSchema`.
- API routes after 04b–04d:
  - `GET /delivery/plans/:planId/decisions/by-number/:number`
  - `PATCH /delivery/decisions/:id/references`
  - `GET /delivery/decisions/:id/references`
  - `GET /delivery/decision-references?targetType&targetId&relation`
  - `GET /delivery/decisions/:id/revisions`
  - `GET /delivery/decisions/:id/impact`
  - `GET /delivery/projects/:projectId/decisions/checks`
- MCP:
  - `mcp/src/tool-definitions.ts` ~1410–1465 (the four decision tools);
  - `mcp/src/schemas.ts` (`decisionsListSchema` ~3095, `decisionsCreateSchema` ~3107, `decisionsGetSchema` ~3157, `decisionsUpdateSchema` ~3162);
  - `mcp/src/handlers.ts` (`handleDecisionsList` ~3096, `handleDecisionsCreate` ~3120, `handleDecisionsGet` ~3163, `handleDecisionsUpdate` ~3180);
  - `mcp/src/format.ts` (`formatDecision` ~912, `formatDecisionList` ~916);
  - `mcp/src/tool-policy.ts` (`MCP_TOOL_POLICY`, `read`, `withAgent`, the orchestrator helpers). Find how existing decision tools are listed in profiles and follow it.
- How MCP handlers turn a project key into an id: search `mcp/src/handlers.ts` for an existing project resolver (for example in `handleIssuesList` or `plans_list`) and reuse it.
- Agent-facing text:
  - `plans/preferences-and-planning-records/guidance/tools.md` §"Phase 04: decisions" (every description and parameter description);
  - `guidance/runtime-text.md` §10 (text formats).

## Scope

You may change only: `sdk/src/resources/delivery.ts` (decision methods), its test, `mcp/src/tool-definitions.ts` (decision tools), `mcp/src/schemas.ts` (decision schemas), `mcp/src/handlers.ts` (decision handlers plus four new handlers), `mcp/src/format.ts` (decision formatters), `mcp/src/tool-policy.ts` (four entries), and MCP tests for these.

## Steps

1. **SDK resource** (`decisions` object):
   - `byNumber(org, planId, number)`
   - `references.update(org, decisionId, { add?, remove?, executionId? })`
   - `references.list(org, decisionId)`
   - `references.forTarget(org, { targetType, targetId, relation? })` (query string)
   - `history(org, decisionId)`
   - `impact(org, decisionId)`
   - `checks(org, projectId)`

   Extend the project list to accept `status?: string[]` (comma-joined). Extend `create` and `update` inputs to the new fields (types from 04b).
2. **Formatters** (`format.ts`), exactly per `runtime-text.md` §10:
   - `formatDecision(decision, contextPlanId?)`: `${label} [${status}] ${title} (ID: ${id})`, where `label` = `decision.displayId` when `contextPlanId === decision.planId` or `decision.planKey` is null, else `${decision.planKey}/${decision.displayId}`. If `displayId` is null, use the old form without a label.
   - `formatDecisionList(list, contextPlanId?)`: empty → `0 Decisions found.`
   - `formatDecisionReferences({ references, referencedBy }, displayIdOf: (decisionId) => string)`.
   - `formatDecisionHistory(history, displayId)`.
   - `formatDecisionImpact(impact, displayId)`.
3. **Schemas** (`mcp/src/schemas.ts`), with every `.describe(...)` text exactly from `tools.md`:
   - `decisionsCreateSchema` adds `contextMarkdown`, `alternatives` (array of `{ option, reason }`), `consequencesMarkdown`, `references` (array of `decisionReferenceInputSchema`, max 50), and replaces the `decisionMarkdown` and `rationaleMarkdown` descriptions.
   - `decisionsUpdateSchema` adds `contextMarkdown`, `alternatives`, `consequencesMarkdown`, `revisionNote`.
   - `decisionsListSchema` adds `project` and `status` (`z.array(decisionStatusSchema)`). The refine that requires one of `run`/`plan`/`phase` must also accept `project`.
   - New schemas:
     - `decisionReferencesUpdateSchema`: `decision`, `plan?`, `add?`, `remove?`;
     - `decisionReferencesListSchema`: `decision?`, `plan?`, `targetType?`, `targetId?`, `relation?`, refined so that either `decision`, or both `targetType` and `targetId`, are given;
     - `decisionHistorySchema` (MCP input): `decision`, `plan?`;
     - `decisionImpactGetSchema`: `decision`, `plan?`.
4. **Decision id resolution helper** (in `handlers.ts`): `resolveDecisionRef(client, config, decision, plan?)`. If `decision` matches `/^D?\d+$/i`, `plan` is required (`toolError('projects/decision-plan-required', <message from errors.md with {number}>)`); resolve the Plan (an id, or a key through the existing plan resolver) and call `byNumber`. Otherwise treat `decision` as an id. Return the Decision or a tool error.
5. **Handlers**:
   - `handleDecisionsList`: when `project` is given, call the project list with `status` (default: all four statuses) and format with `formatDecisionList(list)`. Otherwise keep the existing behaviour and pass `contextPlanId` = the plan or phase's plan when known.
   - `handleDecisionsCreate`: after a successful create, if `references?.length`, call `references.update(org, created.id, { add: references, executionId: <current session id if the handler has one> })`. On a reference error, return a **success** result whose text adds the line `Decision created, but its links failed: {message}`. This line is agent-facing; add it to `runtime-text.md` §10 under the heading "Create with links" exactly as written here.
   - `handleDecisionsGet`: also fetch `references.list` and append the formatted references.
   - `handleDecisionsUpdate`: unchanged apart from the new fields passing through.
   - New handlers: `handleDecisionReferencesUpdate`, `handleDecisionReferencesList` (by decision → `formatDecisionReferences`; by target → `formatDecisionList` of the applied Decisions), `handleDecisionHistory`, `handleDecisionImpactGet`.

     Write handlers check `requireWriteCapability(config, 'decision.manage')` like `handleDecisionsUpdate`.
6. **Registration** (`tool-definitions.ts`): replace the four descriptions. Register the four new tools after `decisions_update`, with annotations matching their read/write nature (copy the constants used by the existing decision tools).
7. **Policy** (`tool-policy.ts`):
   - `decision_references_update`: write, agent + orchestrator profiles (the same helper `decisions_create` uses);
   - `decision_references_list`: read, agent + orchestrator;
   - `decision_history`: read, full only (`[]`);
   - `decision_impact_get`: read, orchestrator only.

   Update any profile inventory test.

## Tests to write

1. `formatDecision` gives the label forms (`D08`, `PLAN/D08`, no label) and the exact empty-list text.
2. The history, impact and reference formatters produce the exact `runtime-text.md` §10 lines, including "Nothing links to D03 yet."
3. `decisions_create` with references calls `references.update`, and a failing link yields the success line.
4. `decision_references_list` by number without `plan` → `projects/decision-plan-required`.
5. Every new and changed description equals its `tools.md` string (assert the full strings).
6. The policy profiles are as specified.

## Done when

- `pnpm --filter @876/projects exec vitest run src/resources` passes. Observed.
- `pnpm --filter @876/projects-mcp exec vitest run <touched test files>` passes. Observed.
- MCP typecheck clean. Observed.

## Not in this brief

UI (Phase 12). Import of decision files (Phase 07).

## Report

`plans/preferences-and-planning-records/reports/04e-decision-sdk-mcp-report.md`.
