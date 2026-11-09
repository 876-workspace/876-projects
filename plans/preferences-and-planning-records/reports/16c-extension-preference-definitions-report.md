---
brief: 16c-extension-preference-definitions
status: complete
result: Community API extension preference definitions implemented and tested; monorepo hosted entry pending orchestrator Community pin.
worker:
  harness: agy
  account: agy2
  model: gemini-3.8-flash-high
  effort: high
started: 2026-11-09T22:05:04Z
ended: 2026-11-09T22:15:00Z
attempt: 1
---

# Phase 16c report: Extension-registered preference definitions

## Outcome

Complete for the Community API half. Added `preferenceDefinitions: readonly PreferenceDefinition[]` to `ApiExtensions` and initialized it with an empty array in the Community manifest `apiExtensions`. Implemented `allPreferenceDefinitions` in `apps/api/src/extensions/preference-definitions.ts` to merge extension definitions into `PREFERENCE_CATALOG` while failing at module evaluation/startup on any duplicate or clashing preference key. Updated all default definitions arguments across `preferences.service.ts` (`list`, `retrieve`, `set`, `clear`, `definitions`, `agentPreferences`, `resolveForProject`, and `applyProfile`) to default to `preferenceDefinitionsWithExtensions`. Added tests verifying catalog pass-through, key appending, clash error throwing with exact message, and service `definitions()` extension inspection via the test seam. The monorepo hosted entry half is stopped pending an orchestrator commit and pin of the Community half.

## Changes

| Path                                                           | Change                                                                                                                                                                                                                                  |
| -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/api/src/extensions/types.ts`                             | Added `preferenceDefinitions: readonly PreferenceDefinition[]` to `ApiExtensions` and imported `PreferenceDefinition`.                                                                                                                  |
| `apps/api/src/extensions/manifest.ts`                          | Added `preferenceDefinitions: []` to the Community `apiExtensions` manifest.                                                                                                                                                            |
| `apps/api/src/extensions/preference-definitions.ts`            | Created module providing `allPreferenceDefinitions` helper that detects key clashes and exports `preferenceDefinitionsWithExtensions`.                                                                                                  |
| `apps/api/src/extensions/index.ts`                             | Re-exported `allPreferenceDefinitions` and `preferenceDefinitionsWithExtensions`.                                                                                                                                                       |
| `apps/api/src/extensions/extensions.test.ts`                   | Added `preferenceDefinitions: []` to `none` fixture and custom test manifest mock.                                                                                                                                                      |
| `apps/api/src/extensions/guidance-sources.test.ts`             | Added `preferenceDefinitions: []` to mocked `apiExtensions` manifest.                                                                                                                                                                   |
| `apps/api/src/extensions/preference-definitions.test.ts`       | Added unit tests verifying empty extra returns catalog, extra key is appended, clashing key throws exact error message, duplicate keys within extra throw, and default Community export equals catalog.                                 |
| `apps/api/src/modules/preferences/preferences.service.ts`      | Updated default `definitions` and `source` parameters across all service methods (`list`, `retrieve`, `set`, `clear`, `definitions`, `agentPreferences`, `resolveForProject`, `applyProfile`) to `preferenceDefinitionsWithExtensions`. |
| `apps/api/src/modules/preferences/preferences.service.test.ts` | Added test for `definitions()` test seam verifying that an extension definition passed via `allPreferenceDefinitions` is included in the output.                                                                                        |

## Contracts added or changed

- `ApiExtensions.preferenceDefinitions`: Added `readonly PreferenceDefinition[]` slot to `ApiExtensions` interface.
- `apps/api/src/extensions/preference-definitions.ts`: Added and exported `allPreferenceDefinitions(extra?: readonly PreferenceDefinition[])` and `preferenceDefinitionsWithExtensions`.
- `apps/api/src/modules/preferences/preferences.service.ts`: Changed default parameter from `preferenceDefinitions` to `preferenceDefinitionsWithExtensions` for `list`, `retrieve`, `set`, `clear`, `definitions`, `agentPreferences`, `resolveForProject`, and `applyProfile`.

## Decisions taken and deviations

- Exported `allPreferenceDefinitions` and `preferenceDefinitionsWithExtensions` from `apps/api/src/extensions/index.ts` alongside existing extension exports.
- Monorepo half (`packages/projects-hosted/src/extensions/api.ts`) stopped after Community half as explicitly instructed by brief 16c scope, awaiting orchestrator commit and pin of Community changes.

## Verification

| Command                                                                                  | Result                               | Observed / not run / could not run here                                                    |
| ---------------------------------------------------------------------------------------- | ------------------------------------ | ------------------------------------------------------------------------------------------ |
| `pnpm --filter @876/projects-api exec vitest run src/extensions src/modules/preferences` | 5 test files passed, 41 tests passed | Observed                                                                                   |
| `pnpm exec prettier --write <changed files>`                                             | Formatted without error              | Observed                                                                                   |
| `pnpm exec eslint <changed files>`                                                       | 0 errors, 0 warnings                 | Observed                                                                                   |
| `pnpm --filter @876/projects-hosted test`                                                | Monorepo hosted test                 | not run: pin pending (Community commit must be committed and pinned by orchestrator first) |
| `tsc --noEmit` in root, `apps/api`, `sdk`                                                | Skipped per rule 4 host limits       | types not checked on this host                                                             |

## Out-of-scope edits

none

## Not done

- Monorepo half: update `packages/projects-hosted/src/extensions/api.ts` in `/root/projects/876` to export `preferenceDefinitions: []` and run `pnpm --filter @876/projects-hosted test` after orchestrator pins Community commit.

## Notes for the orchestrator

- Community half of Phase 16c is ready to be committed and pinned into monorepo.
- Monorepo file to update once pinned: `/root/projects/876/packages/projects-hosted/src/extensions/api.ts` (add `preferenceDefinitions: []` and type update if needed).

## Orchestrator review (attempt 1)

Verdict: accepted (Community half)
### Findings
none. A clashing extension key throws at build; Community default is an empty list. The monorepo half (`packages/projects-hosted/src/extensions/api.ts`, `preferenceDefinitions: []`) waits for a Cloud pin bump to a Community commit containing this half.
Checks: `vitest run src/extensions src/modules/preferences` (api) — 5 files, 41 passed — observed
