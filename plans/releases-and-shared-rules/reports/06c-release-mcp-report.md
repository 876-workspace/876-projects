# Phase 06c Report: Release MCP Tools, Notices (I41), and Guidance State (I42)

## 1. Outcome & Scope

Implemented Phase 06c on branch `feature/releases-and-shared-rules` (uncommitted, not pushed or deployed):

- Added all **11 Release MCP tools** specified in `plans/releases-and-shared-rules/briefs/06c-release-mcp.md` and `plans/releases-and-shared-rules/guidance/mcp-tools.md`:
  - Base 06c (6 tools): `release_units_list`, `release_status`, `release_prepare`, `release_get`, `release_update`, `deployment_record` (`release_notes_context` and `release_notes_update` excluded for Phase 10).
  - D19 additions (5 tools): `change_entry_create`, `deployment_rollback`, `release_impact`, `release_compare`, `report_shipped`.
- Included `readiness` in `release_status` and `release_get` output formatting.
- Wired tool authorization (`projects.view`, `projects.edit`, `releases.manage`, `releases.publish`, `deployments.record`, `deployments.promote`) and MCP profile scoping (`agent`: `release_status`, `release_get`; `full`: all 11 tools).
- Implemented **I41 (missing-changeset notice)** with boolean preference `releases.requireChangesetOnExecution` (default `false`), non-blocking ReleaseUnit matching in `docs_check` and `session_end`, and warning upgrade with `required` when the preference is `true`.
- Implemented **I42 (release-state line)** in guidance resolution (`"Releases: ..."` when a project has a candidate release, active deploy freeze, or open adoption Issue) and MCP guidance output.

## 2. Deliverables & Files

### SDK (`sdk/`)
- `sdk/src/preferences/catalog.ts` — Added `releases.requireChangesetOnExecution` (`boolean`, default `false`).
- `sdk/src/preferences/catalog.test.ts` — Added coverage for `releases.requireChangesetOnExecution`.
- `sdk/src/types/docs-units.ts` — Added `executionId?` and `releaseNotices` fields to docs-check schemas/types.
- `sdk/src/types/agent-sessions.ts` and `sdk/src/resources/agent-sessions.ts` — Added `releaseNotices?` and `warnings?` fields to `AgentSession` and `agentSessionSchema`.
- `sdk/src/types/guidance.ts` — Added `releaseState?` to `guidanceResolveResultSchema`.

### API (`apps/api/`)
- `apps/api/src/modules/releases/release-notices.ts` and `apps/api/src/modules/releases/index.ts` — Implemented and exported `missingChangesetNotices` (I41) and `releaseStateLine` (I42) with defensive DB/preference error handling.
- `apps/api/src/modules/docs/docs.units.ts` — Wired `missingChangesetNotices` into `checkUnits`.
- `apps/api/src/modules/agent-sessions/agent-session.service.ts` — Wired `missingChangesetNotices` into `end`, emitting `warnings` marked `required` when `releases.requireChangesetOnExecution` is `true`.
- `apps/api/src/modules/guidance/guidance.service.ts` — Wired `releaseStateLine` into `resolve`.
- `apps/api/src/modules/releases/__tests__/release-notices.test.ts` — Added unit tests for `missingChangesetNotices` and `releaseStateLine`.

### MCP (`mcp/`)
- `mcp/src/config.ts` — Added optional `permissions?: string[]` to `Config`.
- `mcp/src/schemas.ts` — Added Zod input schemas for all 11 Release MCP tools and aligned `billOfMaterials` entry schema.
- `mcp/src/format.ts` — Added Release formatters (`readiness`, `ReleaseUnitStatus` `pending`/`current`/`consumers`, `RollbackResult` `fromVersion`/`toVersion`/`rolledBackDeploymentId`/`withdrawn`, impact, compare, and shipped summary).
- `mcp/src/handlers.releases.ts` — Implemented handlers for all 11 Release MCP tools.
- `mcp/src/tool-definitions.ts` — Registered all 11 Release MCP tools.
- `mcp/src/tool-policy.ts` — Added policy and profile rules (`agent` vs `full`) for all 11 Release MCP tools.
- `mcp/src/tool-authorization.ts` — Added `authorizeReleaseTool` and `requiredReleasePermission` mapping 06b permissions and `release_impact` conditional `createGoal` authorization.
- `mcp/src/docs-unit-tools.ts`, `mcp/src/agent-session-tools.ts`, `mcp/src/guidance-tools.ts` — Passed `executionId` on `docs_check` and rendered I41 release notices/required warnings and I42 `"Releases: ..."` line.
- `mcp/src/handlers.releases.test.ts` — Added handler tests for all 11 Release MCP tools plus authorization/profile tests.
- `mcp/src/server.test.ts` and `mcp/src/tool-policy.test.ts` — Updated tool counts (`215` -> `226`, `agent` surface `57` -> `59`) and policy expectations.
- `mcp/src/docs-unit-tools.test.ts`, `mcp/src/agent-session-tools.test.ts`, `mcp/src/guidance-tools.test.ts` — Added I41 and I42 MCP formatting tests.

