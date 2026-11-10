---
brief: 05c-brief-context-builder
status: complete
result: Extended brief_context with size, parent section excerpts, shared rules, pinned binding decisions, dependency report notes, settings, §12 Markdown blocks, and derived phase progress counts.
worker:
  harness: agy
  account: agy3
  model: gemini-4-argon-high
  effort: high
started: 2026-11-09T23:20:17Z
ended: 2026-11-09T23:37:00Z
attempt: 1
---

# Phase 5c report: Brief Context Builder and phase progress

## Outcome

Complete. `extractSections` is exported from `@876/projects/guidance` (`sdk/src/guidance/contracts.ts`) and matches Markdown headings by normalized equality while preserving nested sub-headings until the next heading of the same or higher level. `briefContextSchema` (`sdk/src/types.ts`) and `getBriefContext` (`apps/api/src/modules/delivery/delivery.context-service.ts`) now populate `size`, `parent`, `sharedRules`, `bindingDecisions`, `dependencyNotes` and `settings`, and append the non-empty §12 Markdown blocks before the model-guidance block. Both phase serializers (`buildBriefPhaseContext` in `delivery.phase-context.ts` and `serializePhase` / `listPhases` / `retrievePhase` in `plan-phases.service.ts`) and `planPhaseSchema` (`sdk/src/plan-phases.ts`) now include `progress: { briefs, completed, failed, open }`.

## Changes

