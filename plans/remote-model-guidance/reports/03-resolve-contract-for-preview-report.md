# Phase 03 — Resolve Contract for Preview Report

|                |                                                                                                                                           |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| **Phase**      | 03 — Resolve contract for Console preview                                                                                                 |
| **Status**     | Completed (Uncommitted per instructions)                                                                                                  |
| **Date**       | 2026-11-10                                                                                                                                |
| **Branch**     | `feature/remote-model-guidance` (shared worktree with Phase 02)                                                                           |
| **Base / HEAD**| `51b6fa0cdbf3b96c46a3c1f2c0b3a09b5c9716ec` (monorepo will pin the commit SHA created upon commit/merge by coordinator)                  |
| **Principle**  | Extend existing Guidance system without second catalog, second service, or table changes.                                                 |

---

## 1. Summary of Changes

Phase 03 exposes everything the Console preview needs from the existing `guidance.resolve` and `detail` pathways without new tables or breaking contract changes:

1. **`matchedBy` Overlap Tracking (G6):**
   - Added `matchedBy: ModelMatch[]` (where `ModelMatch = 'developer' | 'family' | 'model'`) to `resolvedGuidanceSchema`.
   - `sdk/src/guidance/resolver.ts` computes `modelGuideMatches` to capture all matching selector levels broad-to-specific (`developer`, `family`, `model`), while keeping `modelMatch` as the most specific matching level used for precedence ordering.
   - Artifacts appear once in the resolved items even when matching multiple selectors.

2. **Per-Model Identity Surfacing (G5):**
   - Added `guidanceResolvedModelSchema` and `model: GuidanceResolvedModel | null` to `guidanceResolveResultSchema`.
   - Surfaced `{ requested, modelKey, modelFamily, modelDeveloper, resolved: boolean }` for single-model resolve calls (e.g. `input.model` or caller execution).
   - Unresolved models emit warning `{ code: 'MODEL_UNRESOLVED', message: 'Model <requested> is not in the AI catalog...' }` without inventing developer attribution.
   - Confirming `guidance.resolve` accepts `model`, `harnessKey`, `role`, `workIntent`, `channel`, `targets[]` without `executionId` and does not record exposures without an execution.

3. **Published Revision Body Read by ID (G8):**
   - Added minimal operator-authorized endpoints:
     - `GET /guidance-admin/revisions/:revisionId`
     - `GET /guidance-admin/:slug/revisions/:revisionId`
     - `GET /guidance/:slug?revisionId=<revisionId>`
   - `guidance.repository.ts` gains `retrieveRevisionById(organizationId, revisionId)`.
   - `guidance.service.ts` gains `retrieveRevision(organizationId, revisionId, slug?)` verifying tenant boundary and draft integrity.
   - `sdk/src/resources/guidance.ts` gains `client.guidanceAdmin.revision(org, revisionId, slug?)` and `client.guidance.retrieve` supports `revisionId`.

4. **Draft Integrity:**
   - Saved-unpublished revisions are strictly excluded from both `stable` and `canary` channels during resolution.
   - `retrieveRevision` and `retrieve` verify `wasPublished(artifact.id, revision.id)`, refusing unpublished drafts with `projects/guidance-not-found`.

5. **Exact Developer Matching (D5):**
   - Developer keys in `modelDevelopers` are documented as lower-case catalog developer IDs.
   - Exact case-sensitive string matching is preserved.

6. **Public SDK Exports:**
   - Re-exported all new schemas and types from `@876/projects` and `@876/projects/guidance`.

---

## 2. Final TypeScript Shapes

### `sdk/src/types/guidance.ts`