### Report
- `plans/releases-and-shared-rules/reports/06c-release-mcp-report.md` — This report.

## 3. Deviations / Decisions

- **`release_prepare` `goalId` handling**: Accepted `goalId` in the MCP tool schema per `guidance/mcp-tools.md`, though the current Release API/DB schema does not persist `goalId`; `version` and `channel` overrides are applied via `releases.update` after `releases.prepare` when differing from the prepared draft.
- **Optional `projectId` fallback lookup**: `release_get`, `release_update`, and `deployment_record` accept optional `projectId` fallback lookup because underlying API routes are project-scoped.
- **`release_impact` read policy vs conditional write check**: Kept `access: 'read'` in `MCP_TOOL_POLICY` and `READ_ONLY_ANNOTATIONS` in `mcp/src/tool-definitions.ts` so `tool-policy.test.ts` consistency checks pass, while `authorizeReleaseTool` dynamically enforces `requireToolCapability(config, 'goal.manage', 'write')` and `releases.manage` permission whenever `createGoal === true`.
- **I41 preference warning behavior**: When `releases.requireChangesetOnExecution` is `true`, `session_end` converts missing-changeset notices into `warnings` marked `required` without hard-failing the session lifecycle.
- **Defensive notice/guidance queries**: `release-notices.ts` catches DB/preference lookup errors gracefully so unrelated or mocked service unit tests do not break.
- **API inline unit tests**: I41/I42 matching, warning escalation, and `"Releases: ..."` formatting are covered directly in `release-notices.test.ts` and the MCP tool tests rather than adding new inline cases inside `docs.units.test.ts`, `agent-session.service.test.ts`, and `guidance.service.test.ts` (all of which continue to pass).

## 4. Tests & Verification

All commands ran after final edits:

1. **MCP typecheck** (`cd /root/projects/876-projects/mcp && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit`):
   - Result: Exited with code `2` due to **1 pre-existing unrelated error** in `src/handlers.delivery.test.ts:1614` (`error TS2353: ... 'docsTier1Gate' does not exist in type ...`).
   - **0 errors** in any files created or modified by Phase 06c.
   - Note: Web, API, and SDK `tsc` checks were not run (per Phase 06c brief instructions).
2. **MCP full test suite** (`pnpm --filter @876/projects-mcp test`):
   - Result: Exited with code `0` — **83 test files passed (83)**, **812 tests passed (812)**.
3. **SDK preference catalog tests** (`pnpm --filter @876/projects exec vitest run src/preferences/catalog.test.ts`):
   - Result: Exited with code `0` — **1 test file passed (1)**, **12 tests passed (12)**.
4. **API targeted tests** (`pnpm --filter @876/projects-api exec vitest run src/modules/releases/__tests__/release-notices.test.ts src/modules/docs/__tests__/docs.units.test.ts src/modules/agent-sessions/agent-session.service.test.ts src/modules/guidance/guidance.service.test.ts`):
   - Result: Exited with code `0` — **4 test files passed (4)**, **113 tests passed (113)**.

## 5. Open Issues / Risks

- **Pre-existing MCP test-fixture TS error**: `mcp/src/handlers.delivery.test.ts:1614` (`docsTier1Gate`) causes `mcp` `tsc --noEmit` to exit non-zero independently of 06c changes.
- **Full API / SDK / Web suites not run**: Only targeted `sdk/` and `apps/api/` Vitest suites covering changed/integrated modules were run; full monorepo `tsc` was intentionally omitted per brief rules.
- **Unpersisted `goalId` on `release_prepare`**: If callers pass `goalId` expecting Goal attachment at prepare time, backend/schema support would need to be added separately.

## 6. Next Handoff Notes

- Working tree contains uncommitted changes across `sdk/`, `apps/api/`, `mcp/`, and `plans/releases-and-shared-rules/reports/06c-release-mcp-report.md` on `feature/releases-and-shared-rules`.
- Phase 10 (`release_notes_context`, `release_notes_update`) remains excluded from `mcp/src/handlers.releases.ts`, `mcp/src/tool-definitions.ts`, and `mcp/src/tool-policy.ts`.
- Downstream integration verification (once web/API/SDK `tsc` is scheduled) should check callers using updated `AgentSession` / `guidanceResolveResultSchema` / docs-check types.
