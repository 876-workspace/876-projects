# Phase 2: Model guidance (Cloud capability)

Size: M (child briefs 02a–02c). Wave 1. Depends on nothing; 02c follows 01d in the same MCP files.

## Goal

In Projects Cloud, guidance can target specific AI models or model families, and it reaches the right agent automatically: the caller at startup, the orchestrator for each planned delegation target, and the worker in `brief_context`. In Projects Community the feature does not exist: it is refused on write and never resolved.

## Context (verified 2026-11-09)

- `RuntimeCapabilities` (`sdk/src/delivery-capabilities.ts`): `{ transcriptUpload, remoteContinue, cloudRunners, traceRetentionDays }`. It is resolved by `providers.runtimeFeatures.getCapabilities(organizationId)`. Community: `apps/api/src/providers/runtime-features/local.ts` (all off). Cloud selects `RUNTIME_FEATURES_PROVIDER=876`, and its hosted entry must supply `runtimeFeatures` (Phase 13a).
- Guidance kinds (`sdk/src/types/guidance.ts`, `guidanceKindSchema`): `core, rule, guide, harness-guide, reference, template, preference, skill, troubleshooting`. Applicability: `workIntents, roles, executionPatterns, harnesses, recoveryOnly, paths, tools, errorCodes`.
- Pure resolver `resolveGuidance(entries, input, scopes)` (`sdk/src/guidance/resolver.ts`) filters by applicability (lines 118–144). It is told nothing about models.
- API `resolve(organizationId, input)` (`apps/api/src/modules/guidance/guidance.service.ts`) reads the Execution (`retrieveExecution`) and replaces `harnessKey` and `role`.
- Guidance admin: `create(organizationId, input, actor)` creates an artifact with no revision; `draft(organizationId, slug, scope, input, actor)` adds a revision, with `artifact` from `repository.retrieveExact`.
- Model identity: `resolveCatalogModel({ tenantId, modelKey, rawModelIdentifier, harnessKey, recordObservation })` (`apps/api/src/modules/ai-catalog/ai-catalog.resolver.ts`) returns `{ canonicalModelKey, modelFamily, … }`, never throws, and returns nulls for unknown models.
- Executions carry `harnessKey`, `modelKey` and `rawModelIdentifier`.
- `brief_context`: the MCP handler `handleBriefContext` (`mcp/src/handlers.ts` ~3036) joins the Brief (gets the worker's execution `id`) and then calls `client.delivery.briefs.context(org, briefId)`. API `getBriefContext(organizationId, briefId)` (`apps/api/src/modules/delivery/delivery.context-service.ts` ~584) builds `markdown` with `formatBrief(…)`.

## Decisions that apply

- **D15**: "Add `modelGuidance: boolean` to `RuntimeCapabilities`. Community's `runtimeFeaturesLocal` returns `false`." "Add guidance kind `model-guide`, whose applicability requires `models` and/or `modelFamilies`. With the capability off, the guidance admin API refuses to create or revise a `model-guide` (`projects/capability-unavailable`), and the resolver drops `model-guide` entries before matching." "Harness guidance … stays shared."
- **D04**: "an unresolvable model gives `resolved: null` and warning `MODEL_UNRESOLVED`; no guidance gives `[]`. Never an error."
- **D17**: all agent-facing text from `guidance/`.

## Target behaviour

### Contracts (SDK)

- `RuntimeCapabilities.modelGuidance: boolean`.
- `guidanceKindSchema` gains `'model-guide'`.
- `guidanceApplicabilitySchema` gains `modelDevelopers: string[] (≤ 20, each 1–100)`, `modelFamilies: string[] (≤ 50, each 1–200; a trailing `*` matches by prefix)` and `models: string[] (≤ 50, each 1–200)`, all defaulting to `[]`.
- `resolvedGuidanceSchema` gains `modelMatch: z.enum(['developer', 'family', 'model']).optional()`. It is set only on `model-guide` items and gives the most specific level that matched.
- Naming (D15): umbrella "guidance"; an item aimed at models is a "model guide"; the feature is "Model guidance". Use these words in code comments, tests and UI labels.
- `guidanceResolveInputSchema` gains `model?: string (1–200)` and `targets?: { harness?: string (1–100); model?: string (1–200) }[] (≤ 10)`.
- `guidanceResolveResultSchema` gains `targets: GuidanceTarget[]` (default `[]`):

```ts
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
```

- `briefContextSchema` gains `modelGuidance: z.array(resolvedGuidanceSchema).optional()`.
- The pure resolver gains an identity parameter:

```ts
export type GuidanceModelIdentity = {
  modelKey: string | null
  modelFamily: string | null
  modelDeveloper: string | null
  /** Runtime capability; false drops every model guide. */
  modelGuidance: boolean
}
export function resolveGuidance(
  entries,
  input,
  scopes = {},
  identity?: GuidanceModelIdentity
)
```

Rule: an entry of kind `model-guide` is skipped unless `identity?.modelGuidance` is true **and** at least one level matches:

- model: `a.models` includes `identity.modelKey`;
- family: some entry of `a.modelFamilies` equals `identity.modelFamily`, or ends in `*` and `identity.modelFamily` starts with the text before the `*`;
- developer: `a.modelDevelopers` includes `identity.modelDeveloper`.

The item's `modelMatch` is the most specific level that matched (model, then family, then developer). The other applicability rules still apply to it. For entries of any other kind, the three model fields are ignored.

- New pure helper `targetGuidance(result: GuidanceResolveResult): ResolvedGuidance[]`. It returns the items of kinds `model-guide` and `harness-guide` from all three buckets. Harness guides come first, then model guides sorted by `modelMatch` (developer, family, model), then by slug.
- New pure helper `sortModelGuides(items)`, used by `targetGuidance` and by the API for `brief_context.modelGuidance`.

### API

- **Capability**: a helper `modelGuidanceEnabled(organizationId)` → `(await providers.runtimeFeatures.getCapabilities(organizationId)).modelGuidance`, defaulting to `false` on any error.
- **Admin writes**: `create` with `kind === 'model-guide'` and the capability off → `projects/capability-unavailable` with `{ capability: 'Model guidance' }`. `draft` on a `model-guide` artifact → the same check, then `projects/model-guide-applicability-required` when both `models` and `modelFamilies` are empty.
- **Caller identity** in `resolve()`: with an Execution, `resolveCatalogModel({ tenantId, modelKey: execution.modelKey, rawModelIdentifier: execution.rawModelIdentifier, harnessKey: execution.harnessKey, recordObservation: false })`. Without one but with `input.model`, the same call uses `rawModelIdentifier: input.model`. Pass `{ modelKey: canonicalModelKey, modelFamily, modelGuidance }` to `resolveGuidance`.
- **Targets**: for each target, resolve the identity the same way (`harnessKey: target.harness`). Run `resolveGuidance(entries, { ...input, harnessKey: target.harness, role: 'worker', mode: 'resolve' }, scopes, identity)` and keep `targetGuidance(...)`. `resolved` is `null` when the target has a `model` and the catalog returns no `canonicalModelKey` and no `modelFamily`; in that case push warning `{ code: 'MODEL_UNRESOLVED', message: <runtime-text §8> }` once per target. A target without `model` resolves to `{ harnessKey, modelKey: null, modelFamily: null }`.
- **brief_context**: `getBriefContext(organizationId, briefId, options?: { executionId?: string })`. With an execution, resolve the identity and run `resolve`-equivalent matching. The input is `{ workIntent: briefKindToWorkIntent(brief.kind), role: 'worker', harnessKey: execution.harnessKey, channel: 'stable', projectId: run.projectId }`. Keep only kind `model-guide` → `modelGuidance`. When non-empty, append the Markdown block from `guidance/runtime-text.md` §2. Errors in this step never fail `brief_context`; they leave `modelGuidance` empty. The controller reads `executionId` from the query.

### MCP

- `guidance_resolve` description replaced (`guidance/tools.md` §Phase 02), plus the `model` and `targets` parameter descriptions. Its text result appends one line per target (`runtime-text.md` §2, "Target results").
- `brief_context` description replaced. The handler passes the joined execution id to `client.delivery.briefs.context(org, brief, { executionId: id })`.
- `runtime_capabilities_get` already returns the whole capability object, so no change beyond its tests.

## Agent-facing text

`guidance/tools.md` §Phase 02; `guidance/runtime-text.md` §2 and §8; `guidance/errors.md` rows 02.

## Child briefs

| Brief | What                                                                                                         | Worker                    |
| ----- | ------------------------------------------------------------------------------------------------------------ | ------------------------- |
| 02a   | SDK contracts, pure resolver identity rule, `targetGuidance`, capability field, local provider               | Gemini                    |
| 02b   | API: capability gate on admin writes, caller and target identity in `resolve`, `brief_context.modelGuidance` | **Sonnet** (edition gate) |
| 02c   | MCP: descriptions, target lines, `brief_context` execution id                                                | Gemini                    |

## Done when (phase)

- Every child brief is accepted.
- Community tests prove that a `model-guide` cannot be created and that a stored one is never resolved.
- Tests with the capability mocked on prove caller, target and `brief_context` matching by model key and by family, and the empty result plus `MODEL_UNRESOLVED` warning for an unknown target.
