# Phase 2b: Model guidance in the API (edition gate, identity, targets, brief context)

Size: M. Worker: **Claude Code Sonnet subagent, medium effort** (edition boundary: a leak would ship a Cloud feature to Community). Parent: `briefs/02-model-guidance.md`, sections "API" and "Contracts (SDK)" (read both). Depends on 02a (accepted).

## Goal

The API refuses model guidance in Community, matches it to the caller, to delegation targets and to a worker's `brief_context` in Cloud, and never fails a request because of it. Proven by the API tests below.

## Context

- `apps/api/src/modules/guidance/guidance.service.ts`: `resolve` (~119–199), `create` (~274), `draft` (~334). `resolveGuidance` is called once in `resolve` and once in `deliver`. Leave `deliver` unchanged: cards are never model guides.
- `providers.runtimeFeatures.getCapabilities(organizationId)` (`apps/api/src/providers/index.ts`).
- `resolveCatalogModel(...)` (`apps/api/src/modules/ai-catalog/ai-catalog.resolver.ts`), exported from `apps/api/src/modules/ai-catalog/index.js`. It never throws and returns nulls for unknown models. **Always pass `recordObservation: false`.**
- `retrieveExecution(organizationId, executionId)` is already used in `resolve` and returns `{ data, error }`; `data` has `harnessKey`, `modelKey`, `rawModelIdentifier`.
- `apps/api/src/modules/delivery/delivery.context-service.ts`: `getBriefContext(organizationId, briefId)` (~584); `briefRow.kind`; `run.data.projectId`; `markdown` from `formatBrief(…)` (~690); the returned payload object (~720). The guidance module's `repository.published(channel, organizationId)` and `scopesFor(...)` are used by `resolve`. To avoid import cycles between `delivery` and `guidance`, add a new exported function in `guidance.service.ts`, `modelGuidanceForExecution(...)` (below), and import it in the context service. Check that `guidance` does not already import from `delivery/delivery.context-service.ts`. `guidance.service.ts` imports `retrieveExecution`, `getCompactRunContext` and `resolveEnabledTenant` from `../delivery/index.js`, so import from `../guidance/guidance.service.js` directly (not the module index) in the context service. If that still creates a cycle that breaks tests, stop and report it.
- `apps/api/src/modules/delivery/delivery.controller.ts` `getBriefContext(req, res)` (~646).
- Errors: `projects/capability-unavailable` exists. Add `projects/model-guide-applicability-required` (422) with the exact message from `guidance/errors.md`.
- Agent-facing text: `guidance/runtime-text.md` §2 (Markdown block) and §8 (warning).

## Decisions that apply

- D15 (quoted in the parent brief). Community must never create, store-and-resolve or deliver a model guide.
- D04: unknown model → `resolved: null` + warning; never an error.

## Security boundaries

The capability check is the edition boundary. It must run on every write path (`create`, `draft`) and on every read path (resolve caller, targets, `brief_context`). A capability error from the provider counts as **off**.

## Scope

You may change only: `apps/api/src/modules/guidance/guidance.service.ts`, `apps/api/src/modules/guidance/*.test.ts`, `apps/api/src/modules/delivery/delivery.context-service.ts`, `apps/api/src/modules/delivery/delivery.controller.ts` (`getBriefContext` only), the brief-context tests in `apps/api/src/modules/delivery/`, `apps/api/src/http/errors.ts`, and `sdk/src/resources/delivery.ts` (`briefs.context` options only).

## Steps

1. **Capability helper** in `guidance.service.ts`:

```ts
async function modelGuidanceEnabled(organizationId: string) {
  try {
    return (await providers.runtimeFeatures.getCapabilities(organizationId))
      .modelGuidance
  } catch {
    return false
  }
}
```

2. **Identity helper**:

```ts
async function modelIdentity(
  tenantId: string,
  source: {
    modelKey?: string | null
    rawModelIdentifier?: string | null
    harnessKey?: string | null
  },
  modelGuidance: boolean
): Promise<GuidanceModelIdentity> {
  if (!modelGuidance || !(source.rawModelIdentifier || source.modelKey))
    return {
      modelKey: null,
      modelFamily: null,
      modelDeveloper: null,
      modelGuidance,
    }
  const resolved = await resolveCatalogModel({
    tenantId,
    modelKey: source.modelKey ?? null,
    rawModelIdentifier: source.rawModelIdentifier ?? null,
    harnessKey: source.harnessKey ?? null,
    recordObservation: false,
  })
  return {
    modelKey: resolved.canonicalModelKey,
    modelFamily: resolved.modelFamily,
    modelDeveloper: resolved.modelDeveloperOrgKey,
    modelGuidance,
  }
}
```

(When the capability is off, skip the catalog lookup.)

