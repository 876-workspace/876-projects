---
brief: 05b-brief-snapshots
status: complete
result: Briefs snapshot authoring preferences and decision revisions on creation/update, executions inherit and populate delivered guidance, and brief_context returns the snapshot.
worker:
  harness: agy
  account: agy2
  model: gemini-3.8-flash-high
  effort: high
started: 2026-11-09T22:40:56Z
ended: 2026-11-09T23:14:00Z
attempt: 1
---

# Phase 5b report: Brief and Execution snapshots

## Outcome

Complete. Briefs now take a snapshot of authoring preferences (`writing.style`, `briefs.detailLevel`, `reports.style`, `delegation.briefSizeLimits`) and referenced/accepted phase Decision revisions upon creation and update (when no executions exist). When an Execution is created during `joinBriefAttempt`, it inherits `briefSnapshot` from the Brief and captures `deliveredGuidance` with harness and model guidance revisions (or an empty array if unavailable). `getBriefContext` includes the brief snapshot in its returned context payload. Immutability rules prevent re-taking snapshots once a Brief has an Execution.

## Changes

| Path                                                                         | Change                                                                                                                                                  |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/api/src/modules/preferences/index.ts`                                  | Exported `resolveForProject` from preferences module                                                                                                    |
| `sdk/src/types.ts`                                                           | Added `briefSnapshotSchema`, `BriefSnapshot`, `briefContextSchema.snapshot`, exported `ResolvedPreference` / `resolvedPreferenceSchema`                 |
| `sdk/src/index.ts`                                                           | Exported `briefSnapshotSchema`, `BriefSnapshot`                                                                                                         |
| `apps/api/src/modules/delivery/delivery.brief-snapshot.ts`                   | Implemented `takeBriefSnapshot` and `deliveredGuidance` functions with error resilience                                                                 |
| `apps/api/src/modules/delivery/delivery.repository.ts`                       | Added snapshot parameter to `updateBrief`, `briefSnapshot` parameter to `createExecution`, and `updateExecutionSnapshot`                                |
| `apps/api/src/modules/delivery/delivery.plan-service.ts`                     | Integrated `takeBriefSnapshot` in `createBrief` (after mention sync) and in `updateBrief` (when `countBriefExecutions === 0`)                           |
| `apps/api/src/modules/delivery/delivery.execution-service.ts`                | Handled snapshot copying in `joinBriefAttempt` on execution creation and enriched execution snapshot with `deliveredGuidance`                           |
| `apps/api/src/modules/delivery/delivery.context-service.ts`                  | Exported `workIntentByBriefKind`, added snapshot parsing to `BriefContextPayload` in `getBriefContext`                                                  |
| `apps/api/src/modules/delivery/__tests__/delivery.brief-snapshots.test.ts`   | Added 4 unit tests covering `takeBriefSnapshot`, snapshot create/update lifecycle, execution join inheritance with guidance, and brief context delivery |
| `apps/api/src/modules/delivery/__tests__/delivery.brief-composition.test.ts` | Updated mock implementations for `countBriefExecutions` and `updateBrief` to maintain snapshot state                                                    |

## Contracts added or changed

- SDK: `briefSnapshotSchema` (`takenAt`, `preferences`, `decisions`, `guidance`), `BriefSnapshot` type, `briefContextSchema.snapshot` (`briefSnapshotSchema.nullable().optional()`).
- Delivery Service: `takeBriefSnapshot(organizationId, tenantId, brief, projectId): Promise<BriefSnapshot>`, `deliveredGuidance(organizationId, executionId): Promise<BriefSnapshot['guidance']>`.
- Preferences Service: `resolveForProject(organizationId, projectId, keys): Promise<ResolvedPreference[]>`.
- Delivery Context: `BriefContextPayload.snapshot: BriefSnapshot | null`.

## Decisions taken and deviations

- `workIntentByBriefKind`: Reused from `delivery.context-service.ts` instead of duplicating it in `delivery.brief-snapshot.ts`, ensuring consistency across context generation and delivered guidance resolution.
- `updateBrief`: Checks `countBriefExecutions(tenantId, existing.id) === 0` before re-taking snapshot. If a brief already has an execution, snapshot is preserved unchanged.
- `takeBriefSnapshot` and `deliveredGuidance`: Wrapped in try/catch blocks to ensure they never throw, returning empty fallbacks as specified by the brief.

## Verification

| Command                                                                                                                                                                                                                                           | Result                        | Observed / not run / could not run here |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- | --------------------------------------- |
| `pnpm --filter @876/projects exec vitest run src/types`                                                                                                                                                                                           | 5 test files, 69 tests passed | Observed                                |
| `pnpm --filter @876/projects-api exec vitest run src/modules/delivery/__tests__/delivery.brief-snapshots.test.ts src/modules/delivery/__tests__/delivery.brief-composition.test.ts src/modules/delivery/__tests__/delivery.brief-context.test.ts` | 3 test files, 28 tests passed | Observed                                |
| `cd /root/projects/876-projects/mcp && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit`                                                                                                                   | Exit code 0                   | Observed                                |
| `pnpm check:instructions`                                                                                                                                                                                                                         | Instruction hygiene passed    | Observed                                |
| `pnpm exec prettier -c <files>`                                                                                                                                                                                                                   | Formatting passed             | Observed                                |
| `pnpm exec eslint <files>`                                                                                                                                                                                                                        | 0 errors                      | Observed                                |

## Out-of-scope edits

none

## Not done

none

## Notes for the orchestrator

- Phase 5c (rendering the snapshot in brief context / instructions) can access `brief.snapshot` and `briefContextSchema.snapshot`.
- When tests construct mock `ResolvedPreference` objects, ensure `source` matches the schema enum (`default`, `organization`, `team`, `project`, `user`, `edition`) rather than unlisted strings like `system`, otherwise `.catch(null)` will fallback to null.

## Orchestrator review

Accepted (attempt 1) after one orchestrator fix: `delivery.plan-overlap.test.ts` mocks lacked `countBriefExecutions` and the snapshot module; added. API delivery suite 723 passed, SDK `src/types` 69 passed (observed).
