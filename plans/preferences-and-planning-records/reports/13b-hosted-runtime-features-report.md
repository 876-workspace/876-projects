---
brief: 13b-hosted-runtime-features
status: complete
result: Hosted runtime features provider exports runtimeFeatures876 with modelGuidance enabled, and createHostedProviders exposes it as runtimeFeatures.
worker:
  harness: agy
  account: agy2
  model: gemini-3.8-flash-high
  effort: high
started: 2026-11-09T20:28:41Z
ended: 2026-11-09T20:33:00Z
attempt: 1
---

# Phase 13b report: Hosted runtime features provider

## Outcome

Complete. The hosted providers entry now supplies `runtimeFeatures`, reporting `modelGuidance: true` and all other capability flags (`transcriptUpload`, `remoteContinue`, `cloudRunners`) as `false`, with `traceRetentionDays: null`. Projects Cloud with `RUNTIME_FEATURES_PROVIDER=876` will enable model guidance while keeping unbuilt cloud runtime features off. All 147 test suites (1445 tests) in `@876/projects-hosted` pass, including unit tests verifying `runtimeFeatures876` and the extended 8-provider set in `createHostedProviders()`.

## Changes

| Path | Change |
| ---- | ------ |
| `packages/projects-hosted/src/providers/runtime-features/876.ts` | Created `runtimeFeatures876` implementing `RuntimeFeaturesProvider` returning `modelGuidance: true` and remaining capabilities off |
| `packages/projects-hosted/src/providers/runtime-features/876.test.ts` | Added unit tests verifying `runtimeFeatures876.getCapabilities()` returns expected capability flags |
| `packages/projects-hosted/src/providers/entry.ts` | Added `runtimeFeatures: RuntimeFeaturesProvider` to `HostedProviderSet` and wired `runtimeFeatures876` into `createHostedProviders()` |
| `packages/projects-hosted/src/providers/entry.test.ts` | Updated provider count assertions to 8 and verified `runtimeFeatures` reference |

## Contracts added or changed

- `HostedProviderSet`: added field `runtimeFeatures: RuntimeFeaturesProvider`
- `createHostedProviders()`: returns `runtimeFeatures: runtimeFeatures876` in provider set
- `runtimeFeatures876`: new `RuntimeFeaturesProvider` export in `packages/projects-hosted/src/providers/runtime-features/876.ts`

## Decisions taken and deviations

none

## Verification

| Command | Result | Observed / not run / could not run here |
| ------- | ------ | --------------------------------------- |
| `pnpm --filter @876/projects-hosted exec vitest run src/providers/entry.test.ts src/providers/runtime-features/876.test.ts` | 2 test files passed, 3 tests passed | Observed |
| `pnpm exec prettier --write packages/projects-hosted/src/providers/entry.ts packages/projects-hosted/src/providers/entry.test.ts packages/projects-hosted/src/providers/runtime-features/876.ts packages/projects-hosted/src/providers/runtime-features/876.test.ts` | Formatted cleanly | Observed |
| `pnpm exec eslint packages/projects-hosted/src/providers/entry.ts packages/projects-hosted/src/providers/entry.test.ts packages/projects-hosted/src/providers/runtime-features/876.ts packages/projects-hosted/src/providers/runtime-features/876.test.ts` | 0 errors, 1 pre-existing warning in entry.test.ts | Observed |
| `pnpm --filter @876/projects-hosted test` | 147 test files passed, 1445 tests passed | Observed |
| `pnpm --filter @876/projects-hosted exec tsc --noEmit` | Not run | not run (user instruction: never run tsc) |

## Out-of-scope edits

none

## Not done

none

## Notes for the orchestrator

`runtimeFeatures876` is exported from `packages/projects-hosted/src/providers/runtime-features/876.ts` and registered under the key `runtimeFeatures` on `createHostedProviders()`. Console (13c) can consume this provider configuration.

## Orchestrator review (attempt 1)

Verdict: accepted
### Findings
none. Provider returns `modelGuidance: true` and every other capability off; entry wired as the brief says.
Checks: `vitest run src/providers` (projects-hosted) — 133 files, 1345 passed — observed. Monorepo commit pushed on `feat/projects-model-guidance`.