3. **`create`**: at the top, `if (input.kind === 'model-guide' && !(await modelGuidanceEnabled(organizationId))) return getError('projects/capability-unavailable', { capability: 'Model guidance' })`. Check how `getError` fills `{capability}` for the existing usage (`grep -rn "capability-unavailable" apps/api/src`) and pass parameters the same way.
4. **`draft`**: after `artifact` is found and before the `protected` check: if `artifact.kind === 'model-guide'`, run the capability check (same error), then `if (input.applicability.modelDevelopers.length === 0 && input.applicability.modelFamilies.length === 0 && input.applicability.models.length === 0) return getError('projects/model-guide-applicability-required')`.
5. **`resolve`**:
   - Compute `const modelGuidance = await modelGuidanceEnabled(organizationId)` once.
   - Caller identity: if `execution` exists, `modelIdentity(tenant.data.id, execution.data, modelGuidance)`; else if `input.model`, `modelIdentity(tenant.data.id, { rawModelIdentifier: input.model, harnessKey: input.harnessKey }, modelGuidance)`; else `undefined`.
   - Load entries once into a local `entries` array (the same two sources as today). Pass the caller identity as the 4th argument of the existing `resolveGuidance` call.
   - Targets: if `input.targets?.length`, for each target compute its identity (`modelIdentity(tenantId, { rawModelIdentifier: target.model, harnessKey: target.harness }, modelGuidance)`).
     - `resolved`: `null` if `target.model && modelGuidance && identity.modelKey === null && identity.modelFamily === null && identity.modelDeveloper === null`, else `{ harnessKey: target.harness ?? null, modelKey: identity.modelKey, modelFamily: identity.modelFamily }`.
     - When `resolved` is null, push the warning `{ code: 'MODEL_UNRESOLVED', message: <runtime-text §8 with {model}> }`.
     - `guidance` is `targetGuidance(resolveGuidance(entries, { ...input, harnessKey: target.harness, role: 'worker', mode: 'resolve', targets: undefined }, scopes, identity))`.
     - With the capability off, a model target is **not** reported as unresolved (`resolved` carries nulls), and harness guides still come back.
   - Set `result.targets`. Compute `scopes` once and reuse it for all calls.
6. **`modelGuidanceForExecution`**: export from `guidance.service.ts`.

```ts
export async function modelGuidanceForExecution(
  organizationId: string,
  input: {
    executionId: string
    projectId: string
    workIntent: GuidanceResolveInput['workIntent']
  }
): Promise<{ model: string | null; guidance: ResolvedGuidance[] }>
```

It never throws (wrap the body in `try` and return `{ model: null, guidance: [] }` on error). Steps:

- resolve the tenant;
- if the capability is off, return empty;
- `retrieveExecution` → identity;
- if both `modelKey` and `modelFamily` are null, return empty;
- `resolveGuidance(entries, guidanceResolveInputSchema.parse({ workIntent, role: 'worker', harnessKey: execution.harnessKey ?? undefined, projectId, channel: 'stable' }), scopes, identity)`;
- keep kind `model-guide` from all three buckets and order them with `sortModelGuides` (02a), developer → family → model;
- return `{ model: identity.modelKey ?? identity.modelFamily ?? identity.modelDeveloper, guidance }`. When all three are null, return empty before resolving.

7. **`getBriefContext`** gets a third parameter `options: { executionId?: string } = {}`. When `options.executionId` is set, call `modelGuidanceForExecution(organizationId, { executionId, projectId: run.data.projectId, workIntent: workIntentForBriefKind(serializedBrief.kind) })`.
   - Add the local mapping `workIntentForBriefKind`: `research → 'investigation'`, `design → 'planning'`, `plan → 'planning'`, `implementation → 'implementation'`, `review → 'review'`, `verification → 'verification'`, `other → 'implementation'`.
   - Put `modelGuidance: guidance` in the returned payload when non-empty.
   - Append the §2 Markdown block to `markdown`, formatted exactly as in `runtime-text.md` §2.
8. **Controller**: `getBriefContext` reads `req.query.executionId` (an optional non-empty string, parsed with zod) and passes it on.
9. **SDK** `briefs.context(organizationId, briefId, options)`: add `executionId?: string` to its options type and send it as a query parameter. Follow how other SDK methods in `sdk/src/resources/delivery.ts` send `query`.
10. **Error**: add `projects/model-guide-applicability-required`.

## Tests to write

API tests. Mock `providers.runtimeFeatures` with `setProvidersForTest({ runtimeFeatures: { getCapabilities: async () => ({ …, modelGuidance: <bool> }) } })`, mock `resolveCatalogModel`, and follow the existing guidance service test setup.

1. Community (`modelGuidance: false`): `create` with kind `model-guide` returns `projects/capability-unavailable`. `draft` on a stored `model-guide` returns the same. `resolve` with a matching execution returns no model guide. Targets come back with nulls, no warning, and no model guide.
2. Cloud (`true`): `draft` with empty `models` and `modelFamilies` returns `projects/model-guide-applicability-required`.
3. Cloud: `resolve` for an execution whose model resolves to `{ key: gemini-3.8-flash-high, family: gemini-3.8-flash, developer: google }` returns the developer, family and model guides that match, each with its `modelMatch`. `input.model` works without an execution.
4. Cloud: `targets: [{ harness: 'agy', model: 'gemini-3.8-flash-high' }, { model: 'unknown-x' }]` returns guidance for the first, and `resolved: null` plus one `MODEL_UNRESOLVED` warning (exact text) for the second.
5. `resolveCatalogModel` is always called with `recordObservation: false` (assert the call arguments).
6. Provider throws → treated as off.
7. `getBriefContext` with `executionId` in Cloud appends the exact §2 block and sets `modelGuidance`. Without `executionId`, nothing changes. When `modelGuidanceForExecution` throws internally, the context is still returned.

## Done when

- `pnpm --filter @876/projects-api exec vitest run src/modules/guidance src/modules/delivery/delivery.context-service` passes (use the actual test file names; list them). Observed.
- `pnpm --filter @876/projects exec vitest run src/resources` passes. Observed.
- API types: not checked on this host. Re-read for `await`, nullability and the import cycle.

## Not in this brief

MCP (02c). Cloud provider and Console (13). Creating any model guide content.

## Report

`plans/preferences-and-planning-records/reports/02b-model-guidance-api-report.md`. Worker block: `claude-code / claude2 / sonnet / medium`.
