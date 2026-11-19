# Phase 8a Report: Register `docs.archive`, `docs.restore`, `docs.delete` and MCP project-manifest context

- Brief: `plans/ecosystem-docs-engine/briefs/08-mcp-items.md`
- Repository: `/root/projects/876-projects`
- Branch: `feature/ecosystem-docs-engine`
- Date: 2026-11-19

## Outcome

Completed both Phase 8a deliverables on the current six-tool gateway surface:

1. **Docs bulk maintenance workflows (`docs.archive`, `docs.restore`, `docs.delete`):** Added SDK contracts and resource methods (`archivePages`, `restorePages`, `deletePages` targeting the Phase 3a `/docs/pages/{archive,restore,delete}` endpoints), registered the three operations in `mcp/src/operations/catalog.ts`, `mcp/src/tool-policy.ts`, `mcp/src/docs-tool-text.ts`, `mcp/src/docs-unit-tools.ts`, `mcp/src/gateway/workflow.ts`, and `mcp/src/vocabulary-instructions.ts`. `docs.delete` is marked `destructive`, enforced at both the gateway (`CONFIRM_WORKFLOWS` requires top-level `confirm: true`) and the operation schema/handler (`confirm: z.literal(true)`).
2. **MCP project-manifest context resolution (`.876/project.json`):** Wired `readProjectManifest` and `repoContractFromManifest` from `@876/agent-runtime` into `resolveAssignmentGuidance` (`mcp/src/guidance-tools.ts`), `buildContext` (`mcp/src/gateway/context.ts`), and `session.start` (`mcp/src/agent-session-tools.ts`), with explicit error reporting for invalid manifests.

All 99 test files in `@876/projects-mcp` (966 tests) pass, SDK docs tests pass (2 files, 39 tests), `tsc --noEmit` in `mcp` passes with 0 errors, and ESLint passes with 0 errors across all 24 touched files.

## Changes

