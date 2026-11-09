---
brief: 05a-brief-size-and-parent
status: complete
result: Brief size, parent composition, cycle validation, immutability, SDK types, and MCP tools are implemented and verified.
worker:
  harness: agy
  account: agy2
  model: gemini-3.8-flash-high
  effort: high
started: 2026-11-09T22:04:56Z
ended: 2026-11-09T22:23:00Z
attempt: 1
---

# Phase 5a report: Brief size and parent/child composition

## Outcome

Complete. Briefs now support an optional size (`small`, `medium`, `large`), an optional parent Brief ID with composition self-relation, cited parent section headings (`parentSections`), and an internal snapshot JSON field. Executions gain a `briefSnapshot` JSON field. The API validates that parent Briefs belong to the same Run, are not self-referential, do not create cycles up to depth 10, and require a parent Brief when `parentSections` are specified. Once a Brief has an execution, size, parentBriefId, and parentSections cannot be modified. `briefs_create` and `briefs_update` MCP schemas and handlers pass these fields through with updated descriptions matching guidance.

## Changes

| Path                                                                         | Change                                                                                                                                                      |
| ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/api/prisma/schema/delivery.prisma`                                     | Added `size`, `parentBriefId`, `parentSections`, and `snapshot` to `Brief` with `BriefComposition` relation and index; added `briefSnapshot` to `Execution` |
| `apps/api/prisma/migrations/20261109160000_brief_composition/migration.sql`  | Migration creating columns, size check constraint, foreign key, and index                                                                                   |
| `apps/api/src/http/errors.ts`                                                | Added `projects/brief-parent-invalid` error code (422)                                                                                                      |
| `apps/api/src/modules/delivery/delivery.schemas.ts`                          | Added `size`, `parentBriefId`, and `parentSections` to `createBriefBodySchema` and `updateBriefBodySchema` with refine constraint                           |
| `apps/api/src/modules/delivery/delivery.plan-service.ts`                     | Implemented `assertBriefParent`, validated parentSections on update, guarded immutability for size and parent fields                                        |
| `apps/api/src/modules/delivery/delivery.repository.ts`                       | Passed `size`, `parentBriefId`, and `parentSections` in `createBrief` and `updateBrief`; implemented `retrieveBriefParentChain`                             |
| `apps/api/src/modules/delivery/delivery.serializers.ts`                      | Updated `BriefRow`, `SerializedBrief`, and `serializeBrief` to serialize size, parentBriefId, and parentSections                                            |
| `sdk/src/types.ts`                                                           | Imported `briefSizeSchema`; updated `briefSchema`, `CreateBriefInput`, and `UpdateBriefInput` with `size`, `parentBriefId`, and `parentSections`            |
| `mcp/src/schemas.ts`                                                         | Added `size`, `parentBriefId`, and `parentSections` parameters with exact descriptions to `briefsCreateSchema` and `briefsUpdateSchema`                     |
| `mcp/src/tool-definitions.ts`                                                | Replaced descriptions for `briefs_create` and `briefs_update` with exact text from `guidance/tools.md`                                                      |
| `apps/api/src/modules/delivery/__tests__/delivery.brief-composition.test.ts` | Added 11 tests covering creation, cycle detection, run scoping, validation error on missing parent, and immutability                                        |
| `apps/api/src/modules/delivery/__tests__/delivery.brief-repository.test.ts`  | Added 4 tests for `retrieveBriefParentChain` testing upward traversal, loop protection, and depth capping                                                   |
| `sdk/src/types.test.ts`                                                      | Added test verifying `briefSchema` parsing with size, parent composition, and defaults                                                                      |
| `mcp/src/handlers.delivery.test.ts`                                          | Updated `mockBrief` fixture and added tests for passthrough parameters and tool/schema descriptions matching `tools.md`                                     |

## Contracts added or changed

- Database: `projects_briefs` columns `size` (text), `parent_brief_id` (text), `parent_sections` (text[]), `snapshot` (jsonb); check constraint `projects_briefs_size_check`; foreign key `projects_briefs_parent_brief_id_fkey`; index `projects_briefs_tenant_id_parent_brief_id_idx`. `projects_executions` column `brief_snapshot` (jsonb).
- API Errors: `projects/brief-parent-invalid` (422, "The parent Brief must belong to the same Run and cannot be this Brief or one of its children.").
- API Schemas: `createBriefBodySchema` and `updateBriefBodySchema` accept `size`, `parentBriefId`, `parentSections`.
- SDK: `briefSchema` outputs `size: 'small' | 'medium' | 'large' | null`, `parentBriefId: string | null`, `parentSections: string[]`. `CreateBriefInput` and `UpdateBriefInput` accept the three fields.
- MCP Tools: `briefs_create` and `briefs_update` accept `size`, `parentBriefId`, `parentSections` with exact guidance descriptions.

## Decisions taken and deviations

- `parentSections` stores headings (text exactly as written in the parent), not block IDs: Brief bodies are Markdown, not RichDoc. This refines D07 for Markdown Briefs.
- `briefSizeSchema` imported directly into `sdk/src/types.ts` from `./preferences/catalog.js` as there are no circular dependencies.
- `retrieveBriefParentChain` checks if `chain.includes(parentBriefId)` before pushing to avoid duplicate IDs in cycle scenarios.

## Verification

| Command                                                                                                                                                                              | Result                                        | Observed / not run / could not run here |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------- | --------------------------------------- |
| `pnpm --filter @876/projects-api generate`                                                                                                                                           | Generated Prisma Client in 7.51s, exit code 0 | Observed                                |
| `pnpm --filter @876/projects-api exec vitest run src/modules/delivery/__tests__/delivery.brief-composition.test.ts src/modules/delivery/__tests__/delivery.brief-repository.test.ts` | 2 files, 15 tests passed                      | Observed                                |
| `pnpm --filter @876/projects-api exec vitest run src/modules/delivery/__tests__/delivery.plan-overlap.test.ts`                                                                       | 1 file, 6 tests passed                        | Observed                                |
| `pnpm --filter @876/projects exec vitest run src/types.test.ts`                                                                                                                      | 1 file, 27 tests passed                       | Observed                                |
| `pnpm --filter @876/projects-mcp exec vitest run src/handlers.delivery.test.ts`                                                                                                      | 1 file, 48 tests passed                       | Observed                                |
| `cd /root/projects/876-projects/mcp && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit`                                                      | Clean exit code 0                             | Observed                                |
| `pnpm exec prettier --write <changed files>`                                                                                                                                         | Formatted cleanly                             | Observed                                |
| `pnpm exec eslint <changed files>`                                                                                                                                                   | 0 errors                                      | Observed                                |
| SDK typecheck                                                                                                                                                                        | types not checked on this host (per rule 4)   | not run (host limits)                   |
| API typecheck                                                                                                                                                                        | types not checked on this host (per rule 4)   | not run (host limits)                   |

## Out-of-scope edits

none

## Not done

none

## Notes for the orchestrator

- `retrieveBriefParentChain(tenantId, briefId, maxDepth = 10)` in `delivery.repository.ts` is available for Phase 05b / 05c.
- Phase 05b can now populate `Brief.snapshot` and copy it to `Execution.briefSnapshot` on attempt join.
- D07 refinement: `parentSections` stores section headings as strings, not block IDs.

## Orchestrator review (attempt 1)

Verdict: accepted with fixes
### Findings
F01 — circular import `definitions.ts` ↔ `catalog.ts` in the SDK (found through two failing `guidance_resolve` tests; recorded as worker finding F02 in `05a-09c-test-fixes-notes.md`) · major · regression · cause: implementation (01b/06a). Fixed by the orchestrator: `preferenceDefinitions` and `findPreferenceDefinition` moved into `catalog.ts`; `definitions.ts` no longer imports the catalog.
F02 — tool count test not updated (`code_attribution_get`, 56 agent tools) · minor · cause: implementation. Fixed by agy3 (Sonnet low).
Checks: `vitest run` (mcp) — 75 files, 721 passed — observed; `tsc --noEmit` (mcp) — clean — observed; `vitest run src/modules/delivery` (api) — 54 files, 699 passed, 106 skipped — observed; `vitest run src/preferences` (sdk) — 30 passed — observed; `vitest run src/modules/preferences src/extensions` (api) — 41 passed — observed
