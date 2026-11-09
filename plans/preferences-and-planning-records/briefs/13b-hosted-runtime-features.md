# Phase 13b: Hosted runtime features provider

Size: S. Worker: Gemini (agy2), working in `/root/projects/876` (or the worktree named in report 13a) on branch `feat/projects-model-guidance`. Parent: `briefs/13-cloud-model-guidance.md`. Depends on 13a (accepted).

## Goal

The hosted providers entry supplies `runtimeFeatures`, reporting `modelGuidance: true` and every other capability off. Projects Cloud with `RUNTIME_FEATURES_PROVIDER=876` therefore enables model guidance and nothing else. Proven by the hosted package tests.

## Context

- `packages/projects-hosted/src/providers/entry.ts`: `HostedProviderSet` (seven keys) and `createHostedProviders()` (returns the set with a non-enumerable `distribution` marker). Read the whole file (~60 lines).
- `packages/projects-hosted/src/providers/entry.test.ts`: tests for the entry. Read it.
- Types: `RuntimeFeaturesProvider` and `RuntimeCapabilities` from the vendored `@876/projects/providers` and `@876/projects`, refreshed in 13a. Check the exact import paths with `grep -rn "RuntimeFeaturesProvider" node_modules/@876/projects/dist/*.d.ts | head` from `packages/projects-hosted`.
- Shape of an existing provider folder: `packages/projects-hosted/src/providers/flags/876.ts`.

## Scope

You may change only: `packages/projects-hosted/src/providers/runtime-features/876.ts` (new), `packages/projects-hosted/src/providers/runtime-features/876.test.ts` (new), `packages/projects-hosted/src/providers/entry.ts`, and `packages/projects-hosted/src/providers/entry.test.ts`.

## Steps

1. Create `runtime-features/876.ts`:

```ts
import type { RuntimeCapabilities } from '@876/projects'
import type { RuntimeFeaturesProvider } from '@876/projects/providers'

/**
 * Projects Cloud runtime capabilities. Model guidance is a Cloud feature
 * (plans/preferences-and-planning-records D15). The other capabilities stay
 * off until their Cloud implementations exist.
 */
export const runtimeFeatures876: RuntimeFeaturesProvider = {
  async getCapabilities(_organizationId: string): Promise<RuntimeCapabilities> {
    void _organizationId
    return {
      transcriptUpload: false,
      remoteContinue: false,
      cloudRunners: false,
      traceRetentionDays: null,
      modelGuidance: true,
    }
  },
}
```

   Use the import paths you verified in Context.
2. `entry.ts`: import `runtimeFeatures876` and `RuntimeFeaturesProvider`. Add `runtimeFeatures: RuntimeFeaturesProvider` to `HostedProviderSet` and `runtimeFeatures: runtimeFeatures876` to the object in `createHostedProviders`. Update the header comment from "seven" to "eight", and add `runtimeFeatures` to the comment's list.
3. Tests: `876.test.ts` asserts `modelGuidance: true` and the other three flags false. `entry.test.ts` asserts `createHostedProviders().runtimeFeatures === runtimeFeatures876`, and updates any assertion on the number of providers.

## Done when

- `pnpm --filter @876/projects-hosted test` passes. Observed.
- The type check for the package, if the package has one (`pnpm --filter @876/projects-hosted exec tsc --noEmit` with `NODE_OPTIONS=--max-old-space-size=2400`), is clean or recorded as could not run here.

## Not in this brief

Console (13c). Netlify environment variables (deployment, user's go).

## Report

`/root/projects/876-projects/plans/preferences-and-planning-records/reports/13b-hosted-runtime-features-report.md` (write the report in the **Community** repository's reports folder, not the monorepo).