```typescript
export const modelMatchSchema = z.enum(['developer', 'family', 'model'])
export type ModelMatch = z.infer<typeof modelMatchSchema>

export const resolvedGuidanceSchema = z
  .object({
    slug: z.string(),
    name: z.string(),
    description: z.string().default(''),
    kind: guidanceKindSchema,
    modelMatch: modelMatchSchema.optional(),
    matchedBy: z.array(modelMatchSchema).optional(),
    guidanceId: z.string(),
    revisionId: z.string(),
    revision: z.number(),
    digest: z.string(),
    enforcement: guidanceEnforcementSchema,
    card: guidanceResponseCardSchema,
    scopeType: guidanceScopeTypeSchema.default('system'),
    scopeId: z.string().nullable().default(null),
    locked: z.boolean().default(false),
    sourceMode: guidanceSourceModeSchema.default('projects'),
    sourcePath: z.string().nullable().default(null),
    source: z.string().optional(),
    trustTier: guidanceScopeTypeSchema.default('system'),
    fetchWith: z.literal('guidance_get'),
  })
  .loose()
export type ResolvedGuidance = z.infer<typeof resolvedGuidanceSchema>

export const guidanceResolvedModelSchema = z
  .object({
    requested: z.string().nullable(),
    modelKey: z.string().nullable(),
    modelFamily: z.string().nullable(),
    modelDeveloper: z.string().nullable(),
    resolved: z.boolean(),
  })
  .loose()
export type GuidanceResolvedModel = z.infer<typeof guidanceResolvedModelSchema>

export const guidanceTargetResultSchema = z.object({
  input: z.object({
    harness: z.string().optional(),
    model: z.string().optional(),
  }),
  resolved: z
    .object({
      harnessKey: z.string().nullable(),
      modelKey: z.string().nullable(),
      modelFamily: z.string().nullable(),
    })
    .nullable(),
  guidance: z.array(resolvedGuidanceSchema),
})
export type GuidanceTargetResult = z.infer<typeof guidanceTargetResultSchema>

export const guidanceResolveResultSchema = z
  .object({
    compliance: z
      .object({
        tasks: z.enum(['present', 'missing', 'unknown']),
        evidence: z.enum(['ready', 'pending', 'unknown']),
      })
      .loose()
      .default({ tasks: 'unknown', evidence: 'unknown' }),
    required: z.array(resolvedGuidanceSchema),
    recommended: z.array(resolvedGuidanceSchema),
    optional: z.array(resolvedGuidanceSchema),
    coreVersion: z.number(),
    repoContract: guidanceResolveInputSchema.shape.repoContract,
    harnessUnknown: z.boolean(),
    stale: z.boolean(),
    guidanceDegraded: z.boolean(),
    resolutionVersion: z.string(),
    version: z.number().int().nonnegative().default(0),
    warnings: z.array(
      z.object({ code: z.string(), message: z.string() }).loose()
    ),
    preferences: z.array(resolvedPreferenceSchema).default([]),
    model: guidanceResolvedModelSchema.nullable().optional(),
    targets: z.array(guidanceTargetResultSchema).default([]),
  })
  .loose()
export type GuidanceResolveResult = z.infer<typeof guidanceResolveResultSchema>
```

### Resolver Exports (`sdk/src/guidance/resolver.ts`)

```typescript
export function modelGuideMatches(
  a: {
    models: readonly string[]
    modelFamilies: readonly string[]
    modelDevelopers: readonly string[]
  },
  identity: GuidanceModelIdentity
): ModelMatch[]

export function modelGuideMatch(
  a: {
    models: readonly string[]
    modelFamilies: readonly string[]
    modelDevelopers: readonly string[]
  },
  identity: GuidanceModelIdentity
): ModelMatch | null
```

### SDK Admin Resource (`sdk/src/resources/guidance.ts`)

```typescript
// On client.guidanceAdmin:
revision(org: string, revisionId: string, slug?: string): Promise<{
  data: {
    artifact: GuidanceArtifact
    revision: GuidanceRevision
  }
  error: ProjectsError | null
}>
```

---

## 3. Files Changed

