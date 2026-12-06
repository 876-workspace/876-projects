# OPEN: Gate Ideas and Research behind an optional ideas module in the module catalog

Status: Proposed (draft for orchestrator and owner review)

## Context

`apps/api/src/modules/captures/captures.routes.ts` gates all Capture endpoints with `requireModules('issues')`. `sdk/src/product/modules.ts` defines `PROJECTS_MODULES` (with `projects` and `issues` required and all other modules optional in `sdk/src/settings-catalog.ts`). Organizations can toggle optional modules through `apps/api/src/modules/module-state/module-state.service.ts`.

Separately, `apps/api/src/modules/agent-configuration/agent-configuration.service.ts` and `mcp/src/feature-policy.ts` control which MCP capabilities agents can call (`captures: true`).

## Decision

Register a dedicated optional module `ideas` ("Ideas & Research") in `PROJECTS_MODULES` (`sdk/src/product/modules.ts`), enabled by default, so Organizations can turn the workspace on or off independently of `issues`. Define explicit permissions (`ideas.view`, `ideas.create`, `ideas.edit`, `ideas.promote`, `research.view`, `research.write`) and keep agent capture gated by `agent-configuration` (`ideas: true`, reading `captures` as a fallback).

## Rationale

- Matches the Organization module-control architecture (`projects/module-state`).
- Allows Organizations that want only Issue tracking to hide Ideas and Research from navigation and APIs.
- Keeps promotion gated by both `ideas.promote` and the target resource's write permission (`issues.create`, `goals.create`, or `plans.write`).

## Alternatives considered

- **Gate under `issues`:** Requires no new module catalog entry, but prevents Organizations from disabling Ideas and Research independently.
- **Two separate modules (`ideas` and `research`):** Adds settings clutter for two tightly coupled workflows.

## Consequences

- Requires adding `ideas` to `PROJECTS_MODULES` and updating Core entitlement defaults (or treating `ideas` as included whenever `projects` is entitled).
- Promotion checks target module availability (for example, promoting to a Goal requires the `goals` module to be effective).