| File | Summary |
|---|---|
| `sdk/src/types/docs.ts` | Added `docsBulkPageIdsSchema` (1..100 trimmed IDs), `docsBulkPagesInputSchema`, `docsDeletePagesInputSchema` (`confirm: z.literal(true)`), and `docsBulkPagesResultSchema` (`{ updated, missing }`), re-exported via `@876/projects/contracts`. |
| `sdk/src/resources/docs.ts` | Added `archivePages`, `restorePages`, and `deletePages` posting to `/pages/archive`, `/pages/restore`, and `/pages/delete`. |
| `sdk/src/resources/docs.test.ts` | Added unit tests verifying URLs, bodies, response schema, `confirm: true` enforcement, and the 100-ID cap. |
| `mcp/src/operations/catalog.ts` | Made `CatalogRecord.legacy` optional (avoiding fake legacy aliases for post-migration operations) and registered `docs.archive` (`workflow`/`write`), `docs.restore` (`workflow`/`write`), and `docs.delete` (`workflow`/`destructive`). |
| `mcp/src/tool-policy.ts` | Added `docs.archive`, `docs.restore`, and `docs.delete` next to `docs.write` (`access: 'write'`, `capability: 'documentation.manage'`, `resource: 'Project'`). |
| `mcp/src/docs-tool-text.ts` | Added agent-facing descriptions and parameter descriptions for `docsArchive`, `docsRestore`, and `docsDelete`. |
| `mcp/src/docs-unit-tools.ts` | Registered `docs.archive`, `docs.restore`, and `docs.delete` next to `docs.write` using `lenientSchema`, `requireWriteCapability(config, 'documentation.manage', { projectId: ref })`, `client.docs.{archivePages,restorePages,deletePages}`, and fail-closed `confirm === true` guard on `docs.delete`. |
| `mcp/src/gateway/workflow.ts` | Added `'docs.delete'` to `CONFIRM_WORKFLOWS` and forwarded top-level `confirm: true` into `input` when an operation's input schema declares `confirm` and `input.confirm` was omitted (while preserving explicit `input.confirm: false` rejection). |
| `mcp/src/vocabulary-instructions.ts` | Documented `docs.archive`, `docs.restore`, and `docs.delete` (`confirm: true`) alongside `docs.write` in `PROGRESSIVE_DOCS_GUIDANCE`. |
| `mcp/src/guidance-tools.ts` | Updated `resolveAssignmentGuidance(client, config, input, cwd = process.cwd())` to read `.876/project.json` via `readProjectManifest(cwd)` and `repoContractFromManifest(manifest)`, resolving `repoContract` whenever `input.repoContract` is absent or schema-defaulted `'unknown'`, filling `projectId` from `manifest.project` when absent, and passing `cwd` to `readOriginRemoteUrl(cwd)`. |
| `mcp/src/gateway/context.ts` | Updated `buildContext` to read `.876/project.json` via `readProjectManifest(process.cwd())`, fall back `issueProject` to `manifest.project` after Brief issue and non-empty `PROJECTS_PROJECT_ID`, pass `repoContract: repoContractFromManifest(manifestResult)` and `projectId` to `context.guidance`, and surface `Unavailable: Invalid project manifest (...)` in `project` and `docs` sections on malformed manifests. |
| `mcp/src/agent-session-tools.ts` | Updated `session.start` to read `.876/project.json` when `project`, `issue`, `parent`, and non-empty `PROJECTS_PROJECT_ID` are absent, failing explicitly with `projects/invalid-manifest` when malformed and passing `projectKey` when valid. |
| `mcp/src/docs-unit-tools.test.ts` | Added unit tests for `docs.archive`, `docs.restore`, and `docs.delete` registration, descriptions, annotations, policy, 100-ID bounds, `confirm: true` refusal, handler dispatch, and worker denial. |
| `mcp/src/gateway/workflow.test.ts` | Added `'docs.delete'` to `CONFIRM_WORKFLOWS` loop and added end-to-end `projects_workflow` test proving unconfirmed `docs.delete` is refused without network calls and `docs.archive`, `docs.restore`, and confirmed `docs.delete` POST to the Phase 3a endpoints. |
| `mcp/src/gateway/security.test.ts` | Added `'docs.delete'` to the irreversible-workflow `confirm` check. |
| `mcp/src/guidance-tools.test.ts` | Added tests for `resolveAssignmentGuidance` and `context.guidance` with valid (`current` + `projectId`), missing (`missing`), invalid (`stale`), and explicit-override inputs. |
| `mcp/src/gateway/context.test.ts` | Added tests for `projects_context` resolving `project`, `docs`, and `guidance` from `.876/project.json`, env precedence, missing-manifest `PROJECT_UNKNOWN`, and invalid-manifest `Unavailable` diagnostics. |
| `mcp/src/agent-session-tools.test.ts` | Added tests for `session.start` manifest `projectKey` resolution, parent-session skip, explicit-project bypass, missing manifest, and `projects/invalid-manifest` refusal. |
| `mcp/src/operations/registry.test.ts`, `mcp/src/tool-surface-budget.test.ts`, `mcp/src/server.test.ts`, `mcp/src/vocabulary-instructions.test.ts` | Updated operation count (229 -> 232), optional `legacy` catalog handling (preserving 100% coverage of all 229 pre-migration tools without inventing fake legacy aliases), and vocabulary assertion. |
| `mcp/src/gateway/defects.test.ts`, `mcp/src/gateway/protocol.test.ts` | Isolated `cwd` in `defects.test.ts` for the missing-project test (since `/root/projects/876-projects/.876/project.json` now exists) and added default 404 JSON response mock on `operator.fetchMock` in `protocol.test.ts` (matching `security.test.ts`) so `context.project` does not trigger unmocked GET retry sleeps. |

## Key decisions and adaptations