| File | Nature of Changes |
| ---- | ----------------- |
| `sdk/src/types/guidance.ts` | Added `modelMatchSchema`, `ModelMatch`, `guidanceResolvedModelSchema`, `GuidanceResolvedModel`, `matchedBy` on `resolvedGuidanceSchema`, and `model` on `guidanceResolveResultSchema`. |
| `sdk/src/guidance/resolver.ts` | Added `modelGuideMatches`, populated `matchedBy` on resolved items, populated `result.model` per-model identity, added Decision D5 documentation. |
| `sdk/src/guidance/resolver.test.ts` | Added unit tests 15–19 verifying match-any, `matchedBy` overlap, multi-model keys, canary vs stable selection, draft/retired exclusion, and identity shape. |
| `sdk/src/resources/guidance.ts` | Added `revisionId?: string` to `retrieve()`, added `client.guidanceAdmin.revision()` for published revision lookup. |
| `sdk/src/index.ts` | Exported `ModelMatch`, `GuidanceResolvedModel`, `ResolvedGuidance`, `GuidanceResolveResult`, and schemas directly from the SDK root. |
| `apps/api/src/modules/guidance/guidance.repository.ts` | Added `retrieveRevisionById(organizationId, revisionId)`. |
| `apps/api/src/modules/guidance/guidance.service.ts` | Added `retrieveRevision`, populated `result.model`, emitted `MODEL_UNRESOLVED` warning on uncataloged caller model. Left `modelGuidanceForExecution` and `delivery` module untouched. |
| `apps/api/src/modules/guidance/guidance.controller.ts` | Added `revision` controller handler, enforced `authorizeGuidanceRead` on `resolve` and `revision` while allowing worker session tokens. |
| `apps/api/src/modules/guidance/guidance.routes.ts` | Registered `GET /guidance-admin/revisions/:revisionId` and `GET /guidance-admin/:slug/revisions/:revisionId`. |
| `apps/api/src/modules/guidance/guidance.model-guidance.test.ts` | Tested single-model identity exposure, unknown model warning, and `retrieveRevision` published draft integrity. |
| `apps/api/src/modules/guidance/guidance.permissions.test.ts` | Tested operator-authorized preview returning identity + warning, refusal of unauthorized operator, and revision read permissions. |

---

## 4. Verification and Checks Executed

| Command | Result | Status | Notes |
| ------- | ------ | ------ | ----- |
| `pnpm --filter @876/projects exec vitest run src/guidance/resolver.test.ts` | 36 passed in 546ms | **OBSERVED** | All 36 resolver tests passed |
| `pnpm --filter @876/projects-api exec vitest run src/modules/guidance/guidance.permissions.test.ts src/modules/guidance/guidance.model-guidance.test.ts` | 28 passed in 14.76s | **OBSERVED** | 10 permissions + 18 model guidance tests passed |
| `pnpm --filter @876/projects-mcp exec vitest run src/guidance-tools.test.ts` | 11 passed in 7.46s | **OBSERVED** | All 11 MCP tests passed |
| `pnpm --filter @876/projects-api exec vitest run src/modules/delivery/__tests__/delivery.brief-context.test.ts` | 21 passed in 8.67s | **OBSERVED** | Concurrent Phase 02 tests passing alongside Phase 03 edits |
| `NODE_OPTIONS=--max-old-space-size=2400 pnpm --filter @876/projects-mcp typecheck` | Exit code 0 (clean) | **OBSERVED** | MCP typechecks with zero errors |
| `NODE_OPTIONS=--max-old-space-size=2400 pnpm --filter @876/agent-runtime typecheck` | Exit code 0 (clean) | **OBSERVED** | CLI typechecks with zero errors |
| `nc -z 127.0.0.1 55438` | Port open | **OBSERVED** | Loopback container active |
| `pnpm exec prettier --write <touched-files>` | Formatted cleanly | **OBSERVED** | Formatted only the 11 modified files |
| Full-repo `tsc --noEmit` | OOM risk | **NOT RUN** | Forbidden by shared rule 9 |
| Next.js build (`next build`) | Out of scope | **NOT RUN** | Forbidden by shared rule 9 |

---

## 5. Monorepo Pin Advance Instructions for Phase 04

The monorepo currently pins SDK at commit `e4a1e112cf68bc2d89502f0e3e8572e7e454b42e`.
Once Phase 02 and Phase 03 are merged/committed on `feature/remote-model-guidance`, Phase 04 will pin the resulting commit SHA in `/root/projects/876/projects/pin.json` and unpack the updated SDK contracts to enable Console model targeting and preview.