| Path                                                                       | Change                                                                                                                                                                                          |
| -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sdk/src/guidance/contracts.ts`                                            | Exported `extractSections(markdown, headingNames)` reusing `normalize` and `headings`.                                                                                                          |
| `sdk/src/guidance/contracts.test.ts`                                       | Added unit test for `extractSections` covering found sections, missing sections (`null`), and nested headings.                                                                                  |
| `sdk/src/types.ts`                                                         | Added `size`, `parent`, `sharedRules`, `bindingDecisions`, `dependencyNotes`, and `settings` to `briefContextSchema`.                                                                           |
| `sdk/src/plan-phases.ts`                                                   | Added `planPhaseProgressSchema` (`PlanPhaseProgress`) and optional `progress` on `planPhaseSchema`.                                                                                             |
| `sdk/src/plan-phases.test.ts`                                              | Added unit tests for `planPhaseSchema` with and without `progress`.                                                                                                                             |
| `apps/api/src/modules/delivery/delivery.context-service.ts`                | Extended `BriefContextPayload` and `getBriefContext` to compute `size`, `parent`, `sharedRules`, `bindingDecisions`, `dependencyNotes`, `settings`, `settingsLineFor`, and §12 Markdown blocks. |
| `apps/api/src/modules/delivery/delivery.phase-context.ts`                  | Added `PhaseProgress`, `countPhaseProgress`, and `progress` on `BriefPhaseContext` in `buildBriefPhaseContext`.                                                                                 |
| `apps/api/src/modules/plans/plan-phases.service.ts`                        | Added `progress` to `SerializedPlanPhase` and `serializePhase`, loading status counts via `prisma.brief.groupBy` per phase list.                                                                |
| `apps/api/src/modules/delivery/__tests__/delivery.brief-context.test.ts`   | Added tests for child Brief context payload and §12 Markdown blocks, plus missing parent section handling.                                                                                      |
| `apps/api/src/modules/delivery/__tests__/delivery.takeover.test.ts`        | Added phase progress assertion and test with completed, failed, running, and superseded Briefs.                                                                                                 |
| `apps/api/src/modules/plans/plan-phases.service.test.ts`                   | Added phase progress test for `listPhases` with completed, failed, running, and superseded Briefs.                                                                                              |
| `apps/api/src/modules/delivery/__tests__/delivery.brief-snapshots.test.ts` | Updated `agentPreferences` mock to survive `vi.resetAllMocks()` when `getBriefContext` runs without a snapshot.                                                                                 |

## Contracts added or changed

- `@876/projects/guidance`: `extractSections(markdown: string, headingNames: readonly string[]): { heading: string; text: string | null }[]`
- `@876/projects` (`briefContextSchema` / `BriefContextPayload`):
  - `size?: 'small' | 'medium' | 'large' | null`
  - `parent?: { id: string; key: string; title: string; sections: { heading: string; text: string | null }[] } | null`
  - `sharedRules?: string | null`
  - `bindingDecisions?: { id: string; displayId: string | null; title: string; revision: number; text: string; supersededBy: { id: string; displayId: string | null } | null }[]`
  - `dependencyNotes?: { briefKey: string; heading: string; text: string }[]`
  - `settings?: ResolvedPreference[]`
- `@876/projects` (`planPhaseSchema` / `planPhaseProgressSchema`, `BriefPhaseContext`, `SerializedPlanPhase`):
  - `progress?: { briefs: number; completed: number; failed: number; open: number }`

## Decisions taken and deviations

- Dependency direction in `dependencyNotes`: followed existing `formatBrief` (`sdk/src/delivery-brief.ts`) and `delivery.plan-import.ts` semantics where `{ fromType: 'brief', fromId: A, toType: 'brief', toId: B }` means Brief `A` depends on Brief `B`, so `dependencyNotes` inspects `toId` for edges with `fromId === briefRow.id`.
- Phase `progress.briefs`: counts all Briefs belonging to the phase (including `superseded`), while `open` counts every status except `completed`, `failed`, and `superseded`.

## Verification

| Command                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Result                                                                                                                           | Observed / not run / could not run here |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| `pnpm --filter @876/projects exec vitest run src/guidance/contracts.test.ts src/plan-phases`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Passed (2 files, 15 tests)                                                                                                       | Observed                                |
| `pnpm --filter @876/projects-api exec vitest run src/modules/delivery/__tests__/delivery.brief-context.test.ts src/modules/delivery/__tests__/delivery.takeover.test.ts src/modules/plans/plan-phases.service.test.ts src/modules/delivery/__tests__/delivery.brief-snapshots.test.ts`                                                                                                                                                                                                                                                                                                                         | Passed (4 files, 35 tests)                                                                                                       | Observed                                |
| `pnpm exec prettier --write sdk/src/guidance/contracts.ts sdk/src/guidance/contracts.test.ts sdk/src/types.ts sdk/src/plan-phases.ts sdk/src/plan-phases.test.ts apps/api/src/modules/delivery/delivery.context-service.ts apps/api/src/modules/delivery/delivery.phase-context.ts apps/api/src/modules/plans/plan-phases.service.ts apps/api/src/modules/delivery/__tests__/delivery.brief-context.test.ts apps/api/src/modules/delivery/__tests__/delivery.takeover.test.ts apps/api/src/modules/plans/plan-phases.service.test.ts apps/api/src/modules/delivery/__tests__/delivery.brief-snapshots.test.ts` | Exited 0                                                                                                                         | Observed                                |
| `pnpm exec eslint sdk/src/guidance/contracts.ts sdk/src/guidance/contracts.test.ts sdk/src/types.ts sdk/src/plan-phases.ts sdk/src/plan-phases.test.ts apps/api/src/modules/delivery/delivery.context-service.ts apps/api/src/modules/delivery/delivery.phase-context.ts apps/api/src/modules/plans/plan-phases.service.ts apps/api/src/modules/delivery/__tests__/delivery.brief-context.test.ts apps/api/src/modules/delivery/__tests__/delivery.takeover.test.ts apps/api/src/modules/plans/plan-phases.service.test.ts apps/api/src/modules/delivery/__tests__/delivery.brief-snapshots.test.ts`           | Exited 0 (0 warnings/errors)                                                                                                     | Observed                                |
| `tsc --noEmit` (`sdk`, `apps/api`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Types not checked on this host per shared rules §4; manually reviewed changes for null/undefined, BigInt/number, and async/await | Not run (host memory rule)              |

## Out-of-scope edits

- `apps/api/src/modules/delivery/__tests__/delivery.brief-snapshots.test.ts`: changed `agentPreferences: vi.fn().mockResolvedValue([])` to `agentPreferences: async () => []` so `vi.resetAllMocks()` in `beforeEach` does not clear the return value when `getBriefContext` resolves fallback settings on a Brief without a snapshot.

## Not done

none

## Notes for the orchestrator

- `extractSections` is exported from `sdk/src/guidance/contracts.ts` and re-exported through `@876/projects/guidance`.
- `countPhaseProgress` is exported from `apps/api/src/modules/delivery/delivery.phase-context.ts` and reused by `apps/api/src/modules/plans/plan-phases.service.ts`.

## Orchestrator review

Accepted (attempt 1). SDK, API guidance and delivery, and MCP suites pass (observed); MCP typecheck clean.