- **No fake legacy aliases:** Made `CatalogRecord.legacy` optional so `docs.archive`, `docs.restore`, and `docs.delete` do not invent legacy `docs_*` names (`08-mcp-items.md`: "no version fields, no aliases"). All 229 pre-migration tools in `legacy-tools.json` and `legacy-operation-map.json` remain verified 1:1.
- **`guidanceResolveInputSchema` default `'unknown'`:** Because `guidanceResolveInputSchema` defaults omitted `repoContract` to `'unknown'`, invoking `context.guidance` through the registry supplies `input.repoContract = 'unknown'`. `resolveAssignmentGuidance` treats both `undefined` and `'unknown'` as unset so `.876/project.json` resolves `repoContract: 'current'` instead of staying `'unknown'`, and applies `repoContract` after `...input`.
- **Empty `PROJECTS_PROJECT_ID` handling:** Treated whitespace/empty `PROJECTS_PROJECT_ID` as unset (`process.env.PROJECTS_PROJECT_ID?.trim() || undefined`) in `context.ts`, `agent-session-tools.ts`, and `docs.{archive,restore,delete}` so empty env vars do not shadow `.876/project.json` or pass blank project refs.
- **Dual-layer `confirm: true` on `docs.delete`:** Enforced at the `projects_workflow` gateway (`CONFIRM_WORKFLOWS`) and inside `docs.delete`'s Zod schema (`confirm: z.literal(true)`), handler, and SDK `deletePages`. When `projects_workflow` receives top-level `confirm: true` and `input.confirm` is omitted, `handleWorkflow` forwards `confirm: true` to the operation; an explicit `input.confirm: false` is never overwritten and fails validation.
- **Unmodified gateway definition text:** Kept `WORKFLOW_TOOL.description` untouched to preserve exact parity with `plans/mcp-tool-surface/guidance/tools.json` and `mcp/src/__fixtures__/tool-surface.json` (`00-shared-rules.md` prohibits editing `plans/mcp-tool-surface/**`).

## Verification

| Command | Result | Status |
|---|---|---|
| `pnpm --filter @876/projects-mcp test` | Passed (exit 0): 99 test files passed, 966 tests passed (0 failed) | observed |
| `pnpm --filter @876/projects exec vitest run src/resources/docs.test.ts src/types/docs.test.ts` | Passed (exit 0): 2 test files passed, 39 tests passed (0 failed) | observed |
| `NODE_OPTIONS=--max-old-space-size=4096 pnpm --filter @876/projects-mcp exec tsc --noEmit` | Passed (exit 0): 0 errors | observed |
| `NODE_OPTIONS=--max-old-space-size=4096 pnpm --filter @876/projects exec tsc --noEmit` | Exit 2: 1 pre-existing error in untouched `src/resources/reviews.test.ts:83`; 0 errors in touched `sdk/src/types/docs.ts`, `sdk/src/resources/docs.ts`, `sdk/src/resources/docs.test.ts` | observed |
| `pnpm --filter @876/projects-mcp exec eslint <all 21 touched mcp/src files>` | Passed (exit 0): 0 errors, 0 warnings | observed |
| `pnpm --filter @876/projects exec eslint src/types/docs.ts src/resources/docs.ts src/resources/docs.test.ts` | Passed (exit 0): 0 errors, 0 warnings | observed |
| `fleet-reap` | Passed (exit 0): no leftover sessions or processes | observed |
| `pnpm agent-tools:build` / `next build` | Not run (prohibited by `00-shared-rules.md`) | not-run |
| 876 Projects MCP tools | Not called (prohibited by `08-mcp-items.md`) | not-run |

## Notes for the orchestrator

- **`plans/mcp-tool-surface/inventory.csv`:** Intentionally left untouched per `00-shared-rules.md`. `mcp/src/operations/catalog.ts` was updated directly; if `inventory-to-catalog.mjs` is run again before `plans/mcp-tool-surface/` is deleted, add `docs.archive`, `docs.restore`, and `docs.delete` there or remove the legacy generator once `plans/mcp-tool-surface/` is cleaned up.
- **API auth policy reminder (from Phase 3a):** `apps/api/src/modules/docs/docs.archive.ts` uses `resolveApprovalActor`, which currently requires a verified human session and rejects service-only credentials with `403 projects/docs-approval-forbidden`. The MCP workflows now reach those endpoints cleanly; keep that auth boundary in mind when deciding whether automated/orchestrator MCP callers should be permitted to archive/restore/delete or remain human-session-gated.
