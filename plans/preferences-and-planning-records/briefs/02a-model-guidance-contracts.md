# Phase 2a: Model guidance contracts (SDK)

Size: S. Worker: Gemini (agy2). Parent: `briefs/02-model-guidance.md`, section "Contracts (SDK)". Depends on 01b (accepted), because both edit `sdk/src/types/guidance.ts`.

## Goal

The SDK can describe model guidance (`model-guide` kind, `models`/`modelFamilies` applicability, a `modelGuidance` capability, targets in resolve input and output), and the pure resolver applies the model rule. Proven by the SDK tests below.

## Context

- `sdk/src/delivery-capabilities.ts`: `runtimeCapabilitiesSchema = z.object({ transcriptUpload, remoteContinue, cloudRunners, traceRetentionDays })`.
- `apps/api/src/providers/runtime-features/local.ts`: `runtimeFeaturesLocal.getCapabilities` returns the four fields.
- `sdk/src/types/guidance.ts`: `guidanceKindSchema` (z.enum), `guidanceApplicabilitySchema` (z.object(...).strict(), fields default `[]`), `guidanceResolveInputSchema` (strict object), `resolvedGuidanceSchema`, and `guidanceResolveResultSchema` (has `preferences` after 01b).
- `sdk/src/types.ts` around line 5521: `briefContextSchema`.
- `sdk/src/guidance/resolver.ts`: `resolveGuidance(entries, input, scopes = {})`; the applicability `if` block is at lines ~118–144.
- Find every test in `sdk/src`, `apps/api/src` and `mcp/src` that builds a full `RuntimeCapabilities` object literal: `grep -rn "traceRetentionDays" sdk/src apps/api/src mcp/src cli/src --include=*.test.ts`. Each needs `modelGuidance: false` added.

## Scope

You may change only:

- `sdk/src/delivery-capabilities.ts`
- `apps/api/src/providers/runtime-features/local.ts`
- `sdk/src/types/guidance.ts`
- `sdk/src/types.ts` (only `briefContextSchema`)
- `sdk/src/guidance/resolver.ts`
- `sdk/src/guidance/index.ts` (exports)
- `sdk/src/guidance/resolver.test.ts`
- test files that build `RuntimeCapabilities` literals (add the one field only)

## Steps

1. `delivery-capabilities.ts`: add `modelGuidance: z.boolean(),` after `cloudRunners`.
2. `runtime-features/local.ts`: add `modelGuidance: false,` after `cloudRunners: false,`.
3. `types/guidance.ts`:
   - `guidanceKindSchema`: add `'model-guide'` after `'harness-guide'`.
   - `guidanceApplicabilitySchema`: add, after `harnesses`:

```ts
    // Model guides (kind model-guide, Cloud only), broad to specific:
    // developer organization keys (anthropic, google), model families (a
    // trailing * matches by prefix, e.g. gemini-*), canonical model keys.
    // Ignored for every other kind.
    modelDevelopers: z.array(z.string().min(1).max(100)).max(20).default([]),
    modelFamilies: z.array(z.string().min(1).max(200)).max(50).default([]),
    models: z.array(z.string().min(1).max(200)).max(50).default([]),
```

- `resolvedGuidanceSchema`: add `modelMatch: z.enum(['developer', 'family', 'model']).optional(),` after `kind`.

- `guidanceResolveInputSchema`: add before `channel`:

```ts
    model: z
      .string()
      .min(1)
      .max(200)
      .optional()
      .describe(
        'Your model identifier when no Execution is known, for example claude-sonnet-5-5; ignored when the Execution has a model.'
      ),
    targets: z
      .array(
        z
          .object({
            harness: z.string().min(1).max(100).optional(),
            model: z.string().min(1).max(200).optional(),
          })
          .strict()
      )
      .max(10)
      .optional()
      .describe(
        "Candidate workers you plan to delegate to; each gets its own resolved model and guidance in targets."
      ),
```

     The two `.describe` strings are agent-facing text from `guidance/tools.md`; copy them exactly.

- After `resolvedGuidanceSchema`, add and export `guidanceTargetResultSchema` exactly as in the parent brief, plus `export type GuidanceTargetResult = z.infer<typeof guidanceTargetResultSchema>`.
- `guidanceResolveResultSchema`: add `targets: z.array(guidanceTargetResultSchema).default([]),` after `preferences`.

4. `types.ts` `briefContextSchema`: add `modelGuidance: z.array(resolvedGuidanceSchema).optional(),` after `reportContract`. Import `resolvedGuidanceSchema` from `./types/guidance.js` if it is not already imported. Check the import style at the top of `types.ts` and follow it.
5. `guidance/resolver.ts`:
   - Export the type `GuidanceModelIdentity` exactly as in the parent brief (four fields, including `modelDeveloper`).
   - Add the fourth parameter `identity?: GuidanceModelIdentity` to `resolveGuidance`.
   - Add `targets: [],` to the `result` literal (next to `preferences: []`).
   - Add, above `resolveGuidance`:

```ts
export type ModelMatch = 'developer' | 'family' | 'model'

/** The most specific level at which a model guide matches, or null. */
export function modelGuideMatch(
  a: {
    models: readonly string[]
    modelFamilies: readonly string[]
    modelDevelopers: readonly string[]
  },
  identity: GuidanceModelIdentity
): ModelMatch | null {
  if (identity.modelKey !== null && a.models.includes(identity.modelKey))
    return 'model'
  const family = identity.modelFamily
  if (
    family !== null &&
    a.modelFamilies.some((f) =>
      f.endsWith('*') ? family.startsWith(f.slice(0, -1)) : f === family
    )
  )
    return 'family'
  if (
    identity.modelDeveloper !== null &&
    a.modelDevelopers.includes(identity.modelDeveloper)
  )
    return 'developer'
  return null
}
```

- Inside the loop, directly **before** the existing `if (input.mode !== 'catalog' && (…)) continue`, add:

```ts
let modelMatch: ModelMatch | null = null
if (artifact.kind === 'model-guide') {
  if (!identity?.modelGuidance) continue
  modelMatch = modelGuideMatch(a, identity)
  if (input.mode !== 'catalog' && modelMatch === null) continue
}
```

     This drops model guides when the capability is off, including in catalog mode, and otherwise requires a match outside catalog mode. In the `item` object literal, add `...(modelMatch ? { modelMatch } : {}),` after `kind`.

- Add and export:

```ts
const MATCH_ORDER: Record<ModelMatch, number> = {
  developer: 0,
  family: 1,
  model: 2,
}

/** Model guides broad to specific (developer, family, model), then by slug. */
export function sortModelGuides<
  T extends { slug: string; modelMatch?: ModelMatch },
>(items: readonly T[]): T[] {
  return [...items].sort(
    (x, y) =>
      MATCH_ORDER[x.modelMatch ?? 'developer'] -
        MATCH_ORDER[y.modelMatch ?? 'developer'] || x.slug.localeCompare(y.slug)
  )
}

/** Guidance for a delegation target: harness guides, then model guides broad to specific. */
export function targetGuidance(result: GuidanceResolveResult) {
  const all = [...result.required, ...result.recommended, ...result.optional]
  return [
    ...all.filter((item) => item.kind === 'harness-guide'),
    ...sortModelGuides(all.filter((item) => item.kind === 'model-guide')),
  ]
}
```

6. `guidance/index.ts`: make sure `targetGuidance`, `GuidanceModelIdentity` and `guidanceTargetResultSchema` are exported from `@876/projects/guidance` (check how `resolveGuidance` is exported and follow the same pattern).
7. Add `modelGuidance: false` to every `RuntimeCapabilities` literal in tests found by the grep in Context.

## Tests to write

In `sdk/src/guidance/resolver.test.ts` (reuse its entry-building helpers; read the top of the file):

Identity used below: `G = { modelKey: 'gemini-3.8-flash-high', modelFamily: 'gemini-3.8-flash', modelDeveloper: 'google', modelGuidance: true }`.

1. A published `model-guide` with `modelFamilies: ['gemini-3.8-flash']` is returned for `G`, with `modelMatch: 'family'`.
2. The same entry is not returned when `modelGuidance: false`.
3. It is not returned when no identity is passed.
4. It is not returned when the family differs.
5. A `model-guide` with `models: ['gemini-3.8-flash-high']` matches by key (`modelMatch: 'model'`).
6. A `model-guide` with `modelFamilies: ['gemini-*']` matches `G` (`'family'`), and one with `['claude-*']` does not.
7. A `model-guide` with `modelDevelopers: ['google']` matches `G` (`'developer'`), and one with `['anthropic']` does not.
8. With three guides (developer `models/google`, family `models/gemini-flash`, model `models/gemini-3.8-flash-high`) all matching `G`, all three are returned, and `targetGuidance` orders them developer, family, model.
9. In `mode: 'catalog'` with `modelGuidance: false`, model guides are absent.
10. A `harness-guide` with `harnesses: ['codex']` is unaffected by the model fields, and `targetGuidance` puts harness guides before model guides.
11. `guidanceResolveInputSchema` accepts `targets: [{ harness: 'agy', model: 'gemini-3.8-flash-high' }]` and rejects 11 targets.
12. `guidanceApplicabilitySchema.parse({})` gives `modelDevelopers: []`, `modelFamilies: []` and `models: []`.

## Done when

- `pnpm --filter @876/projects exec vitest run src/guidance src/types` passes. Observed.
- The grep `grep -rn "traceRetentionDays: null" --include=*.ts sdk/src apps/api/src mcp/src cli/src` lists no object literal that lacks `modelGuidance`. Check each hit by eye and say so in the report.
- Only files in Scope changed.

## Not in this brief

API gating and identity resolution (02b). MCP (02c). Console and the Cloud provider (Phase 13).

## Report

`plans/preferences-and-planning-records/reports/02a-model-guidance-contracts-report.md`.
