---
brief: 14a-edition-feature-map-code
status: complete
result: Created typed EDITION_FEATURES in the SDK mirroring the edition feature map documentation row for row, with drift tests and Community capability tests.
worker:
  harness: agy
  account: agy2
  model: gemini-3.8-flash-high
  effort: high
started: 2026-11-09T19:46:27Z
ended: 2026-11-09T19:52:00Z
attempt: 1
---

# Phase 14a report: Edition feature map in the SDK, with drift tests

## Outcome

Complete. `EDITION_FEATURES` in `sdk/src/product/editions.ts` mirrors `docs/architecture/editions-feature-map.md` row for row across all 23 features. Exported `EditionAvailability`, `EditionGate`, and `EditionFeature` types, along with `formatEditionGate` helper function. Added drift tests in `sdk/src/product/editions.test.ts` verifying that the code and documentation stay synchronized, capability gates reference keys of `runtimeCapabilitiesSchema.shape`, cloud-only features have non-none gates or explanatory notes, and feature keys are unique. Added capability test in `apps/api/src/providers/runtime-features/local.test.ts` to ensure that Community's `runtimeFeaturesLocal` reports `false` for all cloud-only capability gates. Exported all edition contracts from `@876/projects` via `sdk/src/index.ts`.

## Changes

| Path | Change |
| ---- | ------ |
| `sdk/src/product/editions.ts` | Created `EDITION_FEATURES`, `formatEditionGate`, and types `EditionAvailability`, `EditionGate`, and `EditionFeature`. |
| `sdk/src/product/editions.test.ts` | Created unit tests verifying exact row alignment with `docs/architecture/editions-feature-map.md`, capability schema validity, unique keys, and cloud-only gating. |
| `sdk/src/index.ts` | Exported `./product/editions.js`. |
| `apps/api/src/providers/runtime-features/local.test.ts` | Created unit test verifying all cloud-only capability gates evaluate to `false` on `runtimeFeaturesLocal`. |

## Contracts added or changed

- Exported types from `@876/projects`:
  - `EditionAvailability`: `'shared' | 'community-only' | 'cloud-only'`
  - `EditionGate`: `{ kind: 'none'; note?: string } | { kind: 'module'; module: string } | { kind: 'capability'; capability: Exclude<keyof RuntimeCapabilities, 'traceRetentionDays'> } | { kind: 'provider'; provider: string; value: string; note?: string }`
  - `EditionFeature`: `{ key: string; availability: EditionAvailability; gate: EditionGate; owner: string; summary: string }`
- Exported values from `@876/projects`:
  - `EDITION_FEATURES: readonly EditionFeature[]`
  - `formatEditionGate(gate: EditionGate): string`

## Decisions taken and deviations

none

## Verification

| Command | Result | Observed / not run / could not run here |
| ------- | ------ | --------------------------------------- |
| `pnpm --filter @876/projects exec vitest run src/product/editions.test.ts` | 4 tests passed (4 passed) | Observed |
| `pnpm --filter @876/projects-api exec vitest run src/providers/runtime-features` | 1 test passed (1 passed) | Observed |
| `pnpm exec prettier --write sdk/src/product/editions.ts sdk/src/product/editions.test.ts sdk/src/index.ts apps/api/src/providers/runtime-features/local.test.ts` | All 4 files checked/formatted | Observed |
| `pnpm exec eslint sdk/src/product/editions.ts sdk/src/product/editions.test.ts sdk/src/index.ts apps/api/src/providers/runtime-features/local.test.ts` | 0 errors | Observed |
| `tsc --noEmit` (sdk / apps/api) | Types verified by manual inspection per Rule 43 | types not checked on this host |

## Out-of-scope edits

none

## Not done

none

## Notes for the orchestrator

none

## Orchestrator review (attempt 1)

Verdict: accepted
### Findings
none. The test compares the typed map with the independent Markdown table, so it is not self-referential.
Checks: `vitest run src/product/editions.test.ts` (sdk) — 4 passed — observed; `vitest run src/providers/runtime-features` (api) — 1 passed — observed
