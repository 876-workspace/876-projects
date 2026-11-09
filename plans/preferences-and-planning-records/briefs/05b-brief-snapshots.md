# Phase 5b: Brief and Execution snapshots

Size: S. Worker: Gemini (agy2). Parent: `briefs/05-briefs-and-context.md`, section "Snapshots (05b)". Depends on 05a (accepted).

## Goal

A Brief records the settings and Decision revisions that were in force when it was written. The Execution that runs it keeps a copy, so later admin edits never change a running worker's contract. Proven by the API tests below.

## Context

- `Brief.snapshot Json?` and `Execution.briefSnapshot Json?` (05a).
- `createBrief` and `updateBrief` (`delivery.plan-service.ts`), `joinBriefAttempt` (`delivery.execution-service.ts` ~1240). Find the branch where it **creates** a new Execution versus reusing one.
- Preferences: `preferenceDefinitions`, `resolvePreference` (`@876/projects/preferences`); API repository `listValues(organizationId, keys, { excludeUserIdsOtherThan: null })` and `leadTeamId` in `apps/api/src/modules/preferences/preferences.repository.ts` (01c). Export from `apps/api/src/modules/preferences/index.ts` a new function `resolveForProject(organizationId, projectId, keys)` (step 1) rather than importing the repository from delivery.
- Decisions: `listReferencesToTarget(tenantId, 'brief', briefId)` (04c), `listDecisionsByScope(tenantId, { phaseId })`, `currentRevision`, and `serializeDecision` (`displayId`).
- `getBriefContext` (`delivery.context-service.ts`). It returns `brief: serializedBrief`; add `snapshot` to the payload here (05c reads it).

## Scope

You may change only: `apps/api/src/modules/preferences/preferences.service.ts` and `index.ts` (one export), `apps/api/src/modules/delivery/delivery.brief-snapshot.ts` (new), `delivery.plan-service.ts` (`createBrief`, `updateBrief`), `delivery.execution-service.ts` (`joinBriefAttempt`), `delivery.repository.ts` (if a field must be passed through), `delivery.context-service.ts` (payload only), `sdk/src/types.ts` (`briefSnapshotSchema` and `briefContextSchema.snapshot`), and tests.

## Steps

1. `preferences.service.ts`: export `resolveForProject(organizationId: string, projectId: string, keys: readonly string[]): Promise<ResolvedPreference[]>`. It resolves the given keys with the lead team and no user, never throws, and returns `[]` on error. Export it from the module index.
2. SDK:

```ts
export const briefSnapshotSchema = z.object({
  takenAt: z.number(),
  preferences: z.array(resolvedPreferenceSchema),
  decisions: z.array(z.object({ id: z.string(), displayId: z.string().nullable(), revision: z.number().int() })),
  /** Guidance revisions delivered to the Execution when it joined (D20 follow-up: lets quality be compared before and after a guidance change). Empty on the Brief snapshot, filled on the Execution copy. */
  guidance: z.array(z.object({ slug: z.string(), revisionId: z.string(), kind: z.string() })).default([]),
})
export type BriefSnapshot = z.infer<typeof briefSnapshotSchema>
```

   Add `snapshot: briefSnapshotSchema.nullable().optional()` to `briefContextSchema`.
3. `delivery.brief-snapshot.ts`: export `takeBriefSnapshot(organizationId, tenantId, brief: { id: string; phaseId: string | null }, projectId: string): Promise<BriefSnapshot>`.
   - `preferences` = `resolveForProject(organizationId, projectId, ['writing.style', 'briefs.detailLevel', 'reports.style', 'delegation.briefSizeLimits'])`.
   - `decisions` = the union, by id, of the Decisions referenced by the Brief (`listReferencesToTarget(tenantId, 'brief', brief.id)`; load each Decision) and the `accepted` Decisions of `brief.phaseId` (`listDecisionsByScope(tenantId, { phaseId })`, when set). Each as `{ id, displayId, revision: currentRevision }`, ordered by `displayId`.
   - `takenAt` = now in seconds.
   - Never throws: on any error, return `{ takenAt, preferences: [], decisions: [] }`.
4. In `createBrief`: after the Brief is created **and** after the 04c mention sync ran (references exist), take the snapshot and store it with `repository.updateBrief`. In `updateBrief`: when the Brief has no Execution, re-take it after the update and the mention sync.
5. In `joinBriefAttempt`: when it creates a new Execution, set `briefSnapshot` from `brief.snapshot` (null when absent), either in the same create call (pass it through the repository) or in an update right after. Then fill `guidance` on that Execution copy: `deliveredGuidance(organizationId, executionId)` (new, in `delivery.brief-snapshot.ts`) resolves the harness and model guidance that applies to the Execution through the same guidance functions `brief_context` uses (`modelGuidanceForExecution` from 02b and the harness-guide resolution), returns `{ slug, revisionId, kind }[]`, never throws and returns `[]` on error or when model guidance is unavailable (Community).
6. In `getBriefContext`: add `snapshot: briefRow.snapshot ? briefSnapshotSchema.catch(null).parse(briefRow.snapshot) : null` to the payload.

## Tests to write

1. `takeBriefSnapshot` lists a referenced Decision and an accepted phase Decision at their revisions, skips a proposed phase Decision, includes the four preference keys, and returns empty arrays on a repository error.
2. Create stores a snapshot. Update without an Execution re-takes it. Update with an Execution does not, because the immutability rule rejects instruction edits and status changes do not re-snapshot.
3. A join that creates an Execution copies the snapshot and fills `guidance` with the delivered harness and model guidance revisions (an empty list when none apply or the capability is off). A join that reuses an Execution does not touch it.
4. Brief context returns the snapshot.

## Done when

- `pnpm --filter @876/projects-api exec vitest run <touched tests>` passes. Observed.
- `pnpm --filter @876/projects exec vitest run src/types` passes. Observed.

## Not in this brief

Rendering the snapshot (05c). UI badge for superseded pins (Phase 12).

## Report

`plans/preferences-and-planning-records/reports/05b-brief-snapshots-report.md`.
