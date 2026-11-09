# Phase 13: Model guidance in Projects Cloud (876 monorepo)

Size: M (child briefs 13a–13c). Wave 1. Depends on Phase 02 being **accepted, committed and pushed** on `feature/preferences-and-planning-records`. Repository: `/root/projects/876` (the 876 monorepo), branch `feat/projects-model-guidance`.

## Goal

Projects Cloud reports `modelGuidance: true`, so model guides work there. Console → Server Guidance can create a model guide and edit its three targeting levels. Proven by the monorepo tests below, and afterwards by creating `models/gemini-flash` in Console.

## Context (verified on monorepo `origin/main`, 2026-11-09)

- Cloud is built from a pinned Community commit (`projects/pin.json`; currently `06e5664d…`, older than the merged agent delegation work) plus `packages/projects-hosted`. The SDK is vendored as a tarball: `vendor/projects-sdk/` with `provenance.json`, refreshed by `node scripts/import-projects-sdk.mjs --source=<absolute Community checkout>`. `pnpm check:projects-sdk-drift` reports the distance. `node scripts/projects-source.mjs` prepares the managed Community worktree.
- Hosted API providers entry: `packages/projects-hosted/src/providers/entry.ts`. `createHostedProviders()` returns `HostedProviderSet` with seven providers (`entitlements, identity, flags, storage, billing, work, time`) and **no `runtimeFeatures`**. Community's `providers.runtimeFeatures` uses the hosted entry's value when `RUNTIME_FEATURES_PROVIDER=876` (`apps/api/src/providers/index.ts` in Community: `selected === '876' ? defaults()[key] : locals()[key]`). Today the selector must stay `local`, because the hosted set lacks the provider.
- `RuntimeFeaturesProvider` (Community `@876/projects/providers`): `{ getCapabilities(organizationId): Promise<RuntimeCapabilities> }`. After Phase 02, `RuntimeCapabilities` = `{ transcriptUpload, remoteContinue, cloudRunners, traceRetentionDays, modelGuidance }`.
- Console Server Guidance (`apps/console/src/app/(app)/apps/[slug]/guidance/`):
  - `page.tsx`: list and filters;
  - `[...guidanceSlug]/page.tsx`: detail and editor;
  - `_components/guidance-editor.tsx`: draft form with text fields for applicability lists (`workIntents`, `roles`, `executionPatterns`, `harnesses`, `paths`, `tools`, `errorCodes`) parsed by `parseList`;
  - `_actions.ts`: `saveDraftAction`, `releaseAction`, `previewAction`; `authorize(slug, permission)`.
  - The model: `apps/console/src/features/apps/guidance/guidance-model.ts` (`GuidanceApplicability`, `RevisionDraftFields`, `buildRevisionInput`, `parseList`).
  - The admin client: `apps/console/src/lib/clients/projects/guidance.ts` → `createGuidanceAdmin(permission)`, which wraps `createGuidanceAdminClient` from `packages/projects-hosted/src/guidance-admin.ts`.
  - **There is no create action.** The hosted wrapper exposes `list, retrieve, draft, release, preview`. The Community SDK admin resource has `create(org, input)` (`sdk/src/resources/guidance.ts` ~142).
- Deploying Cloud is out of scope and needs the user's go. After deploy, `RUNTIME_FEATURES_PROVIDER=876` must be set on the API site, alongside the other seven `*_PROVIDER=876` variables (EDITIONS-STATUS note).

## Decisions that apply

- D15: Cloud's providers entry returns `modelGuidance: true`; Console gains the kind and the three level fields; 876's model guides are system-scope artifacts.
- D18: the edition feature map lists `model-guidance` as cloud-only, gated by capability `modelGuidance`.

## Child briefs

| Brief | What                                                                                              | Worker           |
| ----- | ------------------------------------------------------------------------------------------------- | ---------------- |
| 13a   | Branch, pin bump to the accepted Community commit, vendored SDK refresh, drift check               | **orchestrator** |
| 13b   | Hosted `runtimeFeatures` provider (`modelGuidance: true`, others false) in the providers entry     | Gemini           |
| 13c   | Console: create action and "New guidance" form; model guide fields in the editor; wrapper `create` | Gemini           |

## Done when (phase)

- 13a–13c accepted, committed on `feat/projects-model-guidance` and pushed.
- A PR is opened against monorepo `main` with the user's go.
- `pnpm test:projects-hosted` and the Console guidance tests pass.
- After deploy (user's go): set `RUNTIME_FEATURES_PROVIDER=876`, create `models/gemini-flash` from `guidance/model-guides.md` in Console, publish it to canary and then stable, and confirm that a `gemini-3.8-flash-high` worker's `brief_context` shows it.
